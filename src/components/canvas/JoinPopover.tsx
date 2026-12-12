import { useEffect, useState } from 'react'
import { Check, Copy, X, ArrowRight, ShieldCheck, AlertTriangle } from 'lucide-react'
import type { RelationshipEdgeData } from '../../types/schema'
import type { BundledRelationship } from '../../engine/graph'
import { generateJoinSql, TIER_META } from '../../engine/pillars'

interface JoinPopoverProps {
  edge: RelationshipEdgeData | BundledRelationship
  onClose: () => void
  onFocusTable: (tableName: string) => void
}

export function JoinPopover({ edge, onClose, onFocusTable }: JoinPopoverProps) {
  const joins = 'allJoins' in edge && edge.allJoins?.length ? edge.allJoins : [edge]
  const [activeIdx, setActiveIdx] = useState(0)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    setActiveIdx(0)
  }, [edge.id])

  const activeJoin = joins[activeIdx] || joins[0]
  const tier = TIER_META[activeJoin.tier]
  const sql = generateJoinSql(activeJoin)

  const handleCopy = async () => {
    await navigator.clipboard.writeText(sql)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div
      className="absolute bottom-16 left-1/2 z-30 w-[min(560px,calc(100%-32px))] -translate-x-1/2 overflow-hidden rounded-xl border backdrop-blur-md"
      style={{
        background: 'var(--bg-glass)',
        borderColor: 'var(--border-strong)',
        boxShadow: 'var(--popover-shadow)',
      }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between gap-3 border-b px-4 py-2.5"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10.5px] font-semibold"
            style={{ background: tier.badgeBg, color: tier.badgeText }}
          >
            {activeJoin.tier === 'inferred' ? (
              <AlertTriangle className="h-3 w-3" />
            ) : (
              <ShieldCheck className="h-3 w-3" />
            )}
            {tier.label}
          </span>
          <span
            className="font-mono-code rounded px-1.5 py-0.5 text-[10px]"
            style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-secondary)' }}
          >
            {activeJoin.cardinality}
          </span>
          {activeJoin.fromCols.length > 1 && (
            <span
              className="rounded px-1.5 py-0.5 text-[10px] font-medium"
              style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              Composite ({activeJoin.fromCols.length})
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 transition-colors hover:bg-black/8 dark:hover:bg-white/10"
          style={{ color: 'var(--text-muted)' }}
          aria-label="Close SQL join inspector"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Multi-FK Selector Bar (when a table pair shares multiple FKs, e.g. AP_INVOICE_DISTRIBUTIONS_ALL -> AP_INVOICES_ALL) */}
      {joins.length > 1 && (
        <div
          className="flex items-center gap-1.5 overflow-x-auto border-b px-4 py-2"
          style={{
            background: 'var(--bg-surface-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <span className="shrink-0 text-[10px] font-semibold uppercase" style={{ color: 'var(--text-muted)' }}>
            {joins.length} joins:
          </span>
          {joins.map((j, idx) => (
            <button
              key={j.id}
              type="button"
              onClick={() => setActiveIdx(idx)}
              className="font-mono-code shrink-0 rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition-colors"
              style={{
                background: idx === activeIdx ? 'var(--accent-soft)' : 'var(--bg-surface)',
                borderColor: idx === activeIdx ? 'var(--accent-border)' : 'var(--border-subtle)',
                color: idx === activeIdx ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              {j.fromCols.join(' + ')}
            </button>
          ))}
        </div>
      )}

      {/* Body */}
      <div className="space-y-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-[12px]">
          <button
            type="button"
            onClick={() => onFocusTable(activeJoin.from)}
            className="font-mono-code rounded px-2 py-0.5 font-semibold transition-colors hover:underline"
            style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-primary)' }}
          >
            {activeJoin.from}
          </button>
          <ArrowRight className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          <button
            type="button"
            onClick={() => onFocusTable(activeJoin.to)}
            className="font-mono-code rounded px-2 py-0.5 font-semibold transition-colors hover:underline"
            style={{ background: 'var(--bg-surface-subtle)', color: 'var(--text-primary)' }}
          >
            {activeJoin.to}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {activeJoin.fromCols.map((c, idx) => (
            <span
              key={`${c}-${idx}`}
              className="font-mono-code inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10.5px]"
              style={{
                borderColor: 'var(--border-subtle)',
                background: 'var(--bg-surface)',
                color: 'var(--text-secondary)',
              }}
            >
              <span style={{ color: 'var(--fk-color)' }}>{c}</span>
              <span style={{ color: 'var(--text-faint)' }}>=</span>
              <span style={{ color: 'var(--pk-color)' }}>{activeJoin.toCols[idx]}</span>
            </span>
          ))}
        </div>

        {activeJoin.description && (
          <p className="text-[11.5px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {activeJoin.description}
          </p>
        )}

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
            <span className="font-medium">Oracle SQL Join</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors"
              style={{
                background: copied ? 'rgba(16, 185, 129, 0.14)' : 'var(--accent-soft)',
                color: copied ? '#10b981' : 'var(--accent)',
              }}
            >
              {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              <span>{copied ? 'Copied' : 'Copy SQL'}</span>
            </button>
          </div>
          <pre
            className="font-mono-code overflow-x-auto p-3 text-[11.5px] leading-relaxed"
            style={{ color: 'var(--text-primary)' }}
          >
            {sql}
          </pre>
        </div>

        <div
          className="truncate text-[10.5px]"
          style={{ color: 'var(--text-muted)' }}
          title={activeJoin.evidence}
        >
          Source: {activeJoin.evidence}
        </div>
      </div>
    </div>
  )
}
