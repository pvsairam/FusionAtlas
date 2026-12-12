import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { KeyRound, Link2, Plus, Table2, Layers } from 'lucide-react'
import type { CatalogTable, VisibleColumnRow } from '../../types/schema'

export interface LiamNodeData extends Record<string, unknown> {
  table: CatalogTable
  visibleCols: VisibleColumnRow[]
  isFocus: boolean
  isSelected: boolean
  isHighlighted: boolean
  isDimmed: boolean
  highlightedCols: Set<string>
  hiddenNeighbors: number
  onFocus: (tableName: string) => void
  onInspect: (tableName: string) => void
  onExpandNeighbors: (tableName: string) => void
}

/**
 * Liam ERD-inspired Table Card — Spacious Edition:
 * 324px wide, generous 34px rows, crisp horizontal gap between field name & type,
 * zero noisy footers, clean 10px radius.
 */
export const LiamTableNode = memo(({ data }: NodeProps) => {
  const d = data as unknown as LiamNodeData
  const {
    table,
    visibleCols,
    isFocus,
    isSelected,
    isHighlighted,
    isDimmed,
    highlightedCols,
    hiddenNeighbors,
  } = d

  const pkRows = visibleCols.filter((c) => c.pk)
  const otherRows = visibleCols.filter((c) => !c.pk)

  const renderRow = (col: VisibleColumnRow) => {
    const lit = highlightedCols.has(col.n)
    return (
      <div
        key={col.n}
        className="relative flex h-[34px] items-center justify-between gap-5 px-4 text-[12px] transition-colors"
        style={{
          background: lit ? 'var(--accent-soft)' : 'transparent',
        }}
      >
        <Handle
          type="target"
          position={Position.Left}
          id={`l:${col.n}`}
          style={{
            left: -4,
            background: lit ? 'var(--edge-highlight)' : 'var(--border-strong)',
            borderColor: 'var(--bg-surface)',
            opacity: lit ? 1 : 0,
          }}
        />
        <Handle
          type="source"
          position={Position.Right}
          id={`r:${col.n}`}
          style={{
            right: -4,
            background: lit ? 'var(--edge-highlight)' : 'var(--border-strong)',
            borderColor: 'var(--bg-surface)',
            opacity: lit ? 1 : 0,
          }}
        />
        <Handle
          type="source"
          position={Position.Left}
          id={`ls:${col.n}`}
          style={{ left: -4, opacity: 0, pointerEvents: 'none' }}
        />
        <Handle
          type="target"
          position={Position.Right}
          id={`rt:${col.n}`}
          style={{ right: -4, opacity: 0, pointerEvents: 'none' }}
        />

        <div className="flex min-w-0 items-center gap-2.5">
          {col.pk ? (
            <KeyRound className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--pk-color)' }} />
          ) : col.fk ? (
            <Link2 className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--fk-color)' }} />
          ) : (
            <span
              className="mx-[4px] h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ background: col.nn ? 'var(--text-muted)' : 'var(--border-strong)' }}
            />
          )}
          <span
            className={`font-mono-code truncate ${col.pk ? 'font-semibold' : 'font-normal'}`}
            style={{ color: lit ? 'var(--accent)' : 'var(--text-primary)' }}
            title={col.n}
          >
            {col.n}
          </span>
        </div>

        <span
          className="font-mono-code shrink-0 text-[10.5px]"
          style={{ color: 'var(--text-muted)' }}
        >
          {col.t}
        </span>
      </div>
    )
  }

  return (
    <div
      className="group/liam relative w-[324px] select-none overflow-visible rounded-[12px] transition-all duration-150"
      style={{
        background: 'var(--bg-surface)',
        border: isFocus
          ? '1.5px solid var(--focus-ring)'
          : isSelected || isHighlighted
            ? '1px solid var(--border-focus)'
            : '1px solid var(--border-subtle)',
        boxShadow: isFocus ? 'var(--card-shadow-focus)' : 'var(--card-shadow)',
        opacity: isDimmed ? 0.28 : 1,
      }}
      onClick={() => d.onInspect(table.name)}
      onDoubleClick={(e) => {
        e.stopPropagation()
        d.onFocus(table.name)
      }}
    >
      <Handle type="target" position={Position.Left} id="l:__table" style={{ top: 22, opacity: 0 }} />
      <Handle type="source" position={Position.Right} id="r:__table" style={{ top: 22, opacity: 0 }} />

      {/* Spacious Header */}
      <div
        className="flex items-center justify-between gap-3 rounded-t-[11px] border-b px-4 py-3"
        style={{
          borderColor: 'var(--border-subtle)',
          background: isFocus ? 'var(--focus-header-bg)' : 'var(--bg-surface-subtle)',
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {table.type === 'VIEW' ? (
            <Layers
              className="h-4 w-4 shrink-0"
              style={{ color: isFocus ? 'var(--accent)' : 'var(--text-muted)' }}
            />
          ) : (
            <Table2
              className="h-4 w-4 shrink-0"
              style={{ color: isFocus ? 'var(--accent)' : 'var(--text-muted)' }}
            />
          )}
          <span
            className="font-mono-code truncate text-[12.5px] font-semibold tracking-[-0.015em]"
            style={{ color: 'var(--text-primary)' }}
            title={table.name}
          >
            {table.name}
          </span>
        </div>

        <span
          className="font-mono-code shrink-0 text-[10.5px]"
          style={{ color: isFocus ? 'var(--focus-badge-text)' : 'var(--text-muted)' }}
        >
          {table.app}
        </span>
      </div>

      {/* Breathable Column List */}
      <div className="max-h-[380px] overflow-y-auto py-2">
        {pkRows.map(renderRow)}
        {pkRows.length > 0 && otherRows.length > 0 && (
          <div className="mx-4 my-1.5 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
        )}
        {otherRows.map(renderRow)}
        {visibleCols.length === 0 && (
          <div className="px-4 py-2.5 text-[11.5px]" style={{ color: 'var(--text-muted)' }}>
            {table.colCount} columns · click to inspect
          </div>
        )}
      </div>

      {/* Delicate floating +N expander badge appears ONLY on hover when hidden neighbors exist */}
      {hiddenNeighbors > 0 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            d.onExpandNeighbors(table.name)
          }}
          className="font-mono-code absolute -right-2.5 -bottom-2.5 flex items-center gap-0.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold opacity-0 shadow-md transition-all group-hover/liam:opacity-100 hover:scale-105"
          style={{
            background: 'var(--bg-surface)',
            borderColor: 'var(--border-strong)',
            color: 'var(--accent)',
          }}
          title={`Expand ${hiddenNeighbors} more related tables`}
        >
          <Plus className="h-3 w-3" />
          <span>{hiddenNeighbors}</span>
        </button>
      )}
    </div>
  )
})

LiamTableNode.displayName = 'LiamTableNode'
