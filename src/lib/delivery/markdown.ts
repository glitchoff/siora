/**
 * Markdown → Telegram HTML.
 *
 * Agents produce markdown. Telegram renders a *subset* of it, and sends nothing
 * at all if the syntax is wrong — a stray `.` in a sentence is enough to make
 * `MarkdownV2` reject the message with `400 can't parse entities`. That failure
 * mode is silent from the user's side: the run succeeded, the message never
 * arrived.
 *
 * HTML mode is chosen over MarkdownV2 deliberately. Both render the same, but
 * HTML only requires escaping `&`, `<` and `>` — three characters, and not
 * context-sensitive. MarkdownV2 needs 18, escaped differently inside code and
 * inside URLs, which is exactly the kind of rule that produces a bug nobody
 * sees until a briefing fails to send.
 *
 * Telegram supports: bold, italic, underline, strike, code, pre, links,
 * blockquote. It does NOT support headings, tables, images or rules — those are
 * mapped to the closest thing that still reads correctly.
 */

/** Escape the three characters Telegram's HTML mode requires. */
function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Escape only what is needed inside an href value. */
function escUrl(url: string): string {
  return url.replace(/&/g, '&amp;').replace(/"/g, '&quot;')
}

/** Inline spans. Order matters: code is pulled out before anything escapes. */
function inline(text: string): string {
  // Code spans are extracted from the RAW text first: escaping after extraction
  // would double-escape their contents (`<` becoming `&amp;lt;`).
  const codes: string[] = []
  const withoutCode = text.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    codes.push(code)
    return `\u0000${codes.length - 1}\u0000`
  })

  let out = esc(withoutCode)

  // [label](url) — the line was already HTML-escaped above, so the captured
  // URL holds `&amp;` where the source had `&`. Undo that before escaping the
  // href, or every query string double-escapes into `&amp;amp;`.
  out = out.replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g, (_m, label: string, url: string) => {
    const raw = url.replace(/&amp;/g, '&')
    return `<a href="${escUrl(raw)}">${label}</a>`
  })

  // Bold before italic: `**x**` must win over `*x*`, or the first `*` pair
  // consumes the wrong characters and leaves the bold markers unmatched.
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
  out = out.replace(/__([^_\n]+)__/g, '<b>$1</b>')

  // *italic* and _italic_ (single, and not part of a word for `_`)
  out = out.replace(/(^|[^*\w])\*([^*\n]+)\*(?![*\w])/g, '$1<i>$2</i>')
  out = out.replace(/(^|[^_\w])_([^_\n]+)_(?![_\w])/g, '$1<i>$2</i>')

  // ~~strike~~
  out = out.replace(/~~([^~\n]+)~~/g, '<s>$1</s>')

  // Restore code spans, escaping their contents exactly once.
  out = out.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => `<code>${esc(codes[Number(i)])}</code>`)

  return out
}

/**
 * A markdown table → a monospace block.
 *
 * Telegram has no table rendering, so an aligned `<pre>` is the honest option:
 * the columns still line up because the font is fixed width. The separator row
 * (`|---|---|`) is dropped.
 */
function tableToPre(rows: string[]): string {
  const cells = rows
    .filter(r => !/^\s*\|?[\s:-]+\|[\s:|-]*$/.test(r))
    .map(r =>
      r
        .replace(/^\s*\|/, '')
        .replace(/\|\s*$/, '')
        .split('|')
        .map(c => c.trim()),
    )
  if (cells.length === 0) return ''

  const widths: number[] = []
  for (const row of cells) {
    row.forEach((c, i) => {
      widths[i] = Math.max(widths[i] ?? 0, c.length)
    })
  }
  const lines = cells.map(row =>
    row.map((c, i) => c.padEnd(widths[i] ?? 0)).join('  ').trimEnd(),
  )
  return `<pre>${esc(lines.join('\n'))}</pre>`
}

/**
 * Convert an agent's markdown answer into Telegram HTML.
 *
 * Deliberately conservative: anything not understood is passed through as
 * escaped plain text rather than guessed at. A briefing that arrives slightly
 * plain is fine; one that fails to arrive is not.
 */
export function markdownToTelegramHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // Fenced code block.
    const fence = line.match(/^\s*```(\w*)\s*$/)
    if (fence) {
      const lang = fence[1]
      const body: string[] = []
      i++
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) {
        body.push(lines[i])
        i++
      }
      i++ // closing fence
      const cls = lang ? ` class="language-${esc(lang)}"` : ''
      out.push(`<pre><code${cls}>${esc(body.join('\n'))}</code></pre>`)
      continue
    }

    // Table: a line with pipes followed by a separator row.
    if (/\|/.test(line) && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s:|-]*$/.test(lines[i + 1])) {
      const rows: string[] = []
      while (i < lines.length && /\|/.test(lines[i])) {
        rows.push(lines[i])
        i++
      }
      const pre = tableToPre(rows)
      if (pre) out.push(pre)
      continue
    }

    // Heading → bold. Telegram has no heading levels.
    const heading = line.match(/^\s*#{1,6}\s+(.*)$/)
    if (heading) {
      out.push(`<b>${inline(heading[1])}</b>`)
      i++
      continue
    }

    // Horizontal rule → a divider that reads as one.
    if (/^\s*([-*_])\s*\1\s*\1[\s\-*_]*$/.test(line)) {
      out.push('————————')
      i++
      continue
    }

    // Blockquote.
    if (/^\s*>\s?/.test(line)) {
      const quoted: string[] = []
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoted.push(lines[i].replace(/^\s*>\s?/, ''))
        i++
      }
      out.push(`<blockquote>${quoted.map(inline).join('\n')}</blockquote>`)
      continue
    }

    // Bullet list → a bullet character. Telegram has no list entity.
    const bullet = line.match(/^(\s*)[-*+]\s+(.*)$/)
    if (bullet) {
      const depth = Math.floor(bullet[1].length / 2)
      out.push(`${'  '.repeat(depth)}• ${inline(bullet[2])}`)
      i++
      continue
    }

    out.push(inline(line))
    i++
  }

  return out.join('\n')
}

/** The message body for channels without rich text. */
export function plainText(title: string, body: string, url?: string): string {
  const parts = [title, '', body]
  if (url) parts.push('', url)
  return parts.join('\n')
}
