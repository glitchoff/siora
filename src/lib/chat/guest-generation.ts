/**
 * Guest chat, streamed from the Worker.
 *
 * A guest owns nothing — no thread row, no history, no transcript — so there is
 * nothing for a Durable Object to host. Routing a guest through the DO bought
 * none of the DO's reasons for existing (replay after reload, resumption,
 * per-thread state) while costing real things:
 *
 *  - the request was validated twice, so the IP rate limit was counted twice
 *    and every guest silently got half their allowance (TICKET-094);
 *  - a DO instance and its storage were spun up per guest conversation;
 *  - the guest's reply arrived over a WebSocket the client never resumed, so
 *    the whole replay machinery was dead weight on that path.
 *
 * So guests stream straight back over the POST response. The client already
 * parses a UI message stream, so it needs one new code path, not a new format.
 *
 * Everything downstream of admission is shared with the signed-in path: the
 * same `prepareChatRequest` (which resolves a guest to `userId: null` and
 * therefore no MCP, no memory tools, no history read), the same
 * `prepareConversation` (which returns a client-only transcript for a guest),
 * and the same callbacks. Billing resolves to null, as it already did.
 */
import { buildSystemPrompt } from '#/lib/ai/system';
import { formatMessagesForModel } from '#/lib/chat/format-messages';
import { buildModelCallbacks, createGenerationState } from '#/lib/chat/model-hooks';
import { prepareConversation } from '#/lib/chat/persist-conversation';
import { buildModeSystemPrompt, modeAllowsMcp, modeMaxSteps } from '#/lib/modes/resolve';
import { createLogger } from '#/lib/logger';
import type { PreparedChatRequest } from '#/lib/chat/prepare-request';

const log = createLogger('chat', 'guest');

/** Same budget as the DO's loop, so a guest turn cannot outrun a signed-in one. */
const MAX_STEPS = 20;

/**
 * Stream a guest turn as a UI message stream.
 *
 * The response is the AI SDK's own UI stream format (`toUIMessageStream`), which
 * is what the DO broadcasts frame by frame over the socket — so the client can
 * feed both into the same parser.
 */
