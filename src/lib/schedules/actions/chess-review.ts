/**
 * Tombstone for the retired `chess_review` action (2026-10-30).
 *
 * The Chess Reviewer agent was removed — the persona was not good enough to
 * offer, and it was the only agent that registered this action. Any schedule
 * still pointing at it in the database must not fail-and-hold on every tick
 * (that would disable the schedule with an error the user cannot act on), so
 * this handler resolves to a clean skip with a reason they can read.
 *
 * Delete this file, its registration in `actions.ts`, and any lingering
 * `agent_schedules` rows with `action->>'type' = 'chess_review'` to finish the
 * cleanup. Until then this costs nothing: a skip makes no model call and
 * charges no credits.
 */
import type { ActionHandler } from '#/lib/schedules/actions'

export const retiredChessReviewHandler: ActionHandler = async () => ({
  skip: true,
  skipReason: 'The Chess Reviewer agent was removed. Delete or edit this schedule.',
  turns: [],
})
