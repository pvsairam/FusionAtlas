export type RelationshipTier = 'official' | 'view' | 'bridge' | 'inferred'

export type CardDensity = 'keys' | 'core' | 'all'

export interface CompactKeyColumn {
  n: string
  t: string
  nn: number
  pk: number
  fk: number
}

export interface CatalogTable {
  name: string
  pillar: string
  module: string
  app: string
  type: 'TABLE' | 'VIEW'
  desc: string
  docUrl: string
  pk: string[]
  pkName: string | null
  colCount: number
  relCount: number
  isHub: boolean
  keyCols: CompactKeyColumn[]
}

export interface RelationshipEdgeData {
  id: string
  from: string
  to: string
  fromCols: string[]
  toCols: string[]
  tier: RelationshipTier
  cardinality: '1:1' | 'N:1' | '1:N'
  label?: string
  filter?: string
  viewCount?: number
  evidence: string
  description?: string
}

export interface FullColumn {
  name: string
  type: string
  notNull: boolean
  description: string
}

export interface TableIndex {
  name: string
  unique: boolean
  columns: string[]
}

export interface TableDetail {
  name: string
  schema: string
  tablespace: string
  description: string
  primaryKey: { name: string; columns: string[] } | null
  columns: FullColumn[]
  indexes: TableIndex[]
  viewSql: string | null
}

export interface CatalogPayload {
  tables: CatalogTable[]
  edges: RelationshipEdgeData[]
}

export interface ManifestPayload {
  version: string
  mode: string
  generatedAt: string
  source: string
  stats: {
    totalObjects: number
    tables: number
    views: number
    modules: number
    totalColumns: number
    distinctColumns: number
    relationships: {
      total: number
      official: number
      view: number
      bridge: number
      inferred: number
    }
  }
  pillars: Record<string, { count: number; apps: Record<string, number> }>
}

export interface VisibleColumnRow {
  n: string
  t: string
  nn: boolean
  pk: boolean
  fk: boolean
}

export interface CanvasTab {
  id: string
  focusTable: string
  depth: 1 | 2 | 3
  extraTables: string[]
  hiddenTables: string[]
}
