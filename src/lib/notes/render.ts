/**
 * Server-side HTML rendering of a note.
 *
 * Used by the export route and by the Word path (a `.doc`-flavoured HTML file
 * opens in Word). Deliberately dependency-free and DOM-free so it runs in the
 * Worker.
 *
 * It renders from the same block tree the editor uses, so an exported document
 * and the on-screen one cannot drift.
 */
import type { Block, NoteDoc, TableCell } from '#/lib/notes/blocks'

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Markdown-lite inline: **bold**, *italic*, `code`, [text](url). */
function inline(src: string): string {
  let s = esc(src)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  s = s.replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
  return s
}

const TONE_COLOR: Record<string, string> = {
  neutral: '#8a8a8a',
  accent: '#4f46e5',
  success: '#15803d',
  warning: '#b45309',
  danger: '#b91c1c',
}

function cell(c: TableCell): string {
  if (c.chip) {
    const color = TONE_COLOR[c.chip.tone ?? 'neutral']
    return `<span style="display:inline-block;padding:2px 8px;border-radius:999px;background:${color}22;color:${color};font-size:12px">${esc(
      c.chip.label,
    )}</span>`
  }
  return inline(c.text)
}

/** A dependency-free SVG chart, so an exported doc keeps its visuals. */
export function chartSvg(b: Extract<Block, { type: 'chart' }>): string {
  const w = 640
  const h = 260
  const pad = { t: 16, r: 16, b: 36, l: 48 }
  const max = Math.max(1, ...b.data.map((d) => d.value))
  const iw = w - pad.l - pad.r
  const ih = h - pad.t - pad.b
  const accent = '#4f46e5'
  const grey = '#d4d4d8'

  if (b.kind === 'donut') {
    const total = b.data.reduce((a, d) => a + d.value, 0) || 1
    let angle = -Math.PI / 2
    const cx = w / 2
    const cy = h / 2
    const r = 84
    const arcs = b.data
      .map((d, i) => {
        const sweep = (d.value / total) * Math.PI * 2
        const x1 = cx + r * Math.cos(angle)
        const y1 = cy + r * Math.sin(angle)
        angle += sweep
        const x2 = cx + r * Math.cos(angle)
        const y2 = cy + r * Math.sin(angle)
        const large = sweep > Math.PI ? 1 : 0
        const color = i === 0 ? accent : `hsl(240 5% ${70 - i * 8}%)`
        return `<path d="M${x1} ${y1} A${r} ${r} 0 ${large} 1 ${x2} ${y2}" stroke="${color}" stroke-width="26" fill="none"/>`
      })
      .join('')
    return `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${arcs}</svg>`
  }

  const step = iw / Math.max(1, b.data.length)
  const points = b.data.map((d, i) => {
    const x = pad.l + step * i + step / 2
    const y = pad.t + ih - (d.value / max) * ih
    return { x, y, d }
  })

  const grid = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => {
      const y = pad.t + ih * f
      return `<line x1="${pad.l}" y1="${y}" x2="${w - pad.r}" y2="${y}" stroke="${grey}" stroke-width="1"/>`
    })
    .join('')

  let marks = ''
  if (b.kind === 'bar') {
    const bw = Math.min(48, step * 0.55)
    marks = points
      .map(
        (p) =>
          `<rect x="${p.x - bw / 2}" y="${p.y}" width="${bw}" height="${pad.t + ih - p.y}" fill="${accent}" rx="3"/>`,
      )
      .join('')
  } else {
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ')
    const area =
      b.kind === 'area'
        ? `<path d="${line} L${points[points.length - 1]?.x} ${pad.t + ih} L${points[0]?.x} ${pad.t + ih} Z" fill="${accent}22"/>`
        : ''
    marks =
      area +
      `<path d="${line}" stroke="${accent}" stroke-width="2" fill="none"/>` +
      points.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3" fill="${accent}"/>`).join('')
  }

  const labels = points
    .map(
      (p) =>
        `<text x="${p.x}" y="${h - 12}" font-size="10" fill="#71717a" text-anchor="middle">${esc(p.d.label)}</text>`,
    )
    .join('')

  return `<svg viewBox="0 0 ${w} ${h}" xmlns="http://www.w3.org/2000/svg">${grid}${marks}${labels}</svg>`
}

