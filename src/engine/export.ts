import { toPng } from 'html-to-image'
import type { Edge, Node } from '@xyflow/react'
import { getNodesBounds, getViewportForBounds } from '@xyflow/react'
import type { CatalogTable, RelationshipEdgeData } from '../types/schema'
import { NODE_WIDTH } from './layout'

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export async function exportCanvasPng(
  viewportEl: HTMLElement | null,
  nodes: Node[],
  filename: string,
  theme: 'dark' | 'light',
) {
  if (!viewportEl || !nodes.length) return
  const bounds = getNodesBounds(nodes)
  const pad = 64
  const width = Math.max(960, Math.ceil(bounds.width + pad * 2))
  const height = Math.max(640, Math.ceil(bounds.height + pad * 2))
  const vp = getViewportForBounds(bounds, width, height, 0.25, 2, 0.08)

  const dataUrl = await toPng(viewportEl, {
    backgroundColor: theme === 'dark' ? '#0d0e12' : '#f5f7fa',
    width,
    height,
    pixelRatio: 2,
    style: {
      width: `${width}px`,
      height: `${height}px`,
      transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`,
    },
  })
  triggerDownload(dataUrl, `${filename}.png`)
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Generates a razor-sharp, self-contained Vector SVG directly from current node & edge geometry.
 */
export function exportCanvasSvg(
  nodes: Node[],
  edges: Edge[],
  focusTable: string,
  filename: string,
  theme: 'dark' | 'light',
) {
  if (!nodes.length) return

  const isDark = theme === 'dark'
  const bg = isDark ? '#0d0e12' : '#f5f7fa'
  const cardBg = isDark ? '#13151a' : '#ffffff'
  const headerBg = isDark ? '#181b22' : '#f4f6f8'
  const focusHeaderBg = isDark ? '#12241c' : '#ecfdf5'
  const border = isDark ? '#222630' : '#e4e8ee'
  const textPrimary = isDark ? '#f3f5f8' : '#111827'
  const textMuted = isDark ? '#697284' : '#6b7280'
  const focusStroke = isDark ? '#1ded83' : '#059669'
  const pkColor = isDark ? '#f5c542' : '#d97706'
  const fkColor = isDark ? '#6ea8fe' : '#2563eb'

  const pad = 60
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity

  const nodeGeo = new Map<
    string,
    { x: number; y: number; w: number; h: number; cols: Array<{ n: string; t: string; pk: boolean; fk: boolean }> }
  >()

  for (const n of nodes) {
    const data = n.data as {
      table: CatalogTable
      visibleCols: Array<{ n: string; t: string; pk: boolean; fk: boolean }>
    }
    const cols = data?.visibleCols || []
    const w = NODE_WIDTH
    const h = 44 + Math.max(1, cols.length) * 24 + 14
    nodeGeo.set(n.id, { x: n.position.x, y: n.position.y, w, h, cols })
    minX = Math.min(minX, n.position.x)
    minY = Math.min(minY, n.position.y)
    maxX = Math.max(maxX, n.position.x + w)
    maxY = Math.max(maxY, n.position.y + h)
  }

  const width = Math.ceil(maxX - minX + pad * 2)
  const height = Math.ceil(maxY - minY + pad * 2)
  const ox = -minX + pad
  const oy = -minY + pad

  const tierStroke: Record<string, string> = {
    official: isDark ? '#737b8c' : '#646975',
    view: isDark ? '#60a5fa' : '#2563eb',
    bridge: isDark ? '#d49b38' : '#b45309',
    inferred: isDark ? '#4d5463' : '#9ca3af',
  }

  const edgeSvgs: string[] = []
  for (const e of edges) {
    const s = nodeGeo.get(e.source)
    const t = nodeGeo.get(e.target)
    if (!s || !t) continue
    const rel = (e.data as { rel?: RelationshipEdgeData })?.rel
    const stroke = tierStroke[rel?.tier || 'official']
    const dash = rel?.tier === 'bridge' ? '5 4' : rel?.tier === 'inferred' ? '2.5 3.5' : ''

    const sCenterX = s.x + s.w / 2
    const tCenterX = t.x + t.w / 2
    const leftToRight = sCenterX <= tCenterX
    const sx = (leftToRight ? s.x + s.w : s.x) + ox
    const tx = (leftToRight ? t.x : t.x + t.w) + ox

    const srcColIdx = Math.max(0, s.cols.findIndex((c) => c.n === rel?.fromCols[0]))
    const tgtColIdx = Math.max(0, t.cols.findIndex((c) => c.n === rel?.toCols[0]))
    const sy = s.y + 54 + srcColIdx * 24 + oy
    const ty = t.y + 54 + tgtColIdx * 24 + oy
    const dx = Math.max(50, Math.abs(tx - sx) * 0.45)
    const cx1 = leftToRight ? sx + dx : sx - dx
    const cx2 = leftToRight ? tx - dx : tx + dx

    edgeSvgs.push(
      `<path d="M ${sx} ${sy} C ${cx1} ${sy}, ${cx2} ${ty}, ${tx} ${ty}" fill="none" stroke="${stroke}" stroke-width="1.4" ${dash ? `stroke-dasharray="${dash}"` : ''} opacity="0.8"/>`,
    )
    const sDir = leftToRight ? 1 : -1
    const tDir = leftToRight ? -1 : 1
    edgeSvgs.push(
      `<g stroke="${stroke}" stroke-width="1.4" opacity="0.8"><line x1="${sx + sDir * 9}" y1="${sy}" x2="${sx}" y2="${sy - 4.5}"/><line x1="${sx + sDir * 9}" y1="${sy}" x2="${sx}" y2="${sy + 4.5}"/><line x1="${tx + tDir * 7}" y1="${ty - 4.5}" x2="${tx + tDir * 7}" y2="${ty + 4.5}"/></g>`,
    )
  }

  const nodeSvgs: string[] = []
  for (const n of nodes) {
    const g = nodeGeo.get(n.id)!
    const data = n.data as { table: CatalogTable }
    const tbl = data.table
    const x = g.x + ox
    const y = g.y + oy
    const isFocus = n.id === focusTable

    nodeSvgs.push(`<g transform="translate(${x}, ${y})">`)
    nodeSvgs.push(
      `<rect width="${g.w}" height="${g.h}" rx="8" fill="${cardBg}" stroke="${isFocus ? focusStroke : border}" stroke-width="${isFocus ? 1.6 : 1}"/>`,
    )
    nodeSvgs.push(
      `<path d="M 8 0 H ${g.w - 8} Q ${g.w} 0 ${g.w} 8 V 36 H 0 V 8 Q 0 0 8 0 Z" fill="${isFocus ? focusHeaderBg : headerBg}"/>`,
    )
    nodeSvgs.push(`<line x1="0" y1="36" x2="${g.w}" y2="36" stroke="${border}" stroke-width="1"/>`)
    nodeSvgs.push(
      `<text x="12" y="22" font-family="JetBrains Mono, monospace" font-size="11.5" font-weight="600" fill="${textPrimary}">${escapeXml(tbl.name)}</text>`,
    )
    nodeSvgs.push(
      `<text x="${g.w - 12}" y="22" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="9.5" fill="${isFocus ? focusStroke : textMuted}">${escapeXml(tbl.app)}</text>`,
    )

    g.cols.forEach((c, idx) => {
      const cy = 54 + idx * 24
      const badge = c.pk ? 'PK' : c.fk ? 'FK' : '•'
      const badgeFill = c.pk ? pkColor : c.fk ? fkColor : textMuted
      nodeSvgs.push(
        `<text x="12" y="${cy}" font-family="JetBrains Mono, monospace" font-size="9" font-weight="600" fill="${badgeFill}">${badge}</text>`,
      )
      nodeSvgs.push(
        `<text x="34" y="${cy}" font-family="JetBrains Mono, monospace" font-size="10.5" font-weight="${c.pk ? '600' : '400'}" fill="${textPrimary}">${escapeXml(c.n.slice(0, 24))}</text>`,
      )
      nodeSvgs.push(
        `<text x="${g.w - 12}" y="${cy}" text-anchor="end" font-family="JetBrains Mono, monospace" font-size="9.5" fill="${textMuted}">${escapeXml(c.t.slice(0, 14))}</text>`,
      )
    })

    nodeSvgs.push(`</g>`)
  }

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="${bg}"/>
  <g id="edges">${edgeSvgs.join('\n')}</g>
  <g id="nodes">${nodeSvgs.join('\n')}</g>
  <text x="${width - 18}" y="${height - 14}" text-anchor="end" font-family="Inter, sans-serif" font-size="10" fill="${textMuted}">FusionAtlas · Oracle Fusion Cloud 26D</text>
</svg>`

  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  triggerDownload(url, `${filename}.svg`)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