export async function streamGuestGeneration(prepared: PreparedChatRequest): Promise<Response> {
	const {
		startTime,
		message,
		clientMessages,
		isNew,
		title,
		modeId,
		model,
		languageModel,
		reasoning,
		userId,
		previousDbMessagesRaw,
		tools,
		toolsContext,
		mcpConnectors,
		portrait,
	} = prepared;

	const {
		convertToModelMessages,
		createUIMessageStream,
		createUIMessageStreamResponse,
		pruneMessages,
		streamText,
		toUIMessageStream,
	} = await import('ai');

	const sources = prepared.body.sources ?? [];
	const userContext = { portrait };
	const modePrompt = buildModeSystemPrompt(modeId, { sources, user: userContext });
	const basePrompt =
		modePrompt && !modeAllowsMcp(modeId)
			? modePrompt
			: buildSystemPrompt(sources, userContext, mcpConnectors);

	// A guest has no thread row, so this returns a client-only transcript and
	// null persistence promises — see `prepareConversation`.
	const { fullMessages } = prepareConversation({
		userId,
		threadId: null,
		isNew,
		title,
		modeId,
		modelSlug: model.value,
		message,
		clientMessages,
		previousDbMessagesRaw,
	});

	const formattedMessages = formatMessagesForModel(fullMessages, {
		imageParts: model.capabilities.vision,
		fileParts: model.capabilities.filePart,
	});

	const modelMessages = pruneMessages({
		messages: await convertToModelMessages(formattedMessages),
		reasoning: 'before-last-message',
		toolCalls: 'before-last-10-messages',
		emptyMessages: 'remove',
	});

	const genState = createGenerationState();
	const assistantMsgId = crypto.randomUUID();
	let completedSteps = 0;

	const callbacks = buildModelCallbacks({
		state: genState,
		modelValue: model.value,
		threadId: '',
		userId: null,
		startTime,
		assistantMsgId,
		modeId,
		council: { members: [], dropped: [] },
		isFirstPersistedMessage: false,
		getSaveDbPromise: () => null,
		titlePromise: Promise.resolve(null),
		// Nothing to defer: a guest persists nothing, so a background task has
		// nowhere to land. Swallowed rather than left to float.
		deferBackground: (fn) => {
			void fn().catch((err: unknown) => log.warn('guest background task failed', err));
		},
		tools: tools as Record<string, any>,
	});

	const result = streamText({
		model: languageModel,
		messages: modelMessages,
		instructions: basePrompt,
		...(reasoning ? { reasoning: reasoning as any } : {}),
		temperature: model.defaults.temperature,
		maxOutputTokens: model.defaults.maxTokens,
		stopWhen: (options: any) =>
			(options?.steps?.length ?? 0) >= (modeMaxSteps(modeId) ?? MAX_STEPS),
		...(Object.keys(tools).length > 0
			? { tools, toolsContext: toolsContext as any }
			: {}),
		onStepFinish: () => {
			completedSteps++;
		},
		...callbacks,
	});

	log.info('guest generation started', { model: model.value });

	const uiStream = createUIMessageStream({
		execute: async ({ writer }) => {
			writer.merge(
				toUIMessageStream({
					stream: result.stream,
					generateMessageId: () => assistantMsgId,
					messageMetadata: ({ part }) => {
						if (part.type !== 'finish') return undefined;
						const u = part.totalUsage as
							| {
									inputTokens?: number | { total?: number; noCache?: number; cacheRead?: number; cacheWrite?: number };
									outputTokens?: number | { total?: number; text?: number; reasoning?: number };
							  }
							| undefined;

						const inNum = typeof u?.inputTokens === 'number' ? u.inputTokens : undefined;
						const outNum = typeof u?.outputTokens === 'number' ? u.outputTokens : undefined;
						const inObj = typeof u?.inputTokens === 'object' ? u.inputTokens : undefined;
						const outObj = typeof u?.outputTokens === 'object' ? u.outputTokens : undefined;

						const input = inObj?.total ?? inNum ?? 0;
						const cacheRead = inObj?.cacheRead ?? 0;
						const cacheWrite = inObj?.cacheWrite ?? 0;
						const output = outObj?.total ?? outNum ?? 0;

						// Same shape the DO emits, so the client's metadata handling
						// does not branch on who produced the message. `cost` is always
						// 0 — a guest is never billed — and `billing: 'guest'` says why.
						return {
							model: model.value,
							modelLabel: model.label,
							modelProvider: model.provider,
							modelId: (model as any).modelId ?? model.value,
							byok: false,
							usage: {
								promptTokens: input,
								completionTokens: output,
								totalTokens: input + output,
								inputTokens: input,
								outputTokens: output,
								freshInputTokens: inObj?.noCache ?? Math.max(0, input - cacheRead),
								cacheReadTokens: cacheRead,
								cacheWriteTokens: cacheWrite,
								reasoningTokens: outObj?.reasoning ?? 0,
							},
							cost: 0,
							durationSec: (Date.now() - startTime) / 1000,
							steps: completedSteps,
							finishReason: part.finishReason,
							billing: 'guest',
							status: 200,
						};
					},
				}).pipeThrough(
					new TransformStream({
						transform: (chunk: any, controller) => {
							controller.enqueue(chunk);
							if (chunk.type === 'text-delta') genState.partialStepText += chunk.delta ?? '';
							else if (chunk.type === 'reasoning-delta')
								genState.partialStepReasoning += chunk.delta ?? '';
							else if (chunk.type === 'start-step') {
								genState.partialStepText = '';
								genState.partialStepReasoning = '';
							}
						},
					}),
				),
			);
		},
	});

	return createUIMessageStreamResponse({ stream: uiStream });
}
