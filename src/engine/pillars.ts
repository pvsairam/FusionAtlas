import type { RelationshipEdgeData, RelationshipTier } from '../types/schema'

export interface PillarMeta {
  /** Subtle muted dot/indicator color — never loud rainbow chrome */
  color: string
  bg: string
  short: string
}

export const PILLAR_COLORS: Record<string, PillarMeta> = {
  Financials: { color: '#7c8db5', bg: 'rgba(124, 141, 181, 0.12)', short: 'FIN' },
  Procurement: { color: '#5d9aa8', bg: 'rgba(93, 154, 168, 0.12)', short: 'PRC' },
  HCM: { color: '#5c9e82', bg: 'rgba(92, 158, 130, 0.12)', short: 'HCM' },
  SCM: { color: '#b89052', bg: 'rgba(184, 144, 82, 0.12)', short: 'SCM' },
  Projects: { color: '#8f7db8', bg: 'rgba(143, 125, 184, 0.12)', short: 'PRJ' },
  'Applications Common': { color: '#7d8594', bg: 'rgba(125, 133, 148, 0.12)', short: 'COM' },
  'CX Sales & Service': { color: '#b57489', bg: 'rgba(181, 116, 137, 0.12)', short: 'CX' },
}

export function getPillarMeta(pillar: string): PillarMeta {
  return PILLAR_COLORS[pillar] || { color: '#7d8594', bg: 'rgba(125, 133, 148, 0.12)', short: 'FUS' }
}

export const TIER_META: Record<
  RelationshipTier,
  {
    label: string
    shortLabel: string
    description: string
    colorVar: string
    dotColor: string
    badgeBg: string
    badgeText: string
  }
> = {
  official: {
    label: 'Official Oracle Doc',
    shortLabel: 'Official',
    description: 'Documented verbatim in Oracle Fusion Cloud 26D Foreign Keys tables.',
    colorVar: 'var(--edge-official)',
    dotColor: '#737b8c',
    badgeBg: 'rgba(115, 123, 140, 0.14)',
    badgeText: 'var(--text-primary)',
  },
  view: {
    label: 'Oracle View-Verified',
    shortLabel: 'Views',
    description: 'Extracted from Oracle’s published View SQL JOIN definitions (OFJDBC methodology).',
    colorVar: 'var(--edge-view)',
    dotColor: '#60a5fa',
    badgeBg: 'rgba(59, 130, 246, 0.12)',
    badgeText: 'var(--edge-view)',
  },
  bridge: {
    label: 'Conditional / SLA Bridge',
    shortLabel: 'Bridges',
    description: 'Verified Oracle Fusion polymorphic or architectural join (XLA ↔ GL, XLA ↔ AP, ZX Tax).',
    colorVar: 'var(--edge-bridge)',
    dotColor: '#d49b38',
    badgeBg: 'rgba(212, 155, 56, 0.14)',
    badgeText: 'var(--edge-bridge)',
  },
  inferred: {
    label: 'Same-Module Inferred',
    shortLabel: 'Inferred',
    description: 'Strict same-module PK column match. Verify cardinality before using in production SQL.',
    colorVar: 'var(--edge-inferred)',
    dotColor: '#6b7280',
    badgeBg: 'rgba(107, 114, 128, 0.14)',
    badgeText: 'var(--text-secondary)',
  },
}

const WHO_COLUMNS = new Set([
  'CREATED_BY',
  'CREATION_DATE',
  'LAST_UPDATED_BY',
  'LAST_UPDATE_DATE',
  'LAST_UPDATE_LOGIN',
  'OBJECT_VERSION_NUMBER',
  'REQUEST_ID',
  'JOB_DEFINITION_NAME',
  'JOB_DEFINITION_PACKAGE',
  'PROGRAM_APPLICATION_ID',
  'PROGRAM_ID',
  'PROGRAM_UPDATE_DATE',
  'PROGRAM_NAME',
  'PROGRAM_LOGIN_ID',
])

const FLEXFIELD_RE = /^(ATTRIBUTE|GLOBAL_ATTRIBUTE|SEGMENT|INFORMATION|FLEX|DFF|CONTEXT)[0-9_]?/

export function isWhoColumn(colName: string): boolean {
  return WHO_COLUMNS.has(colName)
}

export function isFlexfieldColumn(colName: string): boolean {
  return FLEXFIELD_RE.test(colName) || colName === 'ATTRIBUTE_CATEGORY' || colName === 'GLOBAL_ATTRIBUTE_CATEGORY'
}

export function makeTableAlias(tableName: string, usedAliases?: Set<string>): string {
  const parts = tableName
    .split('_')
    .filter((p) => p && !['ALL', 'B', 'TL', 'F', 'M', 'V', 'VL'].includes(p))
  let base = parts
    .map((p) => p[0])
    .join('')
    .toLowerCase()
  if (base.length < 2) base = tableName.slice(0, 3).toLowerCase()
  if (!usedAliases) return base
  let candidate = base
  let n = 2
  while (usedAliases.has(candidate)) {
    candidate = `${base}${n++}`
  }
  usedAliases.add(candidate)
  return candidate
}

export function generateJoinSql(edge: RelationshipEdgeData): string {
  const used = new Set<string>()
  const srcAlias = makeTableAlias(edge.from, used)
  const tgtAlias = makeTableAlias(edge.to, used)

  const onClauses = edge.fromCols.map(
    (col, i) => `${srcAlias}.${col} = ${tgtAlias}.${edge.toCols[i]}`,
  )

  if (edge.filter) {
    const resolvedFilter = edge.filter
      .replace(/\bsrc\./g, `${srcAlias}.`)
      .replace(/\btgt\./g, `${tgtAlias}.`)
    onClauses.push(resolvedFilter)
  }

  return [
    `SELECT *`,
    `FROM ${edge.from} ${srcAlias}`,
    `JOIN ${edge.to} ${tgtAlias}`,
    `  ON ${onClauses.join('\n AND ')}`,
  ].join('\n')
}

export function generateMultiHopSql(tables: string[], edges: RelationshipEdgeData[]): string {
  if (!tables.length) return ''
  const used = new Set<string>()
  const aliases = new Map<string, string>()
  for (const t of tables) {
    aliases.set(t, makeTableAlias(t, used))
  }

  const lines = [`SELECT *`, `FROM ${tables[0]} ${aliases.get(tables[0])}`]
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]
    const nextTable = tables[i + 1]
    const isForward = e.from === tables[i] && e.to === nextTable
    const fromAlias = aliases.get(e.from)!
    const toAlias = aliases.get(e.to)!

    const conds = e.fromCols.map((c, idx) =>
      isForward
        ? `${toAlias}.${e.toCols[idx]} = ${fromAlias}.${c}`
        : `${fromAlias}.${c} = ${toAlias}.${e.toCols[idx]}`,
    )
    if (e.filter) {
      conds.push(e.filter.replace(/\bsrc\./g, `${fromAlias}.`).replace(/\btgt\./g, `${toAlias}.`))
    }
    lines.push(`JOIN ${nextTable} ${aliases.get(nextTable)}`)
    lines.push(`  ON ${conds.join('\n AND ')}`)
  }
  return lines.join('\n')
}
