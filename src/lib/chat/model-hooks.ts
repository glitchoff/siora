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

/** Flattens completed steps' content into the UI-part list we persist. */
export function buildPartsToSave(steps: any[]): any[] {
  const allParts = (steps ?? []).flatMap((s) => s?.content ?? []) as any[]
  return allParts.filter(
    (part) => part?.type === 'text' || part?.type === 'reasoning' || part?.type === 'file',
  )
}

export type ModelHooksDeps = {
  state: GenerationState
  modelValue: string
  threadId: string | null
  userId: string
  startTime: number
  assistantMsgId: string
  isFirstPersistedMessage: boolean
  getSaveDbPromise: () => Promise<void> | null
  titlePromise: Promise<string | null>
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
    isFirstPersistedMessage,
    getSaveDbPromise,
    titlePromise,
  } = deps

  /** Awaits the user-message write so assistant rows never race it. */
  const awaitUserMessageSaved = async () => {
    const saveDbPromise = getSaveDbPromise()
    if (saveDbPromise) await saveDbPromise
  }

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
      if (!threadId) return

      try {
        await awaitUserMessageSaved()

        const partsToSave = buildPartsToSave(event?.steps)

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
      if (!threadId) return

      // An aborted generation is persisted by onAbort (partial, status 499).
      // When a stop lands after at least one step completed, the SDK fires
      // onEnd as well, so we must NOT save here too — onAbort and onEnd use
      // different msgids and would insert two duplicate assistant rows.
      if (state.abortReason) {
        console.info(`[chat] onEnd skipped (abortReason=${state.abortReason}) — onAbort persists the partial`)
        return
      }

      try {
        const partsToSave = buildPartsToSave(event?.steps)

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
        // client-facing data-title part is written from execute while the
        // writer is still open.
        if (isFirstPersistedMessage) {
          const generatedTitle = await titlePromise
          if (generatedTitle) {
            await renameThread(userId, threadId, generatedTitle)
          }
        }
      } catch (err) {
        console.error('[chat] onEnd persistence error:', err)
      }
    },
  }
}
