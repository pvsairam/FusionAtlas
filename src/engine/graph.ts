import type { CatalogIndex } from '../data/loader'
import type { CatalogTable, RelationshipEdgeData, RelationshipTier } from '../types/schema'

export interface BundledRelationship extends RelationshipEdgeData {
  /** All FKs sharing the exact same (from -> to) table pair, with primary structural join first */
  allJoins: RelationshipEdgeData[]
}

export interface SubgraphResult {
  tables: CatalogTable[]
  edges: BundledRelationship[]
  hiddenNeighborCounts: Map<string, number>
  cappedNotice: string | null
}

const TIER_PRIORITY: Record<RelationshipTier, number> = {
  official: 4,
  bridge: 3,
  view: 2,
  inferred: 1,
}

const MAX_PARENTS_DEPTH_1 = 5
const MAX_CHILDREN_DEPTH_1 = 5
const MAX_TOTAL_NODES = 24

function edgeQualityScore(e: RelationshipEdgeData): number {
  let score = TIER_PRIORITY[e.tier] * 100
  // Prefer primary structural FK where column names match cleanly (e.g., INVOICE_ID = INVOICE_ID)
  const exactMatches = e.fromCols.filter((c, i) => c === e.toCols[i]).length
  score += exactMatches * 25
  // Prefer composite primary joins (e.g. AE_HEADER_ID + APPLICATION_ID) over incidental secondary columns
  score += Math.min(3, e.fromCols.length) * 10
  // Slight penalty for secondary/audit/escheatment/prepay FKs when a primary structural FK exists
  const joined = e.fromCols.join('_')
  if (/ESCHEATMENT|PREPAY|AWT_|RETAINED|CORRECTED|PARENT_|ORIG_|PREV_/.test(joined)) {
    score -= 30
  }
  return score
}

/**
 * Collapses multiple FKs between the exact same (from -> to) table pair into ONE clean edge
 * carrying allJoins[] so the user can inspect every join in the SQL popover without spaghetti lines.
 */
