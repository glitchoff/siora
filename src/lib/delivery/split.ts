/**
 * Split a Telegram HTML body into messages that each fit the API's 4096-char
 * cap.
 *
 * Telegram rejects an over-long message outright (`400: message is too long`)
 * rather than truncating it, and clipping instead loses the end of a briefing —
 * usually the conclusion, which is the part worth reading.
 *
 * The splitter is tag-aware. Cutting a string at an arbitrary index breaks
 * whatever it lands inside: an unclosed `<b>` swallows the next chunk, a `<pre>`
 * opened in chunk one and closed in chunk two renders as literal text in both.
 * So each chunk is re-balanced: tags left open at the cut are closed at the end
 * of that chunk and reopened at the start of the next.
 */

/** Tags Telegram renders. Anything else is treated as text. */
const KNOWN = new Set([
  'b', 'strong', 'i', 'em', 'u', 'ins', 's', 'strike', 'del',
  'code', 'pre', 'a', 'blockquote', 'tg-spoiler', 'span',
])

const TAG_RE = /<(\/?)([a-zA-Z][\w-]*)((?:\s[^>]*)?)>/g

/**
 * Walk the HTML tracking which tags are open, and return the stack at every
 * index so a cut can close and reopen exactly what it interrupts.
 */
function tagStateAt(html: string, index: number): { open: string[] } {
  const open: string[] = []
  TAG_RE.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TAG_RE.exec(html)) !== null) {
    if (m.index >= index) break
    const closing = m[1] === '/'
    const name = m[2].toLowerCase()
    if (!KNOWN.has(name)) continue
    if (closing) {
      // Pop back to the matching opener, so a stray close cannot unbalance us.
      const at = open.lastIndexOf(name)
      if (at >= 0) open.splice(at, 1)
    } else {
      open.push(name)
    }
  }
  return { open }
}

/** `<b>` → `</b>`, in reverse open order. */
function closingTags(open: string[]): string {
  return open
    .slice()
    .reverse()
    .map(t => `</${t}>`)
    .join('')
}

/** Reopen the tags that were open, in original order. */
function openingTags(open: string[]): string {
  return open.map(t => (t === 'a' ? '<a href="">' : `<${t}>`)).join('')
}

/**
 * Choose where to cut: the last paragraph break before the limit, else the last
 * newline, else the last space, else the hard limit.
 *
 * Paragraph breaks keep a briefing readable; a hard cut mid-word does not.
 */
function cutPoint(text: string, limit: number): number {
  const window = text.slice(0, limit)
  const para = window.lastIndexOf('\n\n')
  if (para > limit * 0.5) return para
  const line = window.lastIndexOf('\n')
  if (line > limit * 0.5) return line
  const space = window.lastIndexOf(' ')
  if (space > limit * 0.5) return space
  return limit
}

/**
 * Split into chunks of at most `limit` characters of *rendered* text.
 *
 * Each chunk is independently valid HTML: everything open at the cut is closed
 * before the chunk ends and reopened in the next one.
 */
export function splitTelegramHtml(html: string, limit = 3800): string[] {
  if (html.length <= limit) return [html]

  const chunks: string[] = []
  let rest = html
  // A tag reopened at a cut adds a few characters; leave headroom so a chunk
  // that was exactly `limit` does not overflow once re-balanced.
  const budget = limit - 64

  while (rest.length > budget) {
    const at = cutPoint(rest, budget)
    const { open } = tagStateAt(rest, at)
    const head = rest.slice(0, at).trimEnd()
    const tail = rest.slice(at).trimStart()

    chunks.push(head + closingTags(open))
    rest = openingTags(open) + tail
  }

  if (rest.trim()) chunks.push(rest)
  return chunks
}

/**
 * Build the ordered list of Telegram messages for a run.
 *
 * The title goes on the first message only; the link back into Siora goes on the
 * last, so a long run reads as one thread rather than repeated headers.
 */
export function telegramMessages(
  title: string,
  bodyHtml: string,
  url: string | undefined,
  limit = 3800,
): string[] {
  const head = `<b>${title.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</b>`
  const link = url ? `\n\n<a href="${url}">Open in Siora</a>` : ''

  // The link is appended after splitting so it lands on the final chunk and is
  // never counted twice.
  const parts = splitTelegramHtml(bodyHtml, limit - head.length - link.length - 8)
  if (parts.length === 0) return [`${head}${link}`]

  return parts.map((part, i) => {
    const prefix = i === 0 ? `${head}\n\n` : ''
    const suffix = i === parts.length - 1 ? link : ''
    return `${prefix}${part}${suffix}`
  })
}
