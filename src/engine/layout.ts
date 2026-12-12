import dagre from '@dagrejs/dagre'
import type { CatalogTable, RelationshipEdgeData } from '../types/schema'

export const NODE_WIDTH = 324

export function estimateNodeHeight(visibleRowCount: number, hasDivider: boolean): number {
  const headerH = 44
  const rowH = 34
  const dividerH = hasDivider ? 12 : 0
  const padH = 16
  return headerH + Math.max(1, visibleRowCount) * rowH + dividerH + padH
}

export interface NodePositionMap {
  [tableName: string]: { x: number; y: number }
}

/**
 * Spacious, balanced 16:9 spatial layout:
 * - Generous 240px+ horizontal air corridors between left, center, and right cards.
 * - Generous 52px vertical breathing room between stacked cards.
 * - Keeps Depth-1 diagrams balanced and readable at ~80-100% zoom instead of a tiny vertical skyscraper.
 */
export function computeLayout(
  tables: CatalogTable[],
  edges: RelationshipEdgeData[],
  focusTable: string,
  nodeHeights: Map<string, number>,
  depth: 1 | 2 | 3,
): NodePositionMap {
  const positions: NodePositionMap = {}
  if (!tables.length) return positions

  if (tables.length === 1) {
    positions[tables[0].name] = { x: 0, y: 0 }
    return positions
  }

  // Balanced Left → Center → Right spatial composition for Depth-1
  if (depth === 1 && tables.length <= 16) {
    const parents = new Set<string>()
    const children = new Set<string>()

    for (const e of edges) {
      if (e.from === focusTable && e.to !== focusTable) parents.add(e.to)
      if (e.to === focusTable && e.from !== focusTable) children.add(e.from)
    }

    const leftList: string[] = []
    const rightList: string[] = []
    const extraList: string[] = []

    for (const t of tables) {
      if (t.name === focusTable) continue
      if (parents.has(t.name) && !children.has(t.name)) {
        rightList.push(t.name)
      } else if (children.has(t.name)) {
        leftList.push(t.name)
      } else if (parents.has(t.name)) {
        rightList.push(t.name)
      } else {
        extraList.push(t.name)
      }
    }

    for (const ex of extraList) {
      if (leftList.length <= rightList.length) leftList.push(ex)
      else rightList.push(ex)
    }

    // Generous open-air horizontal corridors (580px center-to-center = 256px pure open space!)
    const colGapX = 580
    const rowGapY = 52

    const layoutColumn = (names: string[], x: number) => {
      const totalH =
        names.reduce((sum, n) => sum + (nodeHeights.get(n) || 160), 0) +
        Math.max(0, names.length - 1) * rowGapY
      let curY = -totalH / 2
      for (const n of names) {
        const h = nodeHeights.get(n) || 160
        positions[n] = { x, y: Math.round(curY) }
        curY += h + rowGapY
      }
    }

    const focusH = nodeHeights.get(focusTable) || 200
    positions[focusTable] = { x: 0, y: Math.round(-focusH / 2) }
    layoutColumn(leftList, -colGapX)
    layoutColumn(rightList, colGapX)
    return positions
  }

  // Spacious Dagre LR layout for Depth 2–3 and multi-hop Join Paths
  const g = new dagre.graphlib.Graph()
  g.setDefaultEdgeLabel(() => ({}))
  g.setGraph({
    rankdir: 'LR',
    nodesep: 58,
    ranksep: 200,
    marginx: 60,
    marginy: 60,
    ranker: 'network-simplex',
  })

  for (const t of tables) {
    const h = nodeHeights.get(t.name) || 170
    g.setNode(t.name, { width: NODE_WIDTH, height: h })
  }

  for (const e of edges) {
    if (e.from !== e.to) {
      g.setEdge(e.from, e.to)
    }
  }

  dagre.layout(g)

  for (const t of tables) {
    const pos = g.node(t.name)
    const h = nodeHeights.get(t.name) || 170
    if (pos) {
      positions[t.name] = {
        x: Math.round(pos.x - NODE_WIDTH / 2),
        y: Math.round(pos.y - h / 2),
      }
    } else {
      positions[t.name] = { x: 0, y: 0 }
    }
  }

  return positions
}