function blockHtml(b: Block): string {
  switch (b.type) {
    case 'heading': {
      const tag = `h${Math.min(b.level + 1, 6)}`
      return `<${tag}>${inline(b.text)}</${tag}>`
    }
    case 'text':
      return `<p>${inline(b.text).replace(/\n/g, '<br/>')}</p>`
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul'
      return `<${tag}>${b.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${tag}>`
    }
    case 'tasks':
      return `<ul style="list-style:none;padding-left:0">${b.items
        .map(
          (i) =>
            `<li>${i.done ? '☑' : '☐'} ${inline(i.text)}</li>`,
        )
        .join('')}</ul>`
    case 'table': {
      const head = `<tr>${b.header.map((h) => `<th>${inline(h)}</th>`).join('')}</tr>`
      const rows = b.rows.map((r) => `<tr>${r.map((c) => `<td>${cell(c)}</td>`).join('')}</tr>`).join('')
      return `<table><thead>${head}</thead><tbody>${rows}</tbody></table>`
    }
    case 'chart':
      return `<figure><figcaption><strong>${esc(b.title)}</strong></figcaption>${chartSvg(b)}${
        b.note ? `<figcaption style="font-size:12px;color:#71717a">${esc(b.note)}</figcaption>` : ''
      }</figure>`
    case 'diagram':
      return `<figure><figcaption><strong>${esc(b.title ?? 'Diagram')}</strong> <span style="color:#71717a">(${esc(
        b.kind,
      )})</span></figcaption><ul>${b.nodes.map((n) => `<li>${inline(n.label)}${
        n.detail ? ` — <span style="color:#71717a">${inline(n.detail)}</span>` : ''
      }</li>`).join('')}</ul></figure>`
    case 'latex':
      return `<pre class="math">${esc(b.source)}</pre>${b.caption ? `<p><em>${inline(b.caption)}</em></p>` : ''}`
    case 'csv':
      return `<pre>${esc(b.source)}</pre>`
    case 'image':
      return `<figure><img src="${esc(b.url)}" alt="${esc(b.alt ?? '')}"/>${
        b.caption ? `<figcaption>${inline(b.caption)}</figcaption>` : ''
      }</figure>`
    case 'callout':
      return `<aside class="callout callout-${b.tone}"><strong>${esc(b.title ?? 'Note')}</strong> ${inline(b.text)}</aside>`
    case 'quote':
      return `<blockquote>${inline(b.text)}${
        b.attribution ? `<footer>— ${inline(b.attribution)}</footer>` : ''
      }</blockquote>`
    case 'divider':
      return '<hr/>'
    default:
      return ''
  }
}

export function docToHtml(title: string, doc: NoteDoc, byline?: string | null): string {
  const tabs = doc
    .map(
      (t, i) =>
        `<section class="tab">${
          doc.length > 1 || t.title !== 'Tab 1' ? `<h2 class="tab-title">${esc(t.title)}</h2>` : ''
        }${t.blocks.map(blockHtml).join('\n')}</section>${
          i < doc.length - 1 ? '' : ''
        }`,
    )
    .join('\n')

  return `<!doctype html>
<html><head><meta charset="utf-8"/>
<title>${esc(title)}</title>
<style>
  body{font:16px/1.65 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#18181b;max-width:760px;margin:48px auto;padding:0 24px}
  h1{font-size:2rem;line-height:1.2;margin-bottom:.25em}
  h2{font-size:1.4rem;margin-top:1.8em} h3{font-size:1.15rem;margin-top:1.4em}
  .byline{color:#71717a;font-style:italic;margin-bottom:2em}
  table{border-collapse:collapse;width:100%;margin:1em 0;font-size:14px}
  th,td{border:1px solid #e4e4e7;padding:8px 10px;text-align:left;vertical-align:top}
  th{background:#fafafa;font-weight:600}
  pre{background:#fafafa;padding:12px;border-radius:8px;overflow-x:auto;font-size:13px}
  figure{margin:1.5em 0} figcaption{margin-bottom:.5em}
  blockquote{border-left:3px solid #d4d4d8;margin:1em 0;padding-left:1em;color:#3f3f46}
  .callout{padding:12px 14px;border-radius:8px;background:#fafafa;border:1px solid #e4e4e7}
  .callout-warning{background:#fffbeb;border-color:#fde68a}
  .callout-danger{background:#fef2f2;border-color:#fecaca}
  .callout-success{background:#f0fdf4;border-color:#bbf7d0}
  .tab-title{margin-top:2.5em;color:#71717a;text-transform:uppercase;font-size:.75rem;letter-spacing:.08em}
  @media print{body{margin:0}}
</style></head>
<body>
<h1>${esc(title)}</h1>
${byline ? `<p class="byline">${inline(byline)}</p>` : ''}
${tabs}
</body></html>`
}