export function bundleEdgesByPair(edges: RelationshipEdgeData[]): BundledRelationship[] {
  const groups = new Map<string, RelationshipEdgeData[]>()
  for (const e of edges) {
    const key = `${e.from}=>${e.to}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(e)
  }

  const bundled: BundledRelationship[] = []
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => edgeQualityScore(b) - edgeQualityScore(a))
    const primary = sorted[0]
    bundled.push({
      ...primary,
      allJoins: sorted,
    })
  }
  return bundled
}

/**
 * Extracts a clean, balanced, spatial subgraph around focusTable:
 * - Depth 1 shows up to 5 top Parents (right) + 5 top Children (left) with ZERO cross-table
 *   background spiderweb lines, keeping every card airy and readable at ~85-100% zoom.
 * - Multi-FK pairs (e.g., 7 FKs between AP_INVOICE_DISTRIBUTIONS_ALL & AP_INVOICES_ALL) are
 *   bundled into 1 clean line with all 7 joins selectable in the SQL popover.
 */
export function buildSubgraph(
  catalog: CatalogIndex,
  focusTable: string,
  depth: 1 | 2 | 3,
  enabledTiers: Set<RelationshipTier>,
  extraTables: string[],
  hiddenTables: Set<string>,
  showCrossEdges = false,
): SubgraphResult {
  const focus = catalog.tableMap.get(focusTable)
  if (!focus) {
    return { tables: [], edges: [], hiddenNeighborCounts: new Map(), cappedNotice: null }
  }

  const included = new Set<string>([focusTable])
  for (const extra of extraTables) {
    if (catalog.tableMap.has(extra) && !hiddenTables.has(extra)) {
      included.add(extra)
    }
  }

  let wasCapped = false

  if (depth === 1) {
    // Balanced spatial selection: pick top Parents (outbound) and top Children (inbound) separately!
    const parentScores = new Map<string, number>()
    const childScores = new Map<string, number>()

    const scoreNeighbor = (neighbor: string, edge: RelationshipEdgeData) => {
      const nTbl = catalog.tableMap.get(neighbor)
      if (!nTbl) return -999
      let s = edgeQualityScore(edge)
      if (nTbl.app === focus.app) s += 20
      if (nTbl.type === 'TABLE') s += 15
      if (nTbl.isHub) s -= 10
      // Boost iconic core transactional tables so first impression is always maximally useful
      if (
        /^(AP_INVOICE_LINES_ALL|AP_INVOICE_DISTRIBUTIONS_ALL|AP_PAYMENT_SCHEDULES_ALL|AP_INVOICE_PAYMENTS_ALL|AP_CHECKS_ALL|PO_HEADERS_ALL|POZ_SUPPLIERS|GL_LEDGERS|GL_CODE_COMBINATIONS|HZ_PARTIES|XLA_AE_HEADERS|XLA_DISTRIBUTION_LINKS|GL_IMPORT_REFERENCES|GL_JE_LINES|XLA_EVENTS|XLA_TRANSACTION_ENTITIES|PO_LINES_ALL|PER_ALL_ASSIGNMENTS_M|PER_PERSON_NAMES_F)$/.test(
          neighbor,
        )
      ) {
        s += 60
      }
      return s
    }

    for (const e of catalog.outbound.get(focusTable) || []) {
      if (!enabledTiers.has(e.tier) || e.to === focusTable || hiddenTables.has(e.to)) continue
      const s = scoreNeighbor(e.to, e)
      parentScores.set(e.to, Math.max(parentScores.get(e.to) ?? -999, s))
    }
    for (const e of catalog.inbound.get(focusTable) || []) {
      if (!enabledTiers.has(e.tier) || e.from === focusTable || hiddenTables.has(e.from)) continue
      const s = scoreNeighbor(e.from, e)
      childScores.set(e.from, Math.max(childScores.get(e.from) ?? -999, s))
    }

    const rankedParents = [...parentScores.entries()].sort((a, b) => b[1] - a[1])
    const rankedChildren = [...childScores.entries()].sort((a, b) => b[1] - a[1])

    // If one side has very few tables (like XLA_AE_LINES with 2 children), allow slightly more on the other side (up to 6)
    const parentLimit = rankedChildren.length <= 2 ? 6 : MAX_PARENTS_DEPTH_1
    const childLimit = rankedParents.length <= 2 ? 6 : MAX_CHILDREN_DEPTH_1

    if (rankedParents.length > parentLimit || rankedChildren.length > childLimit) {
      wasCapped = true
    }

    for (const [p] of rankedParents.slice(0, parentLimit)) included.add(p)
    for (const [c] of rankedChildren.slice(0, childLimit)) included.add(c)
  } else {
    // Multi-hop BFS for Depth 2–3
    let frontier = [focusTable]
    for (let hop = 1; hop <= depth; hop++) {
      const nextFrontier: string[] = []
      for (const tableName of frontier) {
        if (included.size >= MAX_TOTAL_NODES) {
          wasCapped = true
          break
        }
        const tbl = catalog.tableMap.get(tableName)
        if (hop > 1 && tbl?.isHub) {
          wasCapped = true
          continue
        }

        const candidateScore = new Map<string, number>()
        const consider = (neighbor: string, edge: RelationshipEdgeData) => {
          if (neighbor === tableName || included.has(neighbor) || hiddenTables.has(neighbor)) return
          const nTbl = catalog.tableMap.get(neighbor)
          if (!nTbl) return
          let score = edgeQualityScore(edge)
          if (nTbl.app === tbl?.app) score += 20
          if (nTbl.isHub) score -= 15
          candidateScore.set(neighbor, Math.max(candidateScore.get(neighbor) ?? -999, score))
        }

        for (const e of catalog.outbound.get(tableName) || []) {
          if (enabledTiers.has(e.tier)) consider(e.to, e)
        }
        for (const e of catalog.inbound.get(tableName) || []) {
          if (enabledTiers.has(e.tier)) consider(e.from, e)
        }

        const ranked = [...candidateScore.entries()].sort((a, b) => b[1] - a[1])
        const limit = hop === 1 ? 8 : Math.min(4, MAX_TOTAL_NODES - included.size)
        if (ranked.length > limit) wasCapped = true

        for (const [neighbor] of ranked.slice(0, limit)) {
          if (included.size >= MAX_TOTAL_NODES) {
            wasCapped = true
            break
          }
          included.add(neighbor)
          nextFrontier.push(neighbor)
        }
      }
      frontier = nextFrontier
      if (!frontier.length) break
    }
  }

  const tables = [...included].map((n) => catalog.tableMap.get(n)!).filter(Boolean)

  // Collect edges between visible tables
  const rawEdges: RelationshipEdgeData[] = []
  const seenEdgeIds = new Set<string>()
  for (const tName of included) {
    for (const e of catalog.outbound.get(tName) || []) {
      if (!enabledTiers.has(e.tier)) continue
      if (!included.has(e.to) || seenEdgeIds.has(e.id)) continue
      // Skip self-loops on non-focus neighbor tables to prevent visual noise
      if (e.from === e.to && e.from !== focusTable) continue
      // In Depth 1, hide inter-neighbor cross-edges unless user explicitly added extraTables or enabled crossEdges
      if (
        depth === 1 &&
        !showCrossEdges &&
        extraTables.length === 0 &&
        e.from !== focusTable &&
        e.to !== focusTable
      ) {
        continue
      }
      seenEdgeIds.add(e.id)
      rawEdges.push(e)
    }
  }

  const edges = bundleEdgesByPair(rawEdges)

  // Hidden neighbor counts per visible node for the "+N" selective expander
  const hiddenNeighborCounts = new Map<string, number>()
  for (const tName of included) {
    const hiddenNeighbors = new Set<string>()
    for (const e of catalog.outbound.get(tName) || []) {
      if (enabledTiers.has(e.tier) && !included.has(e.to)) hiddenNeighbors.add(e.to)
    }
    for (const e of catalog.inbound.get(tName) || []) {
      if (enabledTiers.has(e.tier) && !included.has(e.from)) hiddenNeighbors.add(e.from)
    }
    hiddenNeighborCounts.set(tName, hiddenNeighbors.size)
  }

  return {
    tables,
    edges,
    hiddenNeighborCounts,
    cappedNotice: wasCapped
      ? 'Showing top core relationships for clarity. Hover any card and click +N to expand more tables.'
      : null,
  }
}

export interface JoinPathResult {
  tables: string[]
  edges: RelationshipEdgeData[]
  score: number
}

export function findJoinPaths(
  catalog: CatalogIndex,
  startTable: string,
  endTable: string,
  enabledTiers: Set<RelationshipTier>,
  maxHops = 4,
): JoinPathResult[] {
  if (!startTable || !endTable || startTable === endTable) return []
  if (!catalog.tableMap.has(startTable) || !catalog.tableMap.has(endTable)) return []

  const results: JoinPathResult[] = []
  const queue: Array<{ tables: string[]; edges: RelationshipEdgeData[] }> = [
    { tables: [startTable], edges: [] },
  ]

  while (queue.length > 0 && results.length < 6) {
    const current = queue.shift()!
    const last = current.tables[current.tables.length - 1]
    if (current.edges.length >= maxHops) continue

    const nextSteps = new Map<string, RelationshipEdgeData>()
    const addStep = (neighbor: string, edge: RelationshipEdgeData) => {
      if (current.tables.includes(neighbor)) return
      const existing = nextSteps.get(neighbor)
      if (!existing || edgeQualityScore(edge) > edgeQualityScore(existing)) {
        nextSteps.set(neighbor, edge)
      }
    }

    for (const e of catalog.outbound.get(last) || []) {
      if (enabledTiers.has(e.tier)) addStep(e.to, e)
    }
    for (const e of catalog.inbound.get(last) || []) {
      if (enabledTiers.has(e.tier)) addStep(e.from, e)
    }

    for (const [neighbor, edge] of nextSteps.entries()) {
      const nextTables = [...current.tables, neighbor]
      const nextEdges = [...current.edges, edge]
      if (neighbor === endTable) {
        const minTier = Math.min(...nextEdges.map((e) => TIER_PRIORITY[e.tier]))
        const avgTier =
          nextEdges.reduce((acc, e) => acc + TIER_PRIORITY[e.tier], 0) / nextEdges.length
        const score = minTier * 100 + avgTier * 10 - nextEdges.length * 15
        results.push({ tables: nextTables, edges: nextEdges, score })
      } else if (nextEdges.length < maxHops) {
        const nMeta = catalog.tableMap.get(neighbor)
        if (!nMeta?.isHub || nextEdges.length === 1) {
          queue.push({ tables: nextTables, edges: nextEdges })
        }
      }
    }
  }

  return results.sort((a, b) => b.score - a.score).slice(0, 4)
}
