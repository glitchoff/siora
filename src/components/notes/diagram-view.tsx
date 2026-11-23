'use client'

/**
 * Diagrams, drawn as SVG. Seven kinds, one renderer each.
 *
 * The rule from the research that matters: **nothing inside a drawn diagram is
 * interactive**. Text typed into a diagram is not kept, so anything the user
 * needs to tick or edit belongs in a table or a task list. These are pictures.
 */
import type { DiagramBlock } from '#/lib/notes/blocks'
import { cn } from '#/lib/utils'

const ACCENT = 'var(--lagoon-deep, #4f46e5)'

function NodeBox({
  x,
  y,
  w,
  h,
  label,
  detail,
  accent,
}: {
  x: number
  y: number
  w: number
  h: number
  label: string
  detail?: string
  accent?: boolean
}) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={8}
        fill={accent ? ACCENT : 'transparent'}
        stroke={accent ? ACCENT : 'currentColor'}
        strokeWidth={1.5}
        className={accent ? undefined : 'text-border'}
      />
      <text
        x={x + w / 2}
        y={y + (detail ? h / 2 - 4 : h / 2 + 4)}
        textAnchor="middle"
        className={cn('text-[12px] font-medium', accent ? 'fill-white' : 'fill-foreground')}
      >
        {label.length > 26 ? `${label.slice(0, 25)}…` : label}
      </text>
      {detail && (
        <text x={x + w / 2} y={y + h / 2 + 12} textAnchor="middle" className={cn('text-[10px]', accent ? 'fill-white/75' : 'fill-muted-foreground')}>
          {detail.length > 30 ? `${detail.slice(0, 29)}…` : detail}
        </text>
      )}
    </g>
  )
}

function Arrow({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return (
    <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" className="text-border" strokeWidth={1.5} markerEnd="url(#notes-arrow)" />
  )
}

export function DiagramView({ block, className }: { block: DiagramBlock; className?: string }) {
  const nodes = block.nodes
  if (nodes.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">Empty diagram.</p>
  }

  const W = 680
  let H = 300
  let body: React.ReactNode = null

  if (block.kind === 'funnel') {
    const rowH = 54
    H = nodes.length * (rowH + 12) + 20
    body = nodes.map((n, i) => {
      const inset = (i * W) / (nodes.length * 3.2)
      const w = W - inset * 2
      const x = inset
      const y = 10 + i * (rowH + 12)
      return (
        <g key={n.id}>
          <rect x={x} y={y} width={w} height={rowH} rx={6} fill={i === 0 ? ACCENT : 'hsl(240 5% 72%)'} opacity={1 - i * 0.12} />
          <text x={W / 2} y={y + rowH / 2 + 4} textAnchor="middle" className="fill-white text-[12px] font-medium">
            {n.label}
          </text>
          {n.detail && (
            <text x={W / 2} y={y + rowH / 2 + 18} textAnchor="middle" className="fill-white/80 text-[10px]">
              {n.detail}
            </text>
          )}
        </g>
      )
    })
  } else if (block.kind === 'timeline' || block.kind === 'roadmap') {
    const rowH = 62
    H = nodes.length * (rowH + 8) + 24
    const axisX = block.kind === 'roadmap' ? 120 : 70
    body = (
      <>
        <line x1={axisX} y1={16} x2={axisX} y2={H - 12} stroke="currentColor" className="text-border" strokeWidth={2} />
        {nodes.map((n, i) => {
          const y = 30 + i * (rowH + 8)
          return (
            <g key={n.id}>
              <circle cx={axisX} cy={y} r={6} fill={ACCENT} />
              <text x={axisX - 16} y={y + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
                {n.detail ?? `${i + 1}`}
              </text>
              <text x={axisX + 18} y={y + 4} className="fill-foreground text-[12px] font-medium">
                {n.label}
              </text>
            </g>
          )
        })}
      </>
    )
  } else if (block.kind === 'quadrant') {
    const half = W / 2
    H = 360
    body = (
      <>
        <rect x={0} y={0} width={W} height={H - 20} fill="transparent" stroke="currentColor" className="text-border" strokeWidth={1} />
        <line x1={half} y1={0} x2={half} y2={H - 20} stroke="currentColor" className="text-border" strokeWidth={1} />
        <line x1={0} y1={(H - 20) / 2} x2={W} y2={(H - 20) / 2} stroke="currentColor" className="text-border" strokeWidth={1} />
        {nodes.map((n, i) => {
          const qx = n.x ?? i % 2
          const qy = n.y ?? Math.floor(i / 2) % 2
          const cx = qx === 0 ? half / 2 : half + half / 2
          const cy = qy === 0 ? (H - 20) / 4 : ((H - 20) * 3) / 4
          return (
            <g key={n.id}>
              <circle cx={cx} cy={cy} r={5} fill={i === 0 ? ACCENT : 'hsl(240 5% 60%)'} />
              <text x={cx} y={cy - 12} textAnchor="middle" className="fill-foreground text-[11px] font-medium">
                {n.label.length > 24 ? `${n.label.slice(0, 23)}…` : n.label}
              </text>
              {n.detail && (
                <text x={cx} y={cy + 18} textAnchor="middle" className="fill-muted-foreground text-[9px]">
                  {n.detail.length > 26 ? `${n.detail.slice(0, 25)}…` : n.detail}
                </text>
              )}
            </g>
          )
        })}
      </>
    )
  } else if (block.kind === 'tree') {
    const levelH = 80
    const depth = Math.max(1, ...nodes.map((n) => n.y ?? 0)) + 1
    H = depth * levelH + 20
    body = (
      <>
        {nodes.map((n) => {
          const y = (n.y ?? 0) * levelH + 16
          const x = n.x != null ? 60 + n.x * 150 : W / 2 - 80
          return (
            <g key={n.id}>
              <NodeBox x={x} y={y} w={160} h={48} label={n.label} detail={n.detail} accent={(n.y ?? 0) === 0} />
            </g>
          )
        })}
      </>
    )
  } else {
    // flow + architecture: a left-to-right chain, wrapping into rows.
    const perRow = block.kind === 'architecture' ? 3 : Math.min(4, nodes.length)
    const boxW = (W - (perRow + 1) * 16) / perRow
    const boxH = 64
    const rows = Math.ceil(nodes.length / perRow)
    H = rows * (boxH + 40) + 10
    body = (
      <>
        {nodes.map((n, i) => {
          const col = i % perRow
          const row = Math.floor(i / perRow)
          const x = 16 + col * (boxW + 16)
          const y = 16 + row * (boxH + 40)
          return (
            <g key={n.id}>
              <NodeBox x={x} y={y} w={boxW} h={boxH} label={n.label} detail={n.detail} accent={i === 0} />
              {col < perRow - 1 && i < nodes.length - 1 && (
                <Arrow x1={x + boxW} y1={y + boxH / 2} x2={x + boxW + 14} y2={y + boxH / 2} />
              )}
            </g>
          )
        })}
      </>
    )
  }

  return (
    <figure className={cn('not-prose', className)}>
      {block.title && <figcaption className="mb-2 text-sm font-semibold text-foreground">{block.title}</figcaption>}
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={block.title ?? `${block.kind} diagram`}>
        <defs>
          <marker id="notes-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0 0 L10 5 L0 10 z" fill="currentColor" className="text-border" />
          </marker>
        </defs>
        {body}
      </svg>
    </figure>
  )
}
