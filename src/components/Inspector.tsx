import { useEffect, useMemo, useState } from 'react'
import {
  ExternalLink,
  KeyRound,
  Link2,
  Search,
  Plus,
  Crosshair,
  Code2,
  Copy,
  Check,
  X,
  Database,
  ArrowUpRight,
  ArrowDownLeft,
  Info,
} from 'lucide-react'
import type { CatalogIndex } from '../data/loader'
import { loadTableDetail } from '../data/loader'
import type { RelationshipEdgeData, TableDetail } from '../types/schema'
import { isFlexfieldColumn, isWhoColumn, TIER_META } from '../engine/pillars'

interface InspectorProps {
  catalog: CatalogIndex
  tableName: string | null
  onFocusTable: (name: string) => void
  onAddTableToCanvas: (name: string) => void
  onSelectEdge: (edge: RelationshipEdgeData) => void
  onClose?: () => void
}

export function Inspector({
  catalog,
  tableName,
  onFocusTable,
  onAddTableToCanvas,
  onSelectEdge,
  onClose,
}: InspectorProps) {
  const [detail, setDetail] = useState<TableDetail | null>(null)
  const [loading, setLoading] = useState(false)
  const [tab, setTab] = useState<'columns' | 'relations' | 'indexes' | 'sql'>('columns')
  const [colQuery, setColQuery] = useState('')
  const [hideWho, setHideWho] = useState(true)
  const [hideFlex, setHideFlex] = useState(true)
  const [keysOnly, setKeysOnly] = useState(false)
  const [copiedSql, setCopiedSql] = useState(false)

  const tableMeta = tableName ? catalog.tableMap.get(tableName) || null : null

  useEffect(() => {
    if (!tableMeta) {
      setDetail(null)
      return
    }
    let cancelled = false
    setLoading(true)
    loadTableDetail(tableMeta.app, tableMeta.name).then((d) => {
      if (!cancelled) {
        setDetail(d)
        setLoading(false)
        if (tab === 'sql' && !d?.viewSql) setTab('columns')
      }
    })
    return () => {
      cancelled = true
    }
  }, [tableMeta, tab])

  const outbound = useMemo(
    () => (tableName ? catalog.outbound.get(tableName) || [] : []),
    [catalog, tableName],
  )
  const inbound = useMemo(
    () => (tableName ? catalog.inbound.get(tableName) || [] : []),
    [catalog, tableName],
  )

  const hasOfficialFk = useMemo(
    () => [...outbound, ...inbound].some((e) => e.tier === 'official'),
    [outbound, inbound],
  )

  const pkSet = useMemo(() => new Set(tableMeta?.pk || []), [tableMeta])
  const fkSet = useMemo(() => {
    const s = new Set<string>()
    outbound.forEach((e) => e.fromCols.forEach((c) => s.add(c)))
    return s
  }, [outbound])

  const filteredColumns = useMemo(() => {
    if (!detail) return []
    const q = colQuery.trim().toLowerCase()
    return detail.columns.filter((c) => {
      const isPk = pkSet.has(c.name)
      const isFk = fkSet.has(c.name)
      if (keysOnly && !isPk && !isFk) return false
      if (!q && !keysOnly) {
        if (hideWho && !isPk && !isFk && isWhoColumn(c.name)) return false
        if (hideFlex && !isPk && !isFk && isFlexfieldColumn(c.name)) return false
      }
      if (q) {
        return (
          c.name.toLowerCase().includes(q) ||
          c.type.toLowerCase().includes(q) ||
          c.description.toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [detail, colQuery, hideWho, hideFlex, keysOnly, pkSet, fkSet])

  if (!tableMeta) {
    return (
      <aside
        className="flex h-full w-[340px] shrink-0 flex-col items-center justify-center border-l p-6 text-center"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <Database className="mb-2 h-7 w-7 opacity-35" />
        <p className="text-[12px]">
          Select any table card to inspect columns, primary keys, indexes, and official Oracle 26D documentation.
        </p>
      </aside>
    )
  }

  const copyViewSql = async () => {
    if (!detail?.viewSql) return
    await navigator.clipboard.writeText(detail.viewSql)
    setCopiedSql(true)
    setTimeout(() => setCopiedSql(false), 1800)
  }

  return (
    <aside
      className="flex h-full w-[348px] shrink-0 flex-col border-l"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Clean Typographic Header (No rainbow pill clutter) */}
      <div
        className="space-y-2.5 border-b p-3.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div
              className="flex items-center gap-1.5 text-[10.5px]"
              style={{ color: 'var(--text-muted)' }}
            >
              <span>{tableMeta.pillar}</span>
              <span className="opacity-40">/</span>
              <span className="truncate">{tableMeta.module}</span>
              <span className="opacity-40">·</span>
              <span className="font-mono-code font-medium">{tableMeta.type}</span>
            </div>
            <h2
              className="font-mono-code mt-1 break-all text-[13.5px] font-bold tracking-[-0.02em]"
              style={{ color: 'var(--text-primary)' }}
            >
              {tableMeta.name}
            </h2>
          </div>

          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 transition-colors hover:bg-black/5 dark:hover:bg-white/6"
              style={{ color: 'var(--text-muted)' }}
              aria-label="Close inspector"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {(detail?.description || tableMeta.desc) && (
          <p
            className="text-[11.5px] leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            {detail?.description || tableMeta.desc}
          </p>
        )}

        {/* Primary Key Strip */}
        {tableMeta.pk.length > 0 && (
          <div
            className="rounded-md border px-2.5 py-2"
            style={{
              background: 'var(--bg-surface-subtle)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="mb-1 flex items-center justify-between text-[10px]">
              <span
                className="flex items-center gap-1 font-semibold uppercase tracking-wider"
                style={{ color: 'var(--pk-color)' }}
              >
                <KeyRound className="h-3 w-3" />
                {tableMeta.pk.length > 1 ? `Composite PK (${tableMeta.pk.length})` : 'Primary Key'}
              </span>
              {tableMeta.pkName && (
                <span className="font-mono-code" style={{ color: 'var(--text-muted)' }}>
                  {tableMeta.pkName}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {tableMeta.pk.map((col) => (
                <span
                  key={col}
                  className="font-mono-code rounded border px-1.5 py-[1px] text-[10.5px] font-medium"
                  style={{
                    background: 'var(--bg-surface)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {col}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Transparent Provenance Notice (lives quietly inside Inspector, never blocks canvas) */}
        {!hasOfficialFk && (
          <div
            className="flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-[10.5px] leading-snug"
            style={{
              background: 'var(--bg-surface-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
          >
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: 'var(--edge-bridge)' }} />
            <span>
              Oracle 26D docs list 0 Foreign Keys for this object. Displayed links come from verified Bridges, Oracle Views, or strict same-module key inference.
            </span>
          </div>
        )}

        {/* Clean Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onFocusTable(tableMeta.name)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[11.5px] font-medium text-white transition-opacity hover:opacity-90"
            style={{ background: 'var(--accent)' }}
          >
            <Crosshair className="h-3.5 w-3.5" />
            <span>Focus Diagram</span>
          </button>
          <a
            href={tableMeta.docUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors hover:border-[var(--border-strong)]"
            style={{
              background: 'var(--bg-surface-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <span>Oracle 26D Docs</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      {/* Tabs */}
      <div
        className="flex border-b px-2.5 pt-1"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        {(
          [
            ['columns', `Columns (${tableMeta.colCount})`],
            ['relations', `Joins (${outbound.length + inbound.length})`],
            ['indexes', `Indexes (${detail?.indexes.length ?? 0})`],
            ...(detail?.viewSql ? ([['sql', 'View SQL']] as const) : []),
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className="border-b-2 px-2 py-1.5 text-[11px] font-medium transition-colors"
            style={{
              borderColor: tab === id ? 'var(--accent)' : 'transparent',
              color: tab === id ? 'var(--text-primary)' : 'var(--text-muted)',
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto">
        {loading && (
          <div className="p-6 text-center text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            Loading {tableMeta.app} module metadata...
          </div>
        )}

        {!loading && tab === 'columns' && detail && (
          <div className="flex flex-col">
            <div
              className="sticky top-0 z-10 space-y-2 border-b p-3"
              style={{
                background: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={colQuery}
                  onChange={(e) => setColQuery(e.target.value)}
                  placeholder="Filter columns..."
                  className="w-full rounded-md border py-1.5 pr-7 pl-8 text-[11.5px] outline-none focus:border-[var(--border-strong)]"
                  style={{
                    background: 'var(--bg-surface-subtle)',
                    borderColor: 'var(--border-subtle)',
                    color: 'var(--text-primary)',
                  }}
                />
                {colQuery && (
                  <button
                    type="button"
                    onClick={() => setColQuery('')}
                    className="absolute top-1/2 right-2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1 text-[10px]">
                {[
                  { label: 'Hide WHO', active: hideWho, onClick: () => setHideWho((v) => !v) },
                  { label: 'Hide Flexfields', active: hideFlex, onClick: () => setHideFlex((v) => !v) },
                  { label: 'Keys Only', active: keysOnly, onClick: () => setKeysOnly((v) => !v) },
                ].map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={chip.onClick}
                    className="rounded border px-2 py-0.5 font-medium transition-colors"
                    style={{
                      background: chip.active ? 'var(--bg-surface-hover)' : 'transparent',
                      borderColor: chip.active ? 'var(--border-strong)' : 'var(--border-subtle)',
                      color: chip.active ? 'var(--text-primary)' : 'var(--text-muted)',
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
                <span className="font-mono-code ml-auto text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {filteredColumns.length}/{detail.columns.length}
                </span>
              </div>
            </div>

            <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filteredColumns.map((col) => {
                const isPk = pkSet.has(col.name)
                const isFk = fkSet.has(col.name)
                return (
                  <div
                    key={col.name}
                    className="px-3.5 py-2 transition-colors hover:bg-black/[0.02] dark:hover:bg-white/[0.02]"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        {isPk && (
                          <KeyRound className="h-3 w-3 shrink-0" style={{ color: 'var(--pk-color)' }} />
                        )}
                        {!isPk && isFk && (
                          <Link2 className="h-3 w-3 shrink-0" style={{ color: 'var(--fk-color)' }} />
                        )}
                        <span
                          className={`font-mono-code truncate text-[11px] ${isPk ? 'font-semibold' : 'font-medium'}`}
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {col.name}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono-code text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          {col.type}
                        </span>
                        {col.notNull && (
                          <span
                            className="font-mono-code text-[9px] font-semibold"
                            style={{ color: 'var(--text-secondary)' }}
                            title="NOT NULL"
                          >
                            NN
                          </span>
                        )}
                      </div>
                    </div>
                    {col.description && (
                      <p className="mt-1 text-[10.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                        {col.description}
                      </p>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {!loading && tab === 'relations' && (
          <div className="space-y-4 p-3.5">
            {outbound.length === 0 && inbound.length === 0 && (
              <div
                className="rounded-lg border p-4 text-center text-[11.5px]"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                No documented or verified relationships found for{' '}
                <span className="font-mono-code">{tableMeta.name}</span>.
              </div>
            )}

            {outbound.length > 0 && (
              <div>
                <h3
                  className="mb-2 flex items-center gap-1 text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  <span>Outbound / Parents ({outbound.length})</span>
                </h3>
                <div className="space-y-1.5">
                  {outbound.map((e) => {
                    const tm = TIER_META[e.tier]
                    return (
                      <div
                        key={e.id}
                        className="rounded-md border p-2.5 transition-colors hover:border-[var(--border-strong)]"
                        style={{
                          background: 'var(--bg-surface-subtle)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onFocusTable(e.to)}
                            className="font-mono-code truncate text-[11.5px] font-semibold hover:underline"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {e.to}
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onAddTableToCanvas(e.to)}
                              className="rounded p-1 hover:bg-black/8 dark:hover:bg-white/8"
                              title="Add to canvas"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onSelectEdge(e)}
                              className="font-mono-code rounded border px-1.5 py-0.5 text-[9.5px] font-medium hover:border-[var(--border-strong)]"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              SQL
                            </button>
                          </div>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: tm.dotColor }}
                          />
                          <span style={{ color: 'var(--text-secondary)' }}>{tm.shortLabel}</span>
                          <span style={{ color: 'var(--text-faint)' }}>·</span>
                          <span className="font-mono-code" style={{ color: 'var(--text-muted)' }}>
                            {e.fromCols.join(', ')} → {e.toCols.join(', ')}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {inbound.length > 0 && (
              <div>
                <h3
                  className="mb-2 flex items-center gap-1 text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--text-muted)' }}
                >
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  <span>Inbound / Children ({inbound.length})</span>
                </h3>
                <div className="space-y-1.5">
                  {inbound.map((e) => {
                    const tm = TIER_META[e.tier]
                    return (
                      <div
                        key={e.id}
                        className="rounded-md border p-2.5 transition-colors hover:border-[var(--border-strong)]"
                        style={{
                          background: 'var(--bg-surface-subtle)',
                          borderColor: 'var(--border-subtle)',
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onFocusTable(e.from)}
                            className="font-mono-code truncate text-[11.5px] font-semibold hover:underline"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {e.from}
                          </button>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onAddTableToCanvas(e.from)}
                              className="rounded p-1 hover:bg-black/8 dark:hover:bg-white/8"
                              title="Add to canvas"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onSelectEdge(e)}
                              className="font-mono-code rounded border px-1.5 py-0.5 text-[9.5px] font-medium hover:border-[var(--border-strong)]"
                              style={{
                                background: 'var(--bg-surface)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              SQL
                            </button>
                          </div>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: tm.dotColor }}
                          />
                          <span style={{ color: 'var(--text-secondary)' }}>{tm.shortLabel}</span>
                          <span style={{ color: 'var(--text-faint)' }}>·</span>
                          <span className="font-mono-code" style={{ color: 'var(--text-muted)' }}>
                            {e.fromCols.join(', ')} → {e.toCols.join(', ')}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {!loading && tab === 'indexes' && detail && (
          <div className="space-y-2 p-3.5">
            {detail.indexes.length === 0 ? (
              <p className="text-center text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
                No indexes published in Oracle 26D docs for this object.
              </p>
            ) : (
              detail.indexes.map((idx) => (
                <div
                  key={idx.name}
                  className="rounded-md border p-2.5"
                  style={{
                    background: 'var(--bg-surface-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-code text-[11px] font-semibold">{idx.name}</span>
                    <span
                      className="font-mono-code text-[9.5px] font-medium"
                      style={{ color: idx.unique ? 'var(--pk-color)' : 'var(--text-muted)' }}
                    >
                      {idx.unique ? 'UNIQUE' : 'INDEX'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {idx.columns.map((c) => (
                      <span
                        key={c}
                        className="font-mono-code rounded border px-1.5 py-[1px] text-[10px]"
                        style={{
                          background: 'var(--bg-surface)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {!loading && tab === 'sql' && detail?.viewSql && (
          <div className="p-3.5">
            <div
              className="overflow-hidden rounded-lg border"
              style={{
                background: 'var(--bg-app)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div
                className="flex items-center justify-between border-b px-3 py-1.5 text-[10.5px]"
                style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <Code2 className="h-3.5 w-3.5" />
                  Oracle 26D View Query
                </span>
                <button
                  type="button"
                  onClick={copyViewSql}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium"
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  {copiedSql ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedSql ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <pre
                className="font-mono-code max-h-[480px] overflow-auto whitespace-pre-wrap break-words p-3 text-[11px] leading-relaxed"
                style={{ color: 'var(--text-primary)' }}
              >
                {detail.viewSql}
              </pre>
            </div>
          </div>
        )}
      </div>
    </aside>
  )
}
