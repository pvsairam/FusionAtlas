import { useMemo, useState } from 'react'
import { GitFork, ArrowRight, Copy, Check, X } from 'lucide-react'
import type { CatalogIndex } from '../data/loader'
import type { RelationshipTier } from '../types/schema'
import { findJoinPaths } from '../engine/graph'
import { generateMultiHopSql, TIER_META } from '../engine/pillars'

interface PathFinderModalProps {
  open: boolean
  catalog: CatalogIndex
  defaultFrom: string
  enabledTiers: Set<RelationshipTier>
  onClose: () => void
  onPlotPath: (tables: string[]) => void
}

const PRESET_PATHS: Array<[string, string, string]> = [
  ['AP_INVOICES_ALL', 'GL_JE_LINES', 'AP Invoice → SLA → GL Journal'],
  ['AP_INVOICES_ALL', 'PO_HEADERS_ALL', 'AP Invoice → Purchase Order'],
  ['XLA_AE_LINES', 'AP_INVOICES_ALL', 'SLA Line → AP Invoice'],
  ['PER_ALL_ASSIGNMENTS_M', 'PER_EMAIL_ADDRESSES', 'HCM Assignment → Email'],
]

export function PathFinderModal({
  open,
  catalog,
  defaultFrom,
  enabledTiers,
  onClose,
  onPlotPath,
}: PathFinderModalProps) {
  const [fromTable, setFromTable] = useState(defaultFrom || 'AP_INVOICES_ALL')
  const [toTable, setToTable] = useState(
    defaultFrom === 'GL_JE_LINES' ? 'AP_INVOICES_ALL' : 'GL_JE_LINES',
  )
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null)

  const filteredFromOptions = useMemo(() => {
    const q = fromTable.trim().toUpperCase()
    return catalog.tables
      .filter((t) => !q || t.name.includes(q))
      .slice(0, 40)
      .map((t) => t.name)
  }, [catalog.tables, fromTable])

  const filteredToOptions = useMemo(() => {
    const q = toTable.trim().toUpperCase()
    return catalog.tables
      .filter((t) => !q || t.name.includes(q))
      .slice(0, 40)
      .map((t) => t.name)
  }, [catalog.tables, toTable])

  const paths = useMemo(
    () =>
      findJoinPaths(
        catalog,
        fromTable.trim().toUpperCase(),
        toTable.trim().toUpperCase(),
        enabledTiers,
        5,
      ),
    [catalog, fromTable, toTable, enabledTiers],
  )

  if (!open) return null

  const handleCopy = async (sql: string, idx: number) => {
    await navigator.clipboard.writeText(sql)
    setCopiedIdx(idx)
    setTimeout(() => setCopiedIdx(null), 1800)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 px-4 pt-[9vh] backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl overflow-hidden rounded-xl border"
        style={{
          background: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--popover-shadow)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-5 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2">
            <GitFork className="h-4 w-4" style={{ color: 'var(--accent)' }} />
            <h2 className="text-[13.5px] font-semibold">Join Path Finder</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 hover:bg-black/8 dark:hover:bg-white/8"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Inputs */}
        <div
          className="space-y-3 border-b px-5 py-4"
          style={{
            background: 'var(--bg-surface-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[1fr_auto_1fr]">
            <div>
              <label
                className="mb-1 block text-[10px] font-semibold tracking-wider uppercase"
                style={{ color: 'var(--text-muted)' }}
              >
                Start Table
              </label>
              <input
                list="fusion-tables-from"
                value={fromTable}
                onChange={(e) => setFromTable(e.target.value)}
                className="font-mono-code w-full rounded-md border px-3 py-1.5 text-[12px] outline-none focus:border-[var(--border-focus)]"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>

            <ArrowRight
              className="mx-auto mt-4 hidden h-4 w-4 sm:block"
              style={{ color: 'var(--text-muted)' }}
            />

            <div>
              <label
                className="mb-1 block text-[10px] font-semibold tracking-wider uppercase"
                style={{ color: 'var(--text-muted)' }}
              >
                Target Table
              </label>
              <input
                list="fusion-tables-to"
                value={toTable}
                onChange={(e) => setToTable(e.target.value)}
                className="font-mono-code w-full rounded-md border px-3 py-1.5 text-[12px] outline-none focus:border-[var(--border-focus)]"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              />
            </div>
          </div>

          <datalist id="fusion-tables-from">
            {filteredFromOptions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <datalist id="fusion-tables-to">
            {filteredToOptions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px]" style={{ color: 'var(--text-muted)' }}>
              Examples:
            </span>
            {PRESET_PATHS.map(([a, b, label]) => (
              <button
                key={label}
                type="button"
                onClick={() => {
                  setFromTable(a)
                  setToTable(b)
                }}
                className="rounded-md border px-2 py-0.5 text-[10.5px] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                style={{
                  background: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Found Paths */}
        <div className="max-h-[420px] space-y-3 overflow-y-auto p-5">
          {paths.length === 0 ? (
            <div className="py-8 text-center text-[12px]" style={{ color: 'var(--text-muted)' }}>
              No verified join path found within 5 hops for the currently enabled relationship tiers.
            </div>
          ) : (
            paths.map((p, idx) => {
              const sql = generateMultiHopSql(p.tables, p.edges)
              return (
                <div
                  key={idx}
                  className="overflow-hidden rounded-lg border"
                  style={{
                    background: 'var(--bg-surface-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 border-b px-3.5 py-2.5"
                    style={{ borderColor: 'var(--border-subtle)' }}
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="font-mono-code rounded px-1.5 py-0.5 text-[10px] font-semibold"
                        style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
                      >
                        {p.edges.length} hop{p.edges.length === 1 ? '' : 's'}
                      </span>
                      {p.tables.map((t, ti) => (
                        <span key={`${t}-${ti}`} className="flex items-center gap-1">
                          <span className="font-mono-code text-[11px] font-semibold">
                            {t}
                          </span>
                          {ti < p.tables.length - 1 && (
                            <ArrowRight
                              className="h-3 w-3"
                              style={{ color: TIER_META[p.edges[ti].tier].dotColor }}
                            />
                          )}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleCopy(sql, idx)}
                        className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium"
                        style={{
                          background: 'var(--bg-surface)',
                          borderColor: 'var(--border-strong)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        {copiedIdx === idx ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedIdx === idx ? 'Copied' : 'Copy SQL'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onPlotPath(p.tables)
                          onClose()
                        }}
                        className="rounded-md px-2.5 py-1 text-[11px] font-medium text-white"
                        style={{ background: 'var(--accent)' }}
                      >
                        Plot on Canvas
                      </button>
                    </div>
                  </div>

                  <pre
                    className="font-mono-code overflow-x-auto p-3 text-[11px] leading-relaxed"
                    style={{ background: 'var(--bg-app)', color: 'var(--text-primary)' }}
                  >
                    {sql}
                  </pre>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
