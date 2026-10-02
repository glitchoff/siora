const MAX_TITLE_LENGTH = 50

/** Strips markdown noise from a generated/edited thread title for display. */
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
    .slice(0, MAX_TITLE_LENGTH)
}