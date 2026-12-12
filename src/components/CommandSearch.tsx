import { useEffect, useMemo, useRef, useState } from 'react'
import { Search, Table2, Layers, Columns3, FileText, X, CornerDownLeft } from 'lucide-react'
import type { CatalogIndex, CompactColumnsIndex } from '../data/loader'
import { loadColumnsIndex } from '../data/loader'
import { getPillarMeta } from '../engine/pillars'

interface CommandSearchProps {
  open: boolean
  catalog: CatalogIndex
  onClose: () => void
  onSelectTable: (tableName: string, openInNewTab?: boolean) => void
}

export function CommandSearch({
  open,
  catalog,
  onClose,
  onSelectTable,
}: CommandSearchProps) {
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<'tables' | 'columns' | 'descriptions'>('tables')
  const [colIndex, setColIndex] = useState<CompactColumnsIndex | null>(null)
  const [activeIdx, setActiveIdx] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20)
      setActiveIdx(0)
    }
  }, [open])

  // Lazily load columns-index.json only when the user opens Column Search
  useEffect(() => {
    if (open && mode === 'columns' && !colIndex) {
      loadColumnsIndex().then(setColIndex)
    }
  }, [open, mode, colIndex])

  const q = query.trim().toLowerCase()

  const tableResults = useMemo(() => {
    if (mode !== 'tables' && mode !== 'descriptions') return []
    const list = catalog.tables
    if (!q) return list.slice(0, 24)
    const scored: Array<{ t: (typeof list)[number]; score: number }> = []
    for (const t of list) {
      const nameL = t.name.toLowerCase()
      const descL = t.desc.toLowerCase()
      const modL = `${t.app} ${t.module} ${t.pillar}`.toLowerCase()
      if (mode === 'tables') {
        if (nameL === q) scored.push({ t, score: 100 })
        else if (nameL.startsWith(q)) scored.push({ t, score: 80 })
        else if (nameL.includes(q)) scored.push({ t, score: 60 })
        else if (modL.includes(q)) scored.push({ t, score: 30 })
      } else {
        if (descL.includes(q)) scored.push({ t, score: 70 })
        else if (nameL.includes(q)) scored.push({ t, score: 40 })
      }
    }
    return scored
      .sort((a, b) => b.score - a.score || b.t.relCount - a.t.relCount)
      .slice(0, 30)
      .map((x) => x.t)
  }, [catalog.tables, mode, q])

  const columnResults = useMemo(() => {
    if (mode !== 'columns' || !colIndex) return []
    const { tables: allNames, cols } = colIndex
    if (!q) {
      return [
        'INVOICE_ID',
        'AE_HEADER_ID',
        'AE_LINE_NUM',
        'CODE_COMBINATION_ID',
        'VENDOR_ID',
        'PO_HEADER_ID',
        'PERSON_ID',
        'LEDGER_ID',
        'PARTY_ID',
      ]
        .filter((k) => cols[k])
        .map((k) => ({ col: k, tables: cols[k].map((i) => allNames[i]) }))
    }
    const matches: Array<{ col: string; indices: number[]; score: number }> = []
    for (const [col, indices] of Object.entries(cols)) {
      const cL = col.toLowerCase()
      if (cL === q) matches.push({ col, indices, score: 100 })
      else if (cL.startsWith(q)) matches.push({ col, indices, score: 80 })
      else if (cL.includes(q)) matches.push({ col, indices, score: 50 })
    }
    return matches
      .sort((a, b) => b.score - a.score || b.indices.length - a.indices.length)
      .slice(0, 24)
      .map((m) => ({ col: m.col, tables: m.indices.map((i) => allNames[i]) }))
  }, [mode, colIndex, q])

  useEffect(() => {
    setActiveIdx(0)
  }, [query, mode])

  if (!open) return null

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      onClose()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      const max = mode === 'columns' ? columnResults.length : tableResults.length
      setActiveIdx((i) => Math.min(Math.max(0, max - 1), i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      if (mode !== 'columns' && tableResults[activeIdx]) {
        onSelectTable(tableResults[activeIdx].name, e.metaKey || e.ctrlKey)
        onClose()
      } else if (mode === 'columns' && columnResults[activeIdx]?.tables[0]) {
        onSelectTable(columnResults[activeIdx].tables[0], e.metaKey || e.ctrlKey)
        onClose()
      }
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[11vh] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--popover-shadow)',
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input */}
        <div
          className="flex items-center gap-3 border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              mode === 'tables'
                ? 'Search Oracle Fusion tables & views (e.g. XLA_AE_LINES, AP_INVOICES)...'
                : mode === 'columns'
                  ? 'Search column names across all tables (e.g. AE_HEADER_ID, VENDOR_ID)...'
                  : 'Search table descriptions (e.g. subledger journal, supplier, invoice)...'
            }
            className="flex-1 bg-transparent text-[13.5px] outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 hover:bg-black/10 dark:hover:bg-white/10"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search Mode Tabs */}
        <div
          className="flex items-center gap-1 border-b px-3 py-2"
          style={{
            background: 'var(--bg-surface-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {(
            [
              ['tables', 'Tables & Views', Table2],
              ['columns', 'Columns', Columns3],
              ['descriptions', 'Descriptions', FileText],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setMode(id)}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition-colors"
              style={{
                background: mode === id ? 'var(--bg-surface)' : 'transparent',
                color: mode === id ? 'var(--text-primary)' : 'var(--text-muted)',
                boxShadow: mode === id ? '0 1px 2px rgba(0,0,0,0.1)' : 'none',
              }}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Results */}
        <div className="max-h-[420px] overflow-y-auto p-2">
          {mode !== 'columns' ? (
            tableResults.length === 0 ? (
              <div className="py-10 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
                No matching tables or views found.
              </div>
            ) : (
              <div className="space-y-0.5">
                {tableResults.map((t, idx) => {
                  const pMeta = getPillarMeta(t.pillar)
                  const selected = idx === activeIdx
                  return (
                    <button
                      key={t.name}
                      type="button"
                      onMouseEnter={() => setActiveIdx(idx)}
                      onClick={(e) => {
                        onSelectTable(t.name, e.metaKey || e.ctrlKey)
                        onClose()
                      }}
                      className="flex w-full items-start justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors"
                      style={{
                        background: selected ? 'var(--accent-soft)' : 'transparent',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          {t.type === 'VIEW' ? (
                            <Layers className="h-3.5 w-3.5 shrink-0" style={{ color: pMeta.color }} />
                          ) : (
                            <Table2 className="h-3.5 w-3.5 shrink-0" style={{ color: pMeta.color }} />
                          )}
                          <span
                            className="font-mono-code truncate text-[12.5px] font-semibold"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {t.name}
                          </span>
                          <span
                            className="rounded px-1.5 py-[1px] text-[10px] font-medium"
                            style={{ background: pMeta.bg, color: pMeta.color }}
                          >
                            {t.app}
                          </span>
                          <span className="truncate text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                            {t.module}
                          </span>
                        </div>
                        {t.desc && (
                          <p
                            className="mt-0.5 truncate text-[11px]"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {t.desc}
                          </p>
                        )}
                      </div>
                      <div className="shrink-0 text-right font-mono-code text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                        <div>{t.colCount} cols</div>
                        <div>{t.relCount} joins</div>
                      </div>
                    </button>
                  )
                })}
              </div>
            )
          ) : !colIndex ? (
            <div className="py-10 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              Loading global column index...
            </div>
          ) : columnResults.length === 0 ? (
            <div className="py-10 text-center text-[12.5px]" style={{ color: 'var(--text-muted)' }}>
              No matching columns found.
            </div>
          ) : (
            <div className="space-y-1">
              {columnResults.map(({ col, tables }, idx) => {
                const selected = idx === activeIdx
                return (
                  <div
                    key={col}
                    onMouseEnter={() => setActiveIdx(idx)}
                    className="rounded-xl px-3 py-2 transition-colors"
                    style={{
                      background: selected ? 'var(--accent-soft)' : 'transparent',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="font-mono-code text-[12.5px] font-semibold"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {col}
                      </span>
                      <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
                        in {tables.length} object{tables.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {tables.slice(0, 8).map((tbl) => (
                        <button
                          key={tbl}
                          type="button"
                          onClick={(e) => {
                            onSelectTable(tbl, e.metaKey || e.ctrlKey)
                            onClose()
                          }}
                          className="font-mono-code rounded-md border px-2 py-0.5 text-[10.5px] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          style={{
                            background: 'var(--bg-surface)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }}
                        >
                          {tbl}
                        </button>
                      ))}
                      {tables.length > 8 && (
                        <span className="px-1 py-0.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
                          +{tables.length - 8} more
                        </span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer Hints */}
        <div
          className="flex items-center justify-between border-t px-4 py-2 text-[10.5px]"
          style={{
            background: 'var(--bg-surface-subtle)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <span className="flex items-center gap-1.5">
            <CornerDownLeft className="h-3 w-3" /> Open table · Ctrl/Cmd+Click to open in new tab
          </span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  )
}
