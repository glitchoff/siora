/**
 * One rotating app suggestion for the front door.
 *
 * Lives in its own module so the MCP catalogue never lands in the first chunk
 * of `/c/new`. The catalogue is large (80+ entries with maintainer metadata and
 * probe notes) and the front door needs exactly one row from it, so it is loaded
 * on demand and the promise is cached: every later call reuses the same import,
 * and repeated renders never re-enter it.
 *
 * Picks come from `FEATURED_IDS`, not the whole catalogue. The long tail is full
 * of niche servers (water-quality feeds, sheet music) that make a fine browsable
 * directory and a poor unprompted suggestion. Featured is the curated set, which
 * is what "try this" should mean.
 *
 * Rotation is seeded by the minute, so the row changes while a tab stays open but
 * does not flicker between renders. A day seed parked the same app in the slot
 * from morning to night, which read as a static row rather than a suggestion.
 */

export interface AppSuggestion {
  id: string
  name: string
  detail: string
  url: string
}

/** The minute since the epoch, as the rotation seed. */
export function seed(): number {
  return Math.floor(Date.now() / 60000)
}

let pending: Promise<AppSuggestion[]> | null = null

/**
 * The featured catalogue, trimmed to what a suggestion row shows, fetched once.
 *
 * Returns the cached promise on every call after the first, so the effect that
 * warms this never re-enters the dynamic import.
 */
export function loadAppSuggestions(): Promise<AppSuggestion[]> {
  if (!pending) {
    pending = import('#/lib/mcp/catalogue').then(({ CATALOG, FEATURED_IDS }) => {
      const byId = new Map(CATALOG.map((item) => [item.id, item]))
      return FEATURED_IDS.flatMap((id) => {
        const item = byId.get(id)
        if (!item) return []
        return [
          {
            id: item.id,
            name: item.name,
            // The catalogue description is one sentence already, but guard for
            // the ones that carry a second.
            detail: item.description.split('. ')[0] ?? '',
            url: item.url,
          },
        ]
      })
    })
  }
  return pending
}

/**
 * Pick one suggestion for a given seed.
 *
 * The multiplier is a separate mix from the seed itself, so consecutive minutes
 * do not walk the list in a visible pattern.
 */
export function pickAppSuggestion(
  apps: AppSuggestion[],
  at: number = seed(),
): AppSuggestion | null {
  if (apps.length === 0) return null
  return apps[((at * 2654435761) >>> 0) % apps.length] ?? null
}
