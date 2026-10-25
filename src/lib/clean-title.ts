/** Strips markdown noise from a generated/edited thread title for display.
 *
 * No length cap: every consumer renders the result inside a `truncate`
 * (CSS ellipsis), which looks better than a hard cut mid-word and keeps the
 * full title searchable. Callers that need a hard limit apply their own. */
export function cleanTitle(value: string): string {
  return value
    .trim()
    .replace(/\*\*/g, '')
    .replace(/[*_~`#]/g, ' ')
    .replace(/[^\p{L}\p{N}\s.,?!:;'"()-]/gu, '')
    .replace(/\s*\([^)]*\)?\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^["']+|["']+$/g, '')
    .replace(/\s+["']|["']\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
