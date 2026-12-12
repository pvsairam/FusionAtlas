import { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronRight,
  Search,
  Table2,
  Layers,
  X,
} from 'lucide-react'
import type { CatalogIndex } from '../data/loader'
import { getPillarMeta } from '../engine/pillars'

interface SidebarProps {
  catalog: CatalogIndex
  focusTable: string
  onSelectTable: (tableName: string, openInNewTab?: boolean) => void
  onCloseMobile?: () => void
}

const CORE_MODELS = [
  'XLA_AE_LINES',
  'AP_INVOICES_ALL',
  'GL_JE_LINES',
  'PO_HEADERS_ALL',
  'PER_ALL_PEOPLE_F',
  'EGP_SYSTEM_ITEMS_B',
  'PJF_PROJECTS_ALL_B',
]

export function Sidebar({
  catalog,
  focusTable,
  onSelectTable,
  onCloseMobile,
}: SidebarProps) {
  const [filter, setFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'TABLE' | 'VIEW'>('ALL')
  const [openPillars, setOpenPillars] = useState<Set<string>>(
    () => new Set(['Financials', 'Procurement']),
  )
  const [openApps, setOpenApps] = useState<Set<string>>(
    () => new Set(['Financials::AP', 'Financials::XLA']),
  )
  const [appLimits, setAppLimits] = useState<Record<string, number>>({})
  const sortedPillars = useMemo(
    () => [...catalog.pillars].sort((a, b) => a.localeCompare(b)),
    [catalog.pillars],
  )

  const togglePillar = (p: string) => {
    setOpenPillars((prev) => {
      const next = new Set(prev)
      if (next.has(p)) next.delete(p)
      else next.add(p)
      return next
    })
  }

  const toggleApp = (key: string) => {
    setOpenApps((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const q = filter.trim().toLowerCase()

  const grouped = useMemo(() => {
    const pillarMap = new Map<string, Map<string, typeof catalog.tables>>()
    for (const t of catalog.tables) {
      if (typeFilter !== 'ALL' && t.type !== typeFilter) continue
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.app.toLowerCase().includes(q) &&
        !t.module.toLowerCase().includes(q) &&
        !t.desc.toLowerCase().includes(q)
      ) {
        continue
      }
      if (!pillarMap.has(t.pillar)) pillarMap.set(t.pillar, new Map())
      const appMap = pillarMap.get(t.pillar)!
      if (!appMap.has(t.app)) appMap.set(t.app, [])
      appMap.get(t.app)!.push(t)
    }
    return pillarMap
  }, [catalog.tables, q, typeFilter])

  const coreAvailable = useMemo(
    () =>
      CORE_MODELS.map((n) => catalog.tableMap.get(n)).filter(
        (x): x is NonNullable<typeof x> => Boolean(x),
      ),
    [catalog.tableMap],
  )

  return (
    <aside
      className="flex h-full w-[264px] shrink-0 flex-col border-r"
      style={{
        background: 'var(--bg-surface)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Search & Segmented Type Filter */}
      <div
        className="space-y-2 border-b p-2.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center justify-between px-0.5">
          <span
            className="text-[10.5px] font-semibold tracking-[0.06em] uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            Schema Explorer
          </span>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="rounded p-0.5 lg:hidden"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter tables & modules..."
            className="w-full rounded-md border py-1.5 pr-7 pl-8 text-[11.5px] outline-none transition-colors focus:border-[var(--border-strong)]"
            style={{
              background: 'var(--bg-surface-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          />
          {filter && (
            <button
              type="button"
              onClick={() => setFilter('')}
              className="absolute top-1/2 right-2 -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <div
          className="grid grid-cols-3 rounded-md border p-0.5"
          style={{
            background: 'var(--bg-surface-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          {(['ALL', 'TABLE', 'VIEW'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className="rounded py-0.5 text-[10.5px] font-medium transition-colors"
              style={{
                background: typeFilter === t ? 'var(--bg-surface)' : 'transparent',
                color: typeFilter === t ? 'var(--text-primary)' : 'var(--text-muted)',
                boxShadow: typeFilter === t ? '0 1px 2px rgba(0,0,0,0.08)' : 'none',
              }}
            >
              {t === 'ALL' ? 'All' : t === 'TABLE' ? 'Tables' : 'Views'}
            </button>
          ))}
        </div>
      </div>

      {/* Clean Scannable Core Models List */}
      {!q && (
        <div
          className="border-b px-2 py-2"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div
            className="mb-1 px-1.5 text-[10px] font-semibold tracking-[0.06em] uppercase"
            style={{ color: 'var(--text-muted)' }}
          >
            Core Tables
          </div>
          <div className="space-y-[1px]">
            {coreAvailable.map((tbl) => {
              const isFocus = tbl.name === focusTable
              return (
                <button
                  key={tbl.name}
                  type="button"
                  onClick={(e) => onSelectTable(tbl.name, e.metaKey || e.ctrlKey)}
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1 text-left transition-colors hover:bg-black/4 dark:hover:bg-white/5"
                  style={{
                    background: isFocus ? 'var(--accent-soft)' : 'transparent',
                  }}
                >
                  <span
                    className="font-mono-code truncate text-[11px] font-medium"
                    style={{
                      color: isFocus ? 'var(--accent)' : 'var(--text-primary)',
                    }}
                  >
                    {tbl.name}
                  </span>
                  <span
                    className="font-mono-code shrink-0 text-[9.5px]"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {tbl.app}
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Pillar -> App -> Objects Tree (Strict A–Z Alphabetical) */}
      <div className="flex-1 overflow-y-auto px-2 py-2">
        {sortedPillars.map((pillar) => {
          const appsMap = grouped.get(pillar)
          if (!appsMap || appsMap.size === 0) return null
          const pMeta = getPillarMeta(pillar)
          const totalInPillar = [...appsMap.values()].reduce((s, arr) => s + arr.length, 0)
          const isPillarOpen = Boolean(q) || openPillars.has(pillar)

          return (
            <div key={pillar} className="mb-0.5">
              <button
                type="button"
                onClick={() => togglePillar(pillar)}
                className="flex w-full items-center justify-between rounded-md px-1.5 py-1.5 text-left text-[11.5px] font-semibold transition-colors hover:bg-black/4 dark:hover:bg-white/5"
                style={{ color: 'var(--text-primary)' }}
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  {isPillarOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
                  )}
                  <span
                    className="h-1.5 w-1.5 shrink-0 rounded-full"
                    style={{ background: pMeta.color }}
                  />
                  <span className="truncate">{pillar}</span>
                </div>
                <span
                  className="font-mono-code text-[10px] font-normal"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {totalInPillar}
                </span>
              </button>

              {isPillarOpen && (
                <div className="ml-2.5 border-l pl-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
                  {[...appsMap.entries()]
                    .sort((a, b) => a[0].localeCompare(b[0]))
                    .map(([app, objs]) => {
                      const appKey = `${pillar}::${app}`
                      const isAppOpen = Boolean(q) || openApps.has(appKey)
                      return (
                        <div key={appKey} className="mb-0.5">
                          <button
                            type="button"
                            onClick={() => toggleApp(appKey)}
                            className="flex w-full items-center justify-between rounded-md px-1.5 py-1 text-left text-[11px] font-medium transition-colors hover:bg-black/4 dark:hover:bg-white/5"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            <div className="flex items-center gap-1.5">
                              {isAppOpen ? (
                                <ChevronDown className="h-3 w-3" style={{ color: 'var(--text-muted)' }} />
                              ) : (
                                <ChevronRight className="h-3 w-3" style={{ color: 'var(--text-muted)' }} />
                              )}
                              <span className="font-mono-code font-semibold">{app}</span>
                            </div>
                            <span className="font-mono-code text-[9.5px]" style={{ color: 'var(--text-muted)' }}>
                              {objs.length}
                            </span>
                          </button>

                          {isAppOpen && (
                            <div className="space-y-[1px] pl-3">
                              {objs.slice(0, appLimits[appKey] || 150).map((obj) => {
                                const active = obj.name === focusTable
                                return (
                                  <button
                                    key={obj.name}
                                    type="button"
                                    onClick={(e) => onSelectTable(obj.name, e.metaKey || e.ctrlKey)}
                                    className="flex w-full items-center justify-between gap-1.5 rounded-md px-2 py-1 text-left transition-colors hover:bg-black/4 dark:hover:bg-white/5"
                                    style={{
                                      background: active ? 'var(--accent-soft)' : 'transparent',
                                      color: active ? 'var(--accent)' : 'var(--text-secondary)',
                                    }}
                                    title={`${obj.name} · ${obj.colCount} cols · ${obj.relCount} joins (Ctrl/Cmd+Click for new tab)`}
                                  >
                                    <div className="flex min-w-0 items-center gap-1.5">
                                      {obj.type === 'VIEW' ? (
                                        <Layers className="h-3 w-3 shrink-0 opacity-60" />
                                      ) : (
                                        <Table2 className="h-3 w-3 shrink-0 opacity-60" />
                                      )}
                                      <span className="font-mono-code truncate text-[10.5px]">
                                        {obj.name}
                                      </span>
                                    </div>
                                    {obj.relCount > 0 && (
                                      <span className="font-mono-code shrink-0 text-[9.5px] opacity-55">
                                        {obj.relCount}
                                      </span>
                                    )}
                                  </button>
                                )
                              })}
                              {objs.length > (appLimits[appKey] || 150) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setAppLimits((prev) => ({
                                      ...prev,
                                      [appKey]: (prev[appKey] || 150) + 200,
                                    }))
                                  }
                                  className="mt-0.5 w-full rounded px-2 py-1 text-left text-[10px] font-medium hover:underline"
                                  style={{ color: 'var(--accent)' }}
                                >
                                  Load more (+{Math.min(200, objs.length - (appLimits[appKey] || 150))} of {objs.length - (appLimits[appKey] || 150)} remaining)
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Quiet Footer */}
      <div
        className="flex items-center justify-between border-t px-3 py-2 text-[10px]"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <span>Oracle Fusion {catalog.manifest.version}</span>
        <span className="font-mono-code">
          {catalog.manifest.stats.totalObjects.toLocaleString()} obj ·{' '}
          {catalog.manifest.stats.relationships.total.toLocaleString()} rel
        </span>
      </div>
    </aside>
  )
}
