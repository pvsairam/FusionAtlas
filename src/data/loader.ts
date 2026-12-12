import type {
  CatalogPayload,
  CatalogTable,
  ManifestPayload,
  RelationshipEdgeData,
  TableDetail,
} from '../types/schema'

const moduleCache = new Map<string, Promise<Record<string, TableDetail>>>()
let catalogPromise: Promise<CatalogIndex> | null = null

export interface CatalogIndex {
  manifest: ManifestPayload
  tables: CatalogTable[]
  tableMap: Map<string, CatalogTable>
  edges: RelationshipEdgeData[]
  edgeMap: Map<string, RelationshipEdgeData>
  outbound: Map<string, RelationshipEdgeData[]>
  inbound: Map<string, RelationshipEdgeData[]>
  pillars: string[]
}

const DATA_BASE = `${import.meta.env.BASE_URL}data`

export async function loadCatalog(): Promise<CatalogIndex> {
  if (!catalogPromise) {
    catalogPromise = (async () => {
      const [manifestRes, catalogRes] = await Promise.all([
        fetch(`${DATA_BASE}/manifest.json`),
        fetch(`${DATA_BASE}/catalog.json`),
      ])
      if (!manifestRes.ok || !catalogRes.ok) {
        throw new Error('Failed to load FusionAtlas metadata catalog')
      }
      const manifest: ManifestPayload = await manifestRes.json()
      const payload: CatalogPayload = await catalogRes.json()

      const tableMap = new Map<string, CatalogTable>()
      const pillarSet = new Set<string>()
      for (const t of payload.tables) {
        tableMap.set(t.name, t)
        pillarSet.add(t.pillar)
      }

      const edgeMap = new Map<string, RelationshipEdgeData>()
      const outbound = new Map<string, RelationshipEdgeData[]>()
      const inbound = new Map<string, RelationshipEdgeData[]>()
      for (const e of payload.edges) {
        edgeMap.set(e.id, e)
        if (!outbound.has(e.from)) outbound.set(e.from, [])
        outbound.get(e.from)!.push(e)
        if (!inbound.has(e.to)) inbound.set(e.to, [])
        inbound.get(e.to)!.push(e)
      }

      const pillarOrder = [
        'Financials',
        'Procurement',
        'HCM',
        'SCM',
        'Projects',
        'Applications Common',
        'CX Sales & Service',
      ]
      const pillars = [...pillarSet].sort((a, b) => {
        const ia = pillarOrder.indexOf(a)
        const ib = pillarOrder.indexOf(b)
        return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
      })

      return {
        manifest,
        tables: payload.tables,
        tableMap,
        edges: payload.edges,
        edgeMap,
        outbound,
        inbound,
        pillars,
      }
    })()
  }
  return catalogPromise
}

export async function loadTableDetail(app: string, tableName: string): Promise<TableDetail | null> {
  const key = app.toUpperCase()
  if (!moduleCache.has(key)) {
    moduleCache.set(
      key,
      fetch(`${DATA_BASE}/modules/${encodeURIComponent(key)}.json`).then((res) => {
        if (!res.ok) return {}
        return res.json()
      }),
    )
  }
  const mod = await moduleCache.get(key)!
  return mod[tableName] || null
}

export interface CompactColumnsIndex {
  tables: string[]
  cols: Record<string, number[]>
}

let columnsIndexPromise: Promise<CompactColumnsIndex> | null = null

export async function loadColumnsIndex(): Promise<CompactColumnsIndex> {
  if (!columnsIndexPromise) {
    columnsIndexPromise = fetch(`${DATA_BASE}/columns-index.json`).then(async (res) => {
      if (!res.ok) return { tables: [], cols: {} }
      const raw = await res.json()
      if (raw && Array.isArray(raw.tables) && raw.cols) {
        return raw as CompactColumnsIndex
      }
      // Backward compatibility for legacy Record<string, string[]> format
      const tableSet = new Map<string, number>()
      const tables: string[] = []
      const cols: Record<string, number[]> = {}
      for (const [col, names] of Object.entries(raw as Record<string, string[]>)) {
        cols[col] = names.map((n) => {
          let idx = tableSet.get(n)
          if (idx === undefined) {
            idx = tables.length
            tables.push(n)
            tableSet.set(n, idx)
          }
          return idx
        })
      }
      return { tables, cols }
    })
  }
  return columnsIndexPromise
}
