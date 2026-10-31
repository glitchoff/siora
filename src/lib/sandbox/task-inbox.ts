/**
 * Task inbox — the seam between the `Sandbox` DO and the `ChatGeneration` DO.
 *
 * `Sandbox` owns the process; `ChatGeneration` owns the turn. Only the latter
 * knows whether a turn is running and only it can splice a message into the
 * model's input. So a finished task does not push into the model directly: it
 * is written here, and the generation loop drains it.
 *
 * Two paths, one shape:
 *   - a turn is running → drained at the next step boundary (`prepareStep`)
 *   - no turn is running → starts a fresh turn with the result as its input
 *
 * Deliberately a short summary. If three scrapes finish at once, three 16k
 * outputs spliced into one step would blow the context window; status, exit
 * code and a few lines of tail are enough for the model to decide whether it
 * needs the rest (`sandbox_task` action "status").
 */

export interface TaskResult {
	taskId: string;
	label: string;
	status: "succeeded" | "failed" | "cancelled" | "timed_out" | "lost";
	exitCode: number | null;
	/** Last few lines of the log — not the whole thing. */
	tail: string;
	/** Thread the task belongs to; the inbox is per-thread. */
	threadId: string;
	startedAt: number;
	completedAt: number;
}

/** How many tail lines travel with a result. */
const TAIL_LINES = 12;

/** Storage key prefix on the ChatGeneration DO. */
export const TASK_INBOX_PREFIX = "task-inbox:";

/**
 * Render a result as the text the model reads. This is what appears in the
 * thread, so it is written for the model first and the human second.
 */
export function formatTaskResult(result: TaskResult): string {
	const outcome =
		result.status === "succeeded"
			? "succeeded"
			: result.status === "timed_out"
				? "timed out"
				: result.status === "cancelled"
					? "was cancelled"
					: result.status === "lost"
						? "was lost (the sandbox restarted)"
						: "failed";

	const code =
		result.exitCode === null || result.status !== "succeeded"
			? result.exitCode === null
				? ""
				: ` (exit code ${result.exitCode})`
			: "";

	const tail = result.tail.trim();
	const tailBlock = tail
		? `\n\nLast output:\n\`\`\`\n${tail.split("\n").slice(-TAIL_LINES).join("\n")}\n\`\`\``
		: "";

	return (
		`Background task "${result.label}" (${result.taskId}) ${outcome}${code}.` +
		tailBlock +
		`\n\nUse sandbox_task with action "status" and taskId "${result.taskId}" for the full log.`
	);
}

/** True when a status means the task will never produce anything else. */
export function isTerminalStatus(
	status: string,
): status is TaskResult["status"] {
	return (
		status === "succeeded" ||
		status === "failed" ||
		status === "cancelled" ||
		status === "timed_out" ||
		status === "lost"
	);
}

/**
 * The message a finished task writes into the thread.
 *
 * Persisted as an ordinary `assistant` message — a task result is thread
 * content, not prompt content, so `system` would be the wrong level (that is
 * instructions to the model, not something that happened in the conversation).
 *
 * The part is a **tool part** (`tool-sandbox_task`) rather than a bespoke type
 * so it joins the same grouped timeline as the call that started it: a task
 * that completes later reads as the deferred tail of the work, not as a new
 * message interrupting the conversation.
 */
export function taskResultMessage(result: TaskResult): {
	id: string;
	role: "assistant";
	parts: Array<{ type: string; [k: string]: unknown }>;
	metadata: Record<string, unknown>;
} {
	return {
		id: crypto.randomUUID(),
		role: "assistant",
		parts: [
			{
				type: "tool-sandbox_task",
				toolCallId: `task-${result.taskId}`,
				toolName: "sandbox_task",
				state: "output-available",
				input: { action: "status", taskId: result.taskId },
				output: {
					taskId: result.taskId,
					label: result.label,
					status: result.status,
					exitCode: result.exitCode,
					tail: result.tail,
					elapsedSec: Math.max(
						0,
						Math.round((result.completedAt - result.startedAt) / 1000),
					),
				},
			},
			{ type: "text", text: formatTaskResult(result) },
		],
		metadata: { taskId: result.taskId, kind: "task-result" },
	};
}
