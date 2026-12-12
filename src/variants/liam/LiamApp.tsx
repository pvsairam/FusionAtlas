import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Background,
  BackgroundVariant,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react'
import {
  Search,
  Sun,
  Moon,
  ZoomIn,
  ZoomOut,
  Scan,
  GitFork,
  MoreHorizontal,
  Download,
  LayoutGrid,
  Share2,
  Maximize2,
  Minimize2,
  Check,
  PanelLeft,
  X,
  Plus,
  Spline,
  CornerDownRight,
} from 'lucide-react'
import { loadCatalog, loadTableDetail, type CatalogIndex } from '../../data/loader'
import type {
  CardDensity,
  CatalogTable,
  RelationshipEdgeData,
  RelationshipTier,
  TableDetail,
  VisibleColumnRow,
} from '../../types/schema'
import { buildSubgraph, type BundledRelationship } from '../../engine/graph'
import { computeLayout, estimateNodeHeight } from '../../engine/layout'
import { exportCanvasPng, exportCanvasSvg } from '../../engine/export'
import { isFlexfieldColumn, isWhoColumn, TIER_META } from '../../engine/pillars'
import { JoinPopover } from '../../components/canvas/JoinPopover'
import { Sidebar } from '../../components/Sidebar'
import { Inspector } from '../../components/Inspector'
import { CommandSearch } from '../../components/CommandSearch'
import { PathFinderModal } from '../../components/PathFinderModal'
import { LiamTableNode, type LiamNodeData } from './LiamTableNode'
import { LiamEdge, type LiamEdgeData } from './LiamEdge'
import './liam.css'

const nodeTypes = { table: LiamTableNode }
const edgeTypes = { relationship: LiamEdge }

function LiamBrandMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2.5" y="3.5" width="8" height="7" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <rect x="13.5" y="13.5" width="8" height="7" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10.5 7H15C16.1 7 17 7.9 17 9V13.5" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="17" cy="7" r="2.3" fill="var(--accent)" />
    </svg>
  )
}

