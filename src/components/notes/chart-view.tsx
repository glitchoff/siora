'use client'

/**
 * Hand-drawn SVG charts — no chart library.
 *
 * Grey plus one accent, values on hover, labels on the key points, and a
 * finding-led title. That is a deliberate style choice: a chart that states the
 * finding reads as an argument, and a chart with twenty colours reads as a
 * dashboard.
 */
import type { ChartBlock } from '#/lib/notes/blocks'
import { cn } from '#/lib/utils'

const W = 680
const H = 280
const PAD = { t: 20, r: 20, b: 42, l: 52 }

function niceMax(v: number) {
  if (v <= 0) return 1
  const mag = 10 ** Math.floor(Math.log10(v))
  const n = v / mag
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return step * mag
}

function fmt(n: number) {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(Math.round(n * 100) / 100)
}

export function ChartView({ block, className }: { block: ChartBlock; className?: string }) {
  const data = block.data
  const iw = W - PAD.l - PAD.r
  const ih = H - PAD.t - PAD.b
  const max = niceMax(Math.max(1, ...data.map((d) => d.value)))
  const step = iw / Math.max(1, data.length)
  const accent = 'var(--lagoon-deep, #4f46e5)'

  if (data.length === 0) {
    return <p className="py-8 text-center text-sm text-muted-foreground">No data in this chart.</p>
  }

  if (block.kind === 'donut') {
    const total = data.reduce((a, d) => a + d.value, 0) || 1
    const cx = W / 2
    const cy = H / 2
    const r = 88
    let angle = -Math.PI / 2
    return (
      <figure className={cn('not-prose', className)}>
        <figcaption className="mb-2 text-sm font-semibold text-foreground">{block.title}</figcaption>
        <div className="flex flex-col items-center gap-4 sm:flex-row">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[280px]" role="img" aria-label={block.title}>
            {data.map((d, i) => {
              const sweep = (d.value / total) * Math.PI * 2
              const x1 = cx + r * Math.cos(angle)
              const y1 = cy + r * Math.sin(angle)
              angle += sweep
              const x2 = cx + r * Math.cos(angle)
              const y2 = cy + r * Math.sin(angle)
              const large = sweep > Math.PI ? 1 : 0
              return (
                <path
                  key={i}
                  d={`M${x1} ${y1} A${r} ${r} 0 ${large} 1 ${x2} ${y2}`}
                  stroke={i === 0 ? accent : `hsl(240 5% ${72 - i * 9}%)`}
                  strokeWidth={28}
                  fill="none"
                >
                  <title>{`${d.label}: ${fmt(d.value)} (${Math.round((d.value / total) * 100)}%)`}</title>
                </path>
              )
            })}
          </svg>
          <ul className="space-y-1 text-xs">
            {data.map((d, i) => (
              <li key={i} className="flex items-center gap-2">
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: i === 0 ? accent : `hsl(240 5% ${72 - i * 9}%)` }}
                />
                <span className="text-muted-foreground">{d.label}</span>
                <span className="ml-auto font-medium tabular-nums text-foreground">{fmt(d.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      </figure>
    )
  }

  const pts = data.map((d, i) => ({
    x: PAD.l + step * i + step / 2,
    y: PAD.t + ih - (d.value / max) * ih,
    d,
  }))
  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ')
  const peak = pts.reduce((a, b) => (b.d.value > a.d.value ? b : a), pts[0])

  return (
    <figure className={cn('not-prose', className)}>
      <figcaption className="mb-2 text-sm font-semibold text-foreground">{block.title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={block.title}>
        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const y = PAD.t + ih * f
          return (
            <g key={f}>
              <line x1={PAD.l} y1={y} x2={W - PAD.r} y2={y} stroke="currentColor" className="text-border/60" strokeWidth={1} />
              <text x={PAD.l - 8} y={y + 4} textAnchor="end" className="fill-muted-foreground text-[10px]">
                {fmt(max * (1 - f))}
              </text>
            </g>
          )
        })}

        {block.kind === 'bar' &&
          pts.map((p, i) => {
            const bw = Math.min(52, step * 0.55)
            return (
              <g key={i}>
                <rect
                  x={p.x - bw / 2}
                  y={p.y}
                  width={bw}
                  height={PAD.t + ih - p.y}
                  rx={3}
                  fill={p === peak ? accent : 'hsl(240 5% 70%)'}
                  className="transition-opacity hover:opacity-80"
                >
                  <title>{`${p.d.label}: ${fmt(p.d.value)}`}</title>
                </rect>
              </g>
            )
          })}

        {(block.kind === 'line' || block.kind === 'area') && (
          <>
            {block.kind === 'area' && (
              <path d={`${line} L${pts[pts.length - 1].x} ${PAD.t + ih} L${pts[0].x} ${PAD.t + ih} Z`} fill={accent} opacity={0.12} />
            )}
            <path d={line} stroke={accent} strokeWidth={2} fill="none" />
            {pts.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={4} fill={accent} className="hover:r-6">
                <title>{`${p.d.label}: ${fmt(p.d.value)}`}</title>
              </circle>
            ))}
          </>
        )}

        {/* Label only the key point — labelling every point is noise. */}
        <text x={peak.x} y={peak.y - 10} textAnchor="middle" className="fill-foreground text-[11px] font-semibold">
          {fmt(peak.d.value)}
        </text>

        {pts.map((p, i) => (
          <text key={i} x={p.x} y={H - 16} textAnchor="middle" className="fill-muted-foreground text-[10px]">
            {p.d.label.length > 10 ? `${p.d.label.slice(0, 9)}…` : p.d.label}
          </text>
        ))}
      </svg>
      {block.note && <p className="mt-1 text-[11px] text-muted-foreground">{block.note}</p>}
    </figure>
  )
}
