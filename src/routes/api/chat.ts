/**
 * POST /api/chat — the chat pipeline orchestrator.
 *
 * Ported from siora-chat `app/api/chat/route.ts` — tools, MCP, resumable
 * streams, anthropic caching and billing are out of scope. Each stage lives
 * in its own module beside the route's lib imports:
 *
 *   lib/chat/prepare-request.ts       body/session/model validation, history
 *   lib/chat/persist-conversation.ts  history assembly + user message/title
 *   lib/chat/format-messages.ts       UI parts → model-native parts
 *   lib/chat/model-hooks.ts           streamText lifecycle callbacks
 *
 * Everything below is wiring: build the generation, merge it to the client,
 * write the generated title while the writer is still open.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { prepareChatRequest } from '#/lib/chat/prepare-request.ts'
import { prepareConversation } from '#/lib/chat/persist-conversation.ts'
import { formatMessagesForModel } from '#/lib/chat/format-messages.ts'
import { createGenerationState, buildModelCallbacks } from '#/lib/chat/model-hooks.ts'
import { buildSystemPrompt } from '#/lib/ai/system'

export const Route = createFileRoute('/api/chat')({
  server: {
    handlers: {
      POST: async ({ request }: ServerRouteContext) => {
        const prepared = await prepareChatRequest(request)
        if ('error' in prepared) return prepared.error
        console.log('[api/chat] request loaded:', {
          threadId: prepared.threadId,
          isNew: prepared.isNew,
          isAnon: prepared.isAnon,
          title: prepared.title,
          model: prepared.model?.value,
          messageId: prepared.message?.id,
          hasClientMessages: (prepared.clientMessages?.length ?? 0) > 0,
          previousDbMessages: prepared.previousDbMessagesRaw?.length ?? 0,
        })

        const {
          startTime,
          message,
          clientMessages,
          threadId,
          isNew,
          title,
          model,
          languageModel,
          reasoning,
          userId,
          isAnon,
          previousDbMessagesRaw,
          tools,
          toolsContext,
          mcpConnectors,
          closeMcpClients,
        } = prepared

        const assistantMsgId = crypto.randomUUID()

        const systemPrompt = buildSystemPrompt(prepared.body.sources ?? [], undefined, mcpConnectors)

        // ── Conversation assembly + user-message persistence ────────────────
        const {
          fullMessages,
          saveDbPromise,
          titlePromise,
          isFirstPersistedMessage,
        } = prepareConversation({
          userId,
          threadId,
          isNew,
          title,
          message,
          clientMessages,
          previousDbMessagesRaw,
        })
        console.log('[api/chat] conversation prepared:', {
          threadId,
          isNew,
          isAnon,
          isFirstPersistedMessage,
          fullMessages: fullMessages.length,
          saveDbPromise: Boolean(saveDbPromise),
          titlePromise: Boolean(titlePromise),
        })

        // No native-file support flag in the catalog yet; images follow the
        // model's vision capability, everything else stays description-text.
        const formattedMessages = formatMessagesForModel(fullMessages, {
          imageParts: model.capabilities.vision,
          fileParts: model.capabilities.filePart,
        })

        // ── Generation ──────────────────────────────────────────────────────
        const state = createGenerationState()
        // The client's own abort (stop button, tab close, fetch cancel) is
        // the only stop mechanism — no resumable producer, no stop route.
        const abortController = new AbortController()
        const forwardClientAbort = () => abortController.abort()
        request.signal.addEventListener('abort', forwardClientAbort, { once: true })

        const { convertToModelMessages, createUIMessageStream, createUIMessageStreamResponse, pruneMessages, streamText, toUIMessageStream, isStepCount } =
          await import('ai')

        const modelMessages = pruneMessages({
          messages: await convertToModelMessages(formattedMessages),
          reasoning: 'before-last-message',
          // Keep a generous tool-call window: if the model can't see how it got
          // earlier facts, it fabricates them on follow-ups.
          toolCalls: 'before-last-10-messages',
          emptyMessages: 'remove',
        })

        const callbacks = buildModelCallbacks({
          state,
          modelValue: model.value,
          threadId,
          userId,
          startTime,
          assistantMsgId,
          isFirstPersistedMessage,
          getSaveDbPromise: () => saveDbPromise,
          titlePromise,
          tools: tools as Record<string, any>,
        })

        const result = streamText({
          model: languageModel,
          messages: modelMessages,
          instructions: systemPrompt,
          ...(reasoning
            ? {
                reasoning: reasoning as
                  | 'none'
                  | 'low'
                  | 'medium'
                  | 'high'
                  | 'xhigh'
                  | 'provider-default'
                  | 'minimal',
              }
            : {}),
          temperature: model.defaults.temperature,
          maxOutputTokens: model.defaults.maxTokens,
          // Allow up to 20 steps so the model can chain tool calls across
          // multiple steps (search → retrieve → answer) before the stream ends.
          // A pending abort halts immediately rather than after the next step.
          stopWhen: (options: any) =>
            state.abortReason ? true : isStepCount(20)(options),
          abortSignal: abortController.signal,
          ...(Object.keys(tools).length > 0 ? { tools, toolsContext: toolsContext as any } : {}),
          ...callbacks,
        })
        console.log('[api/chat] generation started:', { threadId, assistantMsgId })

        // fire-and-forget: consume stream in background (triggers callbacks)
        result.consumeStream().then(
          () => {
            console.log('[api/chat] stream finished (onEnd)', { threadId, assistantMsgId })
            void closeMcpClients()
          },
          (err) => {
            console.error('[api/chat] stream error', { threadId, assistantMsgId }, err)
            void closeMcpClients()
          },
        )

        const stream = createUIMessageStream({
          execute: async ({ writer }) => {
            // Live stream to client — independent tee, not blocked by onEnd.
            // The injected transform accumulates the in-flight step's partial
            // output for onAbort.
            writer.merge(
              toUIMessageStream({
                stream: result.stream,
                generateMessageId: () => assistantMsgId,
                messageMetadata: ({ part }) => {
                  if (part.type !== 'finish') return undefined
                  return {
                    model: model.value,
                    usage: {
                      promptTokens: part.totalUsage?.inputTokens ?? 0,
                      completionTokens: part.totalUsage?.outputTokens ?? 0,
                      totalTokens:
                        (part.totalUsage?.inputTokens ?? 0) + (part.totalUsage?.outputTokens ?? 0),
                    },
                    durationSec: (Date.now() - startTime) / 1000,
                    status: 200,
                  }
                },
              }).pipeThrough(
                new TransformStream({
                  transform(chunk: any, controller) {
                    controller.enqueue(chunk)
                    if (chunk.type === 'text-delta') state.partialStepText += chunk.delta ?? ''
                    else if (chunk.type === 'reasoning-delta')
                      state.partialStepReasoning += chunk.delta ?? ''
                    else if (chunk.type === 'start-step') {
                      state.partialStepText = ''
                      state.partialStepReasoning = ''
                    }
                  },
                }),
              ),
            )

            // Write the generated title while the writer is still open — but
            // the title must never hold the stream open: a slow title
            // generation (or a user stop) resolves this race immediately.
            const generatedTitle = await Promise.race([
              titlePromise,
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 2000)),
              new Promise<null>((resolve) => {
                if (abortController.signal.aborted) {
                  resolve(null)
                  return
                }
                abortController.signal.addEventListener('abort', () => resolve(null), {
                  once: true,
                })
              }),
            ])
            if (generatedTitle) {
              writer.write({ type: 'data-title', data: { title: generatedTitle } } as any)
            }
          },
        })

        return createUIMessageStreamResponse({ stream })
      },
    },
  },
})