function LiamWorkspace({ catalog }: { catalog: CatalogIndex }) {
  const { fitView, zoomIn, zoomOut } = useReactFlow()
  const canvasWrapRef = useRef<HTMLDivElement>(null)

  const [theme, setTheme] = useState<'dark' | 'light'>('dark')
  const [focusTable, setFocusTable] = useState(() => {
    const p = new URLSearchParams(window.location.search).get('t')?.toUpperCase()
    if (p && catalog.tableMap.has(p)) return p
    return catalog.tableMap.has('XLA_AE_LINES') ? 'XLA_AE_LINES' : catalog.tables[0]?.name || ''
  })
  const [depth, setDepth] = useState<1 | 2 | 3>(1)
  const [extraTables, setExtraTables] = useState<string[]>([])
  const [cardDensity, setCardDensity] = useState<CardDensity>('keys')
  const [routing, setRouting] = useState<'curved' | 'orthogonal'>('curved')
  const [enabledTiers, setEnabledTiers] = useState<Set<RelationshipTier>>(
    () => new Set(['official', 'view', 'bridge', 'inferred']),
  )

  // Liam Philosophy: 100% full-bleed canvas! Drawers slide over ONLY when summoned.
  const [explorerOpen, setExplorerOpen] = useState(false)
  const [inspectedTable, setInspectedTable] = useState<string | null>(null)
  const [selectedEdge, setSelectedEdge] = useState<RelationshipEdgeData | BundledRelationship | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [pathFinderOpen, setPathFinderOpen] = useState(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [expandPickerFor, setExpandPickerFor] = useState<string | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [copiedShare, setCopiedShare] = useState(false)
  const [layoutNonce, setLayoutNonce] = useState(0)

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([])
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>([])
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null)
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null)
  const [loadedDetails, setLoadedDetails] = useState<Record<string, TableDetail>>({})

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
  }, [theme])

  useEffect(() => {
    const params = new URLSearchParams()
    params.set('t', focusTable)
    if (depth !== 1) params.set('d', String(depth))
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`)
  }, [focusTable, depth])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setSearchOpen((v) => !v)
      } else if (e.key === 'Escape') {
        setInspectedTable(null)
        setSelectedEdge(null)
        setMoreMenuOpen(false)
        setExpandPickerFor(null)
        if (isFullscreen) setIsFullscreen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isFullscreen])

  const subgraph = useMemo(
    () => buildSubgraph(catalog, focusTable, depth, enabledTiers, extraTables, new Set()),
    [catalog, focusTable, depth, enabledTiers, extraTables],
  )

  useEffect(() => {
    if (cardDensity === 'keys') return
    const need = subgraph.tables.filter((t) => !loadedDetails[t.name])
    if (!need.length) return
    let cancelled = false
    Promise.all(
      need.map(async (t) => [t.name, await loadTableDetail(t.app, t.name)] as const),
    ).then((res) => {
      if (cancelled) return
      setLoadedDetails((prev) => {
        const next = { ...prev }
        for (const [k, v] of res) if (v) next[k] = v
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [subgraph.tables, cardDensity, loadedDetails])

  const activeColsByTable = useMemo(() => {
    const m = new Map<string, Set<string>>()
    for (const e of subgraph.edges) {
      if (!m.has(e.from)) m.set(e.from, new Set())
      if (!m.has(e.to)) m.set(e.to, new Set())
      e.fromCols.forEach((c) => m.get(e.from)!.add(c))
      e.toCols.forEach((c) => m.get(e.to)!.add(c))
    }
    return m
  }, [subgraph.edges])

  const visibleColsByTable = useMemo(() => {
    const map = new Map<string, VisibleColumnRow[]>()
    for (const tbl of subgraph.tables) {
      const pkSet = new Set(tbl.pk)
      const activeFk = activeColsByTable.get(tbl.name) || new Set<string>()
      const detail = loadedDetails[tbl.name]
      if (cardDensity !== 'keys' && detail) {
        let cols = detail.columns.map((c) => ({
          n: c.name,
          t: c.type,
          nn: c.notNull,
          pk: pkSet.has(c.name),
          fk: activeFk.has(c.name),
        }))
        if (cardDensity === 'core') {
          cols = cols.filter((c) => c.pk || c.fk || (!isWhoColumn(c.n) && !isFlexfieldColumn(c.n)))
        }
        cols.sort((a, b) => (a.pk !== b.pk ? (a.pk ? -1 : 1) : a.fk !== b.fk ? (a.fk ? -1 : 1) : 0))
        map.set(tbl.name, cols.slice(0, 60))
      } else {
        const keyMap = new Map(tbl.keyCols.map((k) => [k.n, k]))
        const rows: VisibleColumnRow[] = []
        const added = new Set<string>()
        for (const pkCol of tbl.pk) {
          const k = keyMap.get(pkCol)
          rows.push({ n: pkCol, t: k?.t || 'NUMBER', nn: true, pk: true, fk: activeFk.has(pkCol) })
          added.add(pkCol)
        }
        for (const fkCol of activeFk) {
          if (added.has(fkCol)) continue
          const k = keyMap.get(fkCol)
          rows.push({ n: fkCol, t: k?.t || 'NUMBER', nn: Boolean(k?.nn), pk: false, fk: true })
          added.add(fkCol)
        }
        if (rows.length <= tbl.pk.length) {
          for (const k of tbl.keyCols) {
            if (added.has(k.n) || rows.length >= 9) continue
            rows.push({ n: k.n, t: k.t, nn: Boolean(k.nn), pk: Boolean(k.pk), fk: Boolean(k.fk) })
            added.add(k.n)
          }
        }
        map.set(tbl.name, rows)
      }
    }
    return map
  }, [subgraph.tables, activeColsByTable, cardDensity, loadedDetails])

  const layoutPositions = useMemo(() => {
    const heights = new Map<string, number>()
    for (const t of subgraph.tables) {
      const rows = visibleColsByTable.get(t.name) || []
      const hasPk = rows.some((r) => r.pk)
      const hasNonPk = rows.some((r) => !r.pk)
      heights.set(t.name, Math.min(430, estimateNodeHeight(rows.length, hasPk && hasNonPk)))
    }
    return computeLayout(subgraph.tables, subgraph.edges, focusTable, heights, depth)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subgraph.tables, subgraph.edges, focusTable, depth, layoutNonce])

  const prevPosRef = useRef<Map<string, { x: number; y: number }>>(new Map())
  useEffect(() => {
    prevPosRef.current = new Map(Object.entries(layoutPositions))
  }, [layoutPositions])

  const highlight = useMemo(() => {
    const activeEdge =
      selectedEdge || (hoveredEdgeId ? subgraph.edges.find((e) => e.id === hoveredEdgeId) || null : null)
    const litNodes = new Set<string>()
    const litEdges = new Set<string>()
    const litCols = new Map<string, Set<string>>()
    const addCol = (t: string, c: string) => {
      if (!litCols.has(t)) litCols.set(t, new Set())
      litCols.get(t)!.add(c)
    }
    if (activeEdge) {
      litNodes.add(activeEdge.from)
      litNodes.add(activeEdge.to)
      litEdges.add(activeEdge.id)
      activeEdge.fromCols.forEach((c) => addCol(activeEdge.from, c))
      activeEdge.toCols.forEach((c) => addCol(activeEdge.to, c))
    } else if (hoveredNodeId) {
      litNodes.add(hoveredNodeId)
      for (const e of subgraph.edges) {
        if (e.from === hoveredNodeId || e.to === hoveredNodeId) {
          litEdges.add(e.id)
          litNodes.add(e.from)
          litNodes.add(e.to)
          e.fromCols.forEach((c) => addCol(e.from, c))
          e.toCols.forEach((c) => addCol(e.to, c))
        }
      }
    }
    return { active: litNodes.size > 0, litNodes, litEdges, litCols }
  }, [selectedEdge, hoveredEdgeId, hoveredNodeId, subgraph.edges])

  const focusOn = useCallback((name: string) => {
    setFocusTable(name)
    setExtraTables([])
    setSelectedEdge(null)
    setExpandPickerFor(null)
    setExplorerOpen(false)
  }, [])

  useEffect(() => {
    const nextNodes: Node[] = subgraph.tables.map((tbl) => {
      const pos = prevPosRef.current.get(tbl.name) || layoutPositions[tbl.name] || { x: 0, y: 0 }
      const nodeData: LiamNodeData = {
        table: tbl,
        visibleCols: visibleColsByTable.get(tbl.name) || [],
        isFocus: tbl.name === focusTable,
        isSelected: tbl.name === inspectedTable,
        isHighlighted: highlight.litNodes.has(tbl.name),
        isDimmed: highlight.active && !highlight.litNodes.has(tbl.name),
        highlightedCols: highlight.litCols.get(tbl.name) || new Set(),
        hiddenNeighbors: subgraph.hiddenNeighborCounts.get(tbl.name) || 0,
        onFocus: focusOn,
        onInspect: (name) => setInspectedTable(name),
        onExpandNeighbors: (name) => setExpandPickerFor(name),
      }
      return { id: tbl.name, type: 'table', position: pos, data: nodeData }
    })

    const pairBuckets = new Map<string, RelationshipEdgeData[]>()
    for (const rel of subgraph.edges) {
      const k = rel.from <= rel.to ? `${rel.from}::${rel.to}` : `${rel.to}::${rel.from}`
      if (!pairBuckets.has(k)) pairBuckets.set(k, [])
      pairBuckets.get(k)!.push(rel)
    }

    const nextEdges: Edge[] = subgraph.edges.map((rel) => {
      const k = rel.from <= rel.to ? `${rel.from}::${rel.to}` : `${rel.to}::${rel.from}`
      const bucket = pairBuckets.get(k) || [rel]
      const sPos = prevPosRef.current.get(rel.from) || layoutPositions[rel.from] || { x: 0, y: 0 }
      const tPos = prevPosRef.current.get(rel.to) || layoutPositions[rel.to] || { x: 0, y: 0 }
      const sCols = visibleColsByTable.get(rel.from) || []
      const tCols = visibleColsByTable.get(rel.to) || []
      const srcCol = rel.fromCols.find((c) => sCols.some((r) => r.n === c))
      const tgtCol = rel.toCols.find((c) => tCols.some((r) => r.n === c))
      const isSelf = rel.from === rel.to
      const ltr = sPos.x <= tPos.x

      const edgeData: LiamEdgeData = {
        rel,
        isHighlighted: highlight.litEdges.has(rel.id),
        isEdgeHovered: hoveredEdgeId === rel.id,
        isSelected: selectedEdge?.id === rel.id,
        isDimmed: highlight.active && !highlight.litEdges.has(rel.id),
        routing,
        parallelIndex: bucket.indexOf(rel),
        parallelCount: bucket.length,
        onSelectEdge: (r) => setSelectedEdge(r),
      }

      return {
        id: rel.id,
        source: rel.from,
        target: rel.to,
        sourceHandle: isSelf
          ? srcCol ? `r:${srcCol}` : 'r:__table'
          : srcCol ? (ltr ? `r:${srcCol}` : `ls:${srcCol}`) : 'r:__table',
        targetHandle: isSelf
          ? tgtCol ? `rt:${tgtCol}` : 'r:__table'
          : tgtCol ? (ltr ? `l:${tgtCol}` : `rt:${tgtCol}`) : 'l:__table',
        type: 'relationship',
        data: edgeData,
        zIndex: selectedEdge?.id === rel.id || highlight.litEdges.has(rel.id) ? 20 : 1,
      }
    })

    setNodes(nextNodes)
    setEdges(nextEdges)
  }, [
    subgraph,
    layoutPositions,
    visibleColsByTable,
    focusTable,
    inspectedTable,
    selectedEdge,
    hoveredEdgeId,
    highlight,
    routing,
    focusOn,
    setNodes,
    setEdges,
  ])

  useEffect(() => {
    const t = setTimeout(() => fitView({ padding: 0.18, duration: 340, maxZoom: 1.05 }), 60)
    return () => clearTimeout(t)
  }, [focusTable, depth, layoutNonce, extraTables.length, fitView])

  const handleNodesChange = useCallback(
    (changes: Parameters<typeof onNodesChange>[0]) => {
      onNodesChange(changes)
      for (const ch of changes) {
        if (ch.type === 'position' && ch.position) prevPosRef.current.set(ch.id, ch.position)
      }
    },
    [onNodesChange],
  )

  const toggleTier = (tier: RelationshipTier) => {
    setEnabledTiers((prev) => {
      const next = new Set(prev)
      if (next.has(tier)) {
        if (next.size > 1) next.delete(tier)
      } else next.add(tier)
      return next
    })
  }

  const pickerNeighbors = useMemo(() => {
    if (!expandPickerFor) return []
    const onCanvas = new Set(subgraph.tables.map((t) => t.name))
    const list: Array<{ table: CatalogTable; edge: RelationshipEdgeData; dir: 'parent' | 'child' }> = []
    const seen = new Set<string>()
    for (const e of catalog.outbound.get(expandPickerFor) || []) {
      if (!enabledTiers.has(e.tier) || onCanvas.has(e.to) || seen.has(e.to)) continue
      const tbl = catalog.tableMap.get(e.to)
      if (tbl) {
        seen.add(e.to)
        list.push({ table: tbl, edge: e, dir: 'parent' })
      }
    }
    for (const e of catalog.inbound.get(expandPickerFor) || []) {
      if (!enabledTiers.has(e.tier) || onCanvas.has(e.from) || seen.has(e.from)) continue
      const tbl = catalog.tableMap.get(e.from)
      if (tbl) {
        seen.add(e.from)
        list.push({ table: tbl, edge: e, dir: 'child' })
      }
    }
    return list
  }, [expandPickerFor, catalog, enabledTiers, subgraph.tables])

  return (
    <div
      data-theme={theme}
      className="variant-liam relative h-full w-full overflow-hidden"
      style={{ background: 'var(--bg-canvas)', color: 'var(--text-primary)' }}
    >
      {/* 100% Full-Bleed Canvas */}
      <div ref={canvasWrapRef} className="h-full w-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={handleNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeMouseEnter={(_, node) => setHoveredNodeId(node.id)}
          onNodeMouseLeave={() => setHoveredNodeId(null)}
          onEdgeMouseEnter={(_, edge) => setHoveredEdgeId(edge.id)}
          onEdgeMouseLeave={() => setHoveredEdgeId(null)}
          onPaneClick={() => {
            setInspectedTable(null)
            setSelectedEdge(null)
            setMoreMenuOpen(false)
            setExpandPickerFor(null)
          }}
          minZoom={0.18}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--canvas-dot)" />
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            style={{ width: 148, height: 96 }}
            nodeColor={(n) =>
              n.id === focusTable ? (theme === 'dark' ? '#1ded83' : '#059669') : '#525b6e'
            }
            maskColor={theme === 'dark' ? 'rgba(12, 13, 16, 0.72)' : 'rgba(245, 247, 250, 0.72)'}
          />
        </ReactFlow>
      </div>

      {/* Minimal Floating Top-Left Brand + Quick Switch + Search (Zero Chrome Bar!) */}
      {!isFullscreen && (
        <div
          className="absolute top-4 left-4 z-20 flex items-center gap-1.5 rounded-xl border p-1.5 backdrop-blur-md"
          style={{
            background: 'var(--bg-glass)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--dock-shadow)',
          }}
        >
          <button
            type="button"
            onClick={() => setExplorerOpen((v) => !v)}
            className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/6"
            style={{ color: explorerOpen ? 'var(--accent)' : 'var(--text-secondary)' }}
            title="Browse Oracle Fusion modules"
          >
            <PanelLeft className="h-4 w-4" />
          </button>

          <a
            href={import.meta.env.BASE_URL}
            className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition-opacity hover:opacity-80"
            title="Return to FusionAtlas home"
          >
            <LiamBrandMark />
            <span className="text-[13px] font-semibold tracking-[-0.02em]">FusionAtlas</span>
          </a>

          <div className="h-4 w-px" style={{ background: 'var(--border-subtle)' }} />

          {/* Quick Flagship Table Switcher */}
          <div className="hidden items-center gap-0.5 md:flex">
            {['XLA_AE_LINES', 'AP_INVOICES_ALL'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => focusOn(t)}
                className="font-mono-code rounded-lg px-2 py-1 text-[11px] font-medium transition-colors"
                style={{
                  background: focusTable === t ? 'var(--bg-surface-hover)' : 'transparent',
                  color: focusTable === t ? 'var(--text-primary)' : 'var(--text-muted)',
                }}
              >
                {t}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex items-center gap-2 rounded-lg border px-2.5 py-1 text-[11.5px] transition-colors hover:border-[var(--border-strong)]"
            style={{
              background: 'var(--bg-surface-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            <Search className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="font-mono-code text-[10px] opacity-70">⌘K</kbd>
          </button>
        </div>
      )}

      {/* Minimal Floating Top-Right Theme Toggle */}
      {!isFullscreen && (
        <div
          className="absolute top-4 right-4 z-20 flex items-center gap-1 rounded-xl border p-1 backdrop-blur-md"
          style={{
            background: 'var(--bg-glass)',
            borderColor: 'var(--border-subtle)',
            boxShadow: 'var(--dock-shadow)',
          }}
        >
          <span
            className="font-mono-code hidden px-2 text-[10.5px] sm:inline"
            style={{ color: 'var(--text-muted)' }}
          >
            {subgraph.tables.length} tables · {subgraph.edges.length} joins
          </span>
          <button
            type="button"
            onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            className="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-black/5 dark:hover:bg-white/6"
            style={{ color: 'var(--text-secondary)' }}
            title="Switch Light / Dark mode"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      )}

      {/* Signature Liam Minimal Bottom Floating Pill (Only 5 Calm Controls!) */}
      <div
        className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border px-2 py-1.5 backdrop-blur-md"
        style={{
          background: 'var(--bg-glass)',
          borderColor: 'var(--border-subtle)',
          boxShadow: 'var(--dock-shadow)',
        }}
      >
        {/* 1. Zoom */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => zoomOut({ duration: 180 })}
            className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/6"
            style={{ color: 'var(--text-secondary)' }}
            title="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomIn({ duration: 180 })}
            className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/6"
            style={{ color: 'var(--text-secondary)' }}
            title="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitView({ padding: 0.18, duration: 280, maxZoom: 1.05 })}
            className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/6"
            style={{ color: 'var(--text-secondary)' }}
            title="Fit view"
          >
            <Scan className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="h-4 w-px" style={{ background: 'var(--border-subtle)' }} />

        {/* 2. Depth */}
        <div className="flex items-center gap-0.5 px-1">
          {([1, 2, 3] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDepth(d)}
              className="font-mono-code h-6 w-6 rounded-full text-[11px] font-semibold transition-colors"
              style={{
                background: depth === d ? 'var(--accent)' : 'transparent',
                color: depth === d ? 'var(--accent-fg)' : 'var(--text-muted)',
              }}
              title={`Depth ${d}`}
            >
              {d}
            </button>
          ))}
        </div>

        <div className="h-4 w-px" style={{ background: 'var(--border-subtle)' }} />

        {/* 3. Keys | All */}
        <button
          type="button"
          onClick={() => setCardDensity((d) => (d === 'keys' ? 'core' : 'keys'))}
          className="rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/6"
          style={{ color: 'var(--text-primary)' }}
          title="Toggle Keys-Only vs Core Columns"
        >
          {cardDensity === 'keys' ? 'Keys Only' : 'Core Cols'}
        </button>

        <div className="h-4 w-px" style={{ background: 'var(--border-subtle)' }} />

        {/* 4. Join Path */}
        <button
          type="button"
          onClick={() => setPathFinderOpen(true)}
          className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors hover:bg-black/5 dark:hover:bg-white/6"
          style={{ color: 'var(--text-primary)' }}
        >
          <GitFork className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
          <span className="hidden sm:inline">Join Path</span>
        </button>

        {/* 5. Overflow ··· Popover (keeps dock ultra-serene!) */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMoreMenuOpen((v) => !v)}
            className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-black/5 dark:hover:bg-white/6"
            style={{ color: 'var(--text-secondary)' }}
            title="Filters, Export & Settings"
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>

          {moreMenuOpen && (
            <div
              className="absolute right-0 bottom-11 w-60 space-y-2 rounded-2xl border p-3"
              style={{
                background: 'var(--bg-surface)',
                borderColor: 'var(--border-strong)',
                boxShadow: 'var(--popover-shadow)',
              }}
            >
              <div>
                <div
                  className="mb-1.5 text-[10px] font-semibold tracking-wider uppercase"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Relationship Sources
                </div>
                <div className="grid grid-cols-2 gap-1">
                  {(['official', 'view', 'bridge', 'inferred'] as const).map((tier) => {
                    const on = enabledTiers.has(tier)
                    return (
                      <button
                        key={tier}
                        type="button"
                        onClick={() => toggleTier(tier)}
                        className="rounded-lg border px-2 py-1 text-left text-[11px] font-medium transition-colors"
                        style={{
                          background: on ? 'var(--accent-soft)' : 'transparent',
                          borderColor: on ? 'var(--accent-border)' : 'var(--border-subtle)',
                          color: on ? 'var(--accent)' : 'var(--text-muted)',
                        }}
                      >
                        {TIER_META[tier].shortLabel}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="border-t pt-2 space-y-0.5" style={{ borderColor: 'var(--border-subtle)' }}>
                <button
                  type="button"
                  onClick={() => setRouting((r) => (r === 'curved' ? 'orthogonal' : 'curved'))}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[11.5px] hover:bg-black/5 dark:hover:bg-white/6"
                >
                  <span className="flex items-center gap-2">
                    {routing === 'curved' ? <Spline className="h-3.5 w-3.5" /> : <CornerDownRight className="h-3.5 w-3.5" />}
                    Connector Style
                  </span>
                  <span className="font-mono-code text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {routing === 'curved' ? 'Curved' : 'Step'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setLayoutNonce((n) => n + 1)
                    setMoreMenuOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] hover:bg-black/5 dark:hover:bg-white/6"
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Re-run Auto Layout
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    setMoreMenuOpen(false)
                    const vp = canvasWrapRef.current?.querySelector('.react-flow__viewport') as HTMLElement | null
                    await exportCanvasPng(vp, nodes, `FusionAtlas_${focusTable}`, theme)
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] hover:bg-black/5 dark:hover:bg-white/6"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export High-Res PNG
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMoreMenuOpen(false)
                    exportCanvasSvg(nodes, edges, focusTable, `FusionAtlas_${focusTable}`, theme)
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] hover:bg-black/5 dark:hover:bg-white/6"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Vector SVG
                </button>

                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(window.location.href)
                    setCopiedShare(true)
                    setTimeout(() => setCopiedShare(false), 1600)
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] hover:bg-black/5 dark:hover:bg-white/6"
                >
                  {copiedShare ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
                  {copiedShare ? 'Link Copied!' : 'Copy Shareable URL'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIsFullscreen((v) => !v)
                    setMoreMenuOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-[11.5px] hover:bg-black/5 dark:hover:bg-white/6"
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Mode'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Floating Left Explorer Drawer (Opens only on click) */}
      {explorerOpen && !isFullscreen && (
        <div
          className="absolute top-16 bottom-4 left-4 z-30 overflow-hidden rounded-2xl border shadow-2xl"
          style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--popover-shadow)' }}
        >
          <Sidebar
            catalog={catalog}
            focusTable={focusTable}
            onSelectTable={(name) => focusOn(name)}
            onCloseMobile={() => setExplorerOpen(false)}
          />
        </div>
      )}

      {/* Floating Right Liam-Style Table Detail Drawer (Opens ONLY when you click a card!) */}
      {inspectedTable && !isFullscreen && (
        <div
          className="absolute top-16 right-4 bottom-4 z-30 overflow-hidden rounded-2xl border shadow-2xl"
          style={{ borderColor: 'var(--border-strong)', boxShadow: 'var(--popover-shadow)' }}
        >
          <Inspector
            catalog={catalog}
            tableName={inspectedTable}
            onFocusTable={(n) => focusOn(n)}
            onAddTableToCanvas={(n) => setExtraTables((prev) => [...new Set([...prev, n])])}
            onSelectEdge={(e) => setSelectedEdge(e)}
            onClose={() => setInspectedTable(null)}
          />
        </div>
      )}

      {/* Clickable SQL Join Popover */}
      {selectedEdge && (
        <JoinPopover
          edge={selectedEdge}
          onClose={() => setSelectedEdge(null)}
          onFocusTable={(t) => focusOn(t)}
        />
      )}

      {/* Selective Neighbor Picker */}
      {expandPickerFor && (
        <div
          className="absolute top-16 right-4 z-30 w-80 overflow-hidden rounded-2xl border"
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            boxShadow: 'var(--popover-shadow)',
          }}
        >
          <div
            className="flex items-center justify-between border-b px-3.5 py-2.5"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            <div className="font-mono-code truncate text-[12px] font-semibold">
              Expand {expandPickerFor}
            </div>
            <button type="button" onClick={() => setExpandPickerFor(null)} style={{ color: 'var(--text-muted)' }}>
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="max-h-72 overflow-y-auto p-2 space-y-0.5">
            {pickerNeighbors.map(({ table, dir }) => (
              <button
                key={table.name}
                type="button"
                onClick={() => setExtraTables((p) => [...new Set([...p, table.name])])}
                className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-black/5 dark:hover:bg-white/6"
              >
                <div className="min-w-0">
                  <div className="font-mono-code truncate text-[11.5px] font-medium">{table.name}</div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {dir === 'parent' ? 'Parent' : 'Child'} · {table.app}
                  </div>
                </div>
                <Plus className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} />
              </button>
            ))}
          </div>
        </div>
      )}

      <CommandSearch
        open={searchOpen}
        catalog={catalog}
        onClose={() => setSearchOpen(false)}
        onSelectTable={(n) => focusOn(n)}
      />

      <PathFinderModal
        open={pathFinderOpen}
        catalog={catalog}
        defaultFrom={focusTable}
        enabledTiers={enabledTiers}
        onClose={() => setPathFinderOpen(false)}
        onPlotPath={(tbls) => {
          if (!tbls.length) return
          setFocusTable(tbls[0])
          setExtraTables(tbls.slice(1))
        }}
      />
    </div>
  )
}

export function LiamApp() {
  const [catalog, setCatalog] = useState<CatalogIndex | null>(null)
  useEffect(() => {
    loadCatalog().then(setCatalog)
  }, [])

  if (!catalog) {
    return (
      <div className="flex h-full items-center justify-center bg-[#0d0e12] text-sm text-[#9ba3b4]">
        Loading FusionAtlas...
      </div>
    )
  }
  return (
    <ReactFlowProvider>
      <LiamWorkspace catalog={catalog} />
    </ReactFlowProvider>
  )
}
