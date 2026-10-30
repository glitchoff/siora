/**
 * `chess_review` — the pilot specialized schedule action.
 *
 * Fetches the user's games since the start of their local day, **skips** if
 * there are none (no model calls, no charge), **chunks** them into batches,
 * and returns one review turn per chunk. Each chunk is dispatched as its own
 * agent turn (billed normally); the flat 1-credit scheduled surcharge is
 * applied once per run by the consumer (TICKET-049).
 *
 * See `guide/agent-capability-model.md` §3, `guide/scheduled-agents.md` §9,
 * and TICKET-051.
 */
import type { ActionHandler } from '#/lib/schedules/actions'
import { fetchChesscomGames, fetchLichessGames } from '#/lib/tools/chess/games'

/** Games per chunk — the review reads this many PGNs in one turn. */
const GAMES_PER_CHUNK = 5
/** Hard cap on chunks per run (bounds cost regardless of the flat fee). */
const MAX_CHUNKS = 3

interface ChessReviewParams {
  platform?: 'chesscom' | 'lichess'
  username?: string
  /** Optional free-text instruction folded into each review turn. */
  prompt?: string
}

/**
 * Start of "today" in the schedule's own timezone, as a unix-seconds cutoff.
 *
 * The consumer runs in a Worker whose clock is UTC, so `setHours(0,0,0,0)`
 * would cut at UTC midnight — for a user in UTC-8 that is 16:00 the previous
 * afternoon, and an evening review would skip the games played that evening.
 * Falls back to the runtime's local day if the zone is missing/invalid.
 */
function dayStartUnix(now = new Date(), timeZone?: string): number {
  if (!timeZone) {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    return Math.floor(start.getTime() / 1000)
  }
  try {
    const fmt = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    const parts = Object.fromEntries(
      fmt.formatToParts(now).map((p) => [p.type, p.value]),
    ) as Record<string, string>
    // The zone's wall clock, expressed as if it were UTC.
    const wall = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    )
    const offsetMs = wall - now.getTime() // zone offset (east positive)
    const localMidnightWall = wall - (Number(parts.hour) * 3600 + Number(parts.minute) * 60 + Number(parts.second)) * 1000
    return Math.floor((localMidnightWall - offsetMs) / 1000)
  } catch {
    const start = new Date(now)
    start.setHours(0, 0, 0, 0)
    return Math.floor(start.getTime() / 1000)
  }
}

/** Turn text for one chunk of games. */
function buildReviewTurn(
  platform: string,
  username: string,
  games: { pgn: string; endTime?: number | null }[],
  extra: string,
): string {
  const body = games.map((g, i) => `Game ${i + 1}:\n${g.pgn}`).join('\n\n')
  return [
    `Review the following ${games.length} chess game(s) from ${platform} user ${username}.`,
    'For each: summarize the result, identify the critical turning point(s), and explain what to improve. ',
    `End with one concrete thing to focus on next.${extra ? ` ${extra}` : ''}`,
    '',
    body,
  ].join('\n')
}

export const chessReviewHandler: ActionHandler = async ({ inputs, timezone }) => {
  const params = (inputs ?? {}) as ChessReviewParams
  const platform = params.platform
  const username = params.username
  const extra = params.prompt ?? ''

  // Deterministic platform — required, never guessed. If it's missing or not a
  // known platform, skip rather than silently defaulting to chess.com.
  if (platform !== 'chesscom' && platform !== 'lichess') {
    return { skip: true, skipReason: 'chess_review requires a platform (chesscom|lichess)', turns: [] }
  }
  if (!username) {
    return { skip: true, skipReason: 'chess_review requires a username input', turns: [] }
  }

  // Fetch games since the start of today (deterministic date window, not
  // in-model filtering). Bound the fetch so a busy day can't explode cost.
  const since = dayStartUnix(new Date(), timezone)
  const result =
    platform === 'lichess'
      ? await fetchLichessGames(username, 50)
      : await fetchChesscomGames(username, 50)

  if ('error' in result) {
    return { skip: true, skipReason: result.error as string, turns: [] }
  }

  const todays = (result.games as { pgn: string; endTime?: number | null }[]).filter(
    (g) => (g.endTime ?? 0) >= since,
  )

  if (todays.length === 0) {
    return { skip: true, skipReason: 'no games today', turns: [] }
  }

  // Chunk into batches, capped by MAX_CHUNKS.
  const turns = []
  for (let i = 0; i < Math.min(todays.length, MAX_CHUNKS * GAMES_PER_CHUNK); i += GAMES_PER_CHUNK) {
    const chunk = todays.slice(i, i + GAMES_PER_CHUNK)
    turns.push({
      content: buildReviewTurn(platform, username, chunk, extra),
      chunkIndex: Math.floor(i / GAMES_PER_CHUNK),
    })
  }

  return { skip: false, turns }
}