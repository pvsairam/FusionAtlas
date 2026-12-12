import { memo } from 'react'
import {
  BaseEdge,
  EdgeLabelRenderer,
  getBezierPath,
  getSmoothStepPath,
  Position,
  type EdgeProps,
} from '@xyflow/react'
import type { BundledRelationship } from '../../engine/graph'

export interface LiamEdgeData extends Record<string, unknown> {
  rel: BundledRelationship
  isHighlighted: boolean
  isEdgeHovered: boolean
  isSelected: boolean
  isDimmed: boolean
  routing: 'curved' | 'orthogonal'
  parallelIndex: number
  parallelCount: number
  onSelectEdge: (rel: BundledRelationship) => void
}

function CrowsFoot({
  x,
  y,
  position,
  isMany,
  color,
  opacity,
}: {
  x: number
  y: number
  position: Position
  isMany: boolean
  color: string
  opacity: number
}) {
  const dir = position === Position.Right ? 1 : -1
  if (isMany) {
    const tipX = x + dir * 10
    return (
      <g className="pointer-events-none" opacity={opacity} stroke={color} strokeWidth={1.45} fill="none">
        <line x1={tipX} y1={y} x2={x} y2={y - 5} />
        <line x1={tipX} y1={y} x2={x} y2={y + 5} />
        <line x1={tipX} y1={y} x2={x} y2={y} />
      </g>
    )
  }
  const barX = x + dir * 7
  return (
    <g className="pointer-events-none" opacity={opacity} stroke={color} strokeWidth={1.55} fill="none">
      <line x1={barX} y1={y - 5} x2={barX} y2={y + 5} />
    </g>
  )
}

/**
 * Liam ERD-inspired Edge — Zero Pill Explosion:
 * - Node hover smoothly glows the curves & flowing particle WITHOUT popping up 20 overlapping labels.
 * - Label pill appears ONLY when hovering or clicking THIS specific edge.
 */
export const LiamEdge = memo(
  ({
    id,
    source,
    target,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    data,
  }: EdgeProps) => {
    const d = data as unknown as LiamEdgeData
    const rel = d?.rel
    if (!rel) return null

    const isSelfLoop = source === target
    const parallelOffset =
      d.parallelCount > 1 ? (d.parallelIndex - (d.parallelCount - 1) / 2) * 28 : 0

    let edgePath = ''
    let labelX = 0
    let labelY = 0

    if (isSelfLoop) {
      const loopW = 58 + d.parallelIndex * 20
      edgePath = `M ${sourceX} ${sourceY} C ${sourceX + loopW} ${sourceY - 22}, ${targetX + loopW} ${targetY + 22}, ${targetX} ${targetY}`
      labelX = Math.max(sourceX, targetX) + loopW * 0.78
      labelY = (sourceY + targetY) / 2
    } else if (d.routing === 'orthogonal') {
      const [p, lx, ly] = getSmoothStepPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
        borderRadius: 14,
        offset: 36 + Math.abs(parallelOffset),
      })
      edgePath = p
      labelX = lx
      labelY = ly + parallelOffset * 0.35
    } else {
      const curvature = 0.26 + Math.abs(parallelOffset) * 0.004
      const [p, lx, ly] = getBezierPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
        curvature,
      })
      edgePath = p
      labelX = lx
      labelY = ly + parallelOffset * 0.5
    }

    const active = d.isSelected || d.isHighlighted
    const showPill = d.isSelected || d.isEdgeHovered
    const strokeColor = active
      ? 'var(--edge-highlight)'
      : rel.tier === 'bridge'
        ? 'var(--edge-bridge)'
        : 'var(--edge-idle)'
    const strokeWidth = d.isSelected || d.isEdgeHovered ? 2.3 : d.isHighlighted ? 1.85 : 1.35
    const opacity = d.isDimmed ? 0.14 : active ? 1 : 0.72
    const dash =
      rel.tier === 'bridge' ? '5 4' : rel.tier === 'inferred' ? '2 4' : undefined

    const extraCount = (rel.allJoins?.length || 1) - 1
    const baseLabel =
      rel.fromCols.length === 1
        ? rel.fromCols[0]
        : `${rel.fromCols[0]} +${rel.fromCols.length - 1}`
    const pillText = extraCount > 0 ? `${baseLabel} · +${extraCount} joins` : baseLabel

    return (
      <>
        <path
          d={edgePath}
          fill="none"
          stroke="transparent"
          strokeWidth={18}
          className="cursor-pointer"
          onClick={(e) => {
            e.stopPropagation()
            d.onSelectEdge(rel)
          }}
        />

        <BaseEdge
          id={id}
          path={edgePath}
          style={{
            stroke: strokeColor,
            strokeWidth,
            strokeDasharray: active && !dash ? undefined : dash,
            opacity,
            transition: 'stroke 140ms ease, opacity 140ms ease',
            cursor: 'pointer',
          }}
        />

        {active && (
          <circle r="3" fill="var(--edge-highlight)" className="pointer-events-none">
            <animateMotion dur="1.8s" repeatCount="indefinite" path={edgePath} />
          </circle>
        )}

        {!isSelfLoop && (
          <>
            <CrowsFoot
              x={sourceX}
              y={sourceY}
              position={sourcePosition}
              isMany={rel.cardinality !== '1:1'}
              color={strokeColor}
              opacity={opacity}
            />
            <CrowsFoot
              x={targetX}
              y={targetY}
              position={targetPosition}
              isMany={false}
              color={strokeColor}
              opacity={opacity}
            />
          </>
        )}

        {/* Pill ONLY shows when hovering or clicking THIS specific edge */}
        {showPill && (
          <EdgeLabelRenderer>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                d.onSelectEdge(rel)
              }}
              style={{
                position: 'absolute',
                transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
                pointerEvents: 'all',
                background: 'var(--accent)',
                color: 'var(--accent-fg)',
              }}
              className="nodrag nopan font-mono-code cursor-pointer rounded-full px-2.5 py-[3px] text-[10.5px] font-semibold shadow-md"
            >
              {pillText}
            </button>
          </EdgeLabelRenderer>
        )}
      </>
    )
  },
)

LiamEdge.displayName = 'LiamEdge'
