/**
 * streamText lifecycle callbacks: persistence of the assistant message
 * (end / abort / error paths) and title rename.
 *
 * Ported from siora-chat `app/api/chat/model-hooks.ts` — token metering,
 * feature-usage events, MCP close and after() backgrounding are out of scope;
 * DB work awaits directly inside the callbacks.
 */

import { saveMessagesQuietly } from '#/lib/db/messages.ts'
import { renameThread } from '#/lib/db/threads.ts'
import { buildPartsToSave } from '#/lib/chat/tool-part.ts'

export { buildPartsToSave } from '#/lib/chat/tool-part.ts'

/** Shared mutable state threaded between the stream transform and callbacks. */
export type GenerationState = {
  /** Why the generation was aborted, if it was ("user-stopped", disconnect…). */
  abortReason: string | null
  /** In-flight step's streamed text/reasoning. The SDK's onAbort only reports
   * COMPLETED steps; without these accumulators the interrupted step's
   * partial output would be lost on stop/disconnect. */
  partialStepText: string
  partialStepReasoning: string
}

/** Creates the mutable state shared by execute() and the model callbacks. */
export function createGenerationState(): GenerationState {
  return { abortReason: null, partialStepText: '', partialStepReasoning: '' }
}

/**
 * Council members and their answers, as persisted on the assistant message.
 * A mutable holder: the member round runs after the callbacks are built, and
 * `onEnd` reads whatever the holder contains at persist time.
 */
export type CouncilPersist = {
  members: { modelId: string; label: string; text: string }[]
  dropped: string[]
}

export type ModelHooksDeps = {
  state: GenerationState
  modelValue: string
  threadId: string | null
  /** Null for an anonymous (guest) turn, which persists nothing. */
  userId: string | null
  startTime: number
  assistantMsgId: string
  /** Active mode/agent id — stamped onto the assistant message metadata. */
  modeId?: string
  /**
   * Council members and their answers. Persisted on the assistant message so a
   * reload still shows who said what — the member round happens before the
   * stream, so these never reach `steps` and would otherwise be lost.
   */
  council?: CouncilPersist | null
  isFirstPersistedMessage: boolean
  getSaveDbPromise: () => Promise<void> | null
  titlePromise: Promise<string | null>
  /**
   * Schedules work that must outlive the stream but NOT hold it open. A DO is
   * evicted as soon as `waitUntil(runGeneration)` settles, so this is not
   * fire-and-forget: the returned promise is collected by the caller and
   * awaited in its `finally`, keeping the DO alive until it finishes.
   */
  deferBackground: (fn: () => Promise<unknown>) => void
  /** Live tool definitions, so persisted tool parts keep their metadata. */
  tools: Record<string, any>
}

/** Builds the full callback object for streamText. */
export function buildModelCallbacks(deps: ModelHooksDeps) {
  const {
    state,
    modelValue,
    threadId,
    userId,
    startTime,
    assistantMsgId,
    modeId,
    council,
    isFirstPersistedMessage,
    getSaveDbPromise,
    titlePromise,
    deferBackground,
    tools,
  } = deps

  /** Awaits the user-message write so assistant rows never race it. */
  const awaitUserMessageSaved = async () => {
    const saveDbPromise = getSaveDbPromise()
    if (saveDbPromise) await saveDbPromise
  }

  /**
   * Whether this turn may be written at all. Both conditions are required: a
   * thread row to write into, and a user who owns it. A guest still sends a
   * client-generated `threadId`, so keying on `threadId` alone would create
   * orphan rows for transcripts that only exist in the browser.
   */
  const persistable = () => Boolean(userId && threadId)

  return {
    /** Terminal failure: nothing to persist. */
    onError: async ({ error }: { error: unknown }) => {
      console.error('[chat] stream error:', error)
    },

    /**
     * Client disconnect or explicit stop. onEnd will NOT fire — persist
     * whatever completed plus the interrupted step's streamed partials here.
     * Partial message status 499 marks it as interrupted.
     */
    onAbort: async (event: any) => {
      state.abortReason = (event?.reason as string) ?? 'aborted'
      if (!persistable()) return

      try {
        await awaitUserMessageSaved()

        const partsToSave = buildPartsToSave(event?.steps, tools)

        // The interrupted step never reached onStepEnd, so it isn't
        // in event.steps — append whatever streamed before the abort.
        if (state.partialStepReasoning.trim()) {
          partsToSave.push({ type: 'reasoning', text: state.partialStepReasoning })
        }
        if (state.partialStepText.trim()) {
          partsToSave.push({ type: 'text', text: state.partialStepText })
        }

        if (partsToSave.length > 0) {
          await saveMessagesQuietly(threadId, [
            {
              id: crypto.randomUUID(),
              role: 'assistant',
              parts: partsToSave,
              metadata: {
                model: modelValue,
                modeId: modeId ?? undefined,
                ...(council ? { council } : {}),
                durationSec: (Date.now() - startTime) / 1000,
                status: 499,
              },
            } as any,
          ])
        }
      } catch (err) {
        console.error('[chat] onAbort persistence error:', err)
      }
    },

    /**
     * Clean finish: persists the final assistant message and renames the
     * thread when a generated title exists.
     */
    onEnd: async (event: any) => {
      if (!persistable()) return

      // An aborted generation is persisted by onAbort (partial, status 499).
      // When a stop lands after at least one step completed, the SDK fires
      // onEnd as well, so we must NOT save here too — onAbort and onEnd use
      // different msgids and would insert two duplicate assistant rows.
      if (state.abortReason) {
        console.info(`[chat] onEnd skipped (abortReason=${state.abortReason}) — onAbort persists the partial`)
        return
      }

      try {
        const partsToSave = buildPartsToSave(event?.steps, tools)

        if (partsToSave.length > 0) {
          await awaitUserMessageSaved()
          const totalTokens =
            (event?.usage?.inputTokens ?? 0) + (event?.usage?.outputTokens ?? 0)
          await saveMessagesQuietly(threadId, [
            {
              id: assistantMsgId,
              role: 'assistant',
              parts: partsToSave,
              metadata: {
                model: modelValue,
                modeId: modeId ?? undefined,
                ...(council ? { council } : {}),
                usage: event?.usage
                  ? {
                      promptTokens: event.usage.inputTokens ?? 0,
                      completionTokens: event.usage.outputTokens ?? 0,
                      totalTokens,
                    }
                  : null,
                durationSec: (Date.now() - startTime) / 1000,
              },
            } as any,
          ])
        }

        // Title already generated in parallel — persist the rename here. The
        // client-facing title was broadcast from execute while the writer was
        // still open. Deliberately NOT awaited: a slow title model must not
        // delay the stream finishing. `deferBackground` keeps it alive past
        // onEnd (the caller awaits it inside `waitUntil`).
        if (isFirstPersistedMessage) {
          deferBackground(async () => {
            const generatedTitle = await titlePromise
            if (!generatedTitle) {
              console.warn(`[chat] title generation returned empty threadId=${threadId}`)
              return
            }
            // `persistable()` above already established both are non-null.
            await renameThread(userId!, threadId!, generatedTitle)
            console.info(`[chat] thread renamed`, { threadId, title: generatedTitle })
          })
        }
      } catch (err) {
        console.error('[chat] onEnd persistence error:', err)
      }
    },
  }
}
