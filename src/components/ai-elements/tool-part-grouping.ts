import {
	getMcpAppFromPart,
	isGroupableTool,
	isToolPartType,
} from "#/lib/ai/tool-registry";
import { TOOL_DEBUG } from "#/lib/tool-debug";
import { extractToolPartData } from "./tool-part-utils";

export function isToolPart(part: { type?: string }): boolean {
	return isToolPartType(part.type ?? "");
}

/**
 * Segments a message into alternating runs of work and prose, **in the order it
 * happened**.
 *
 * **Why runs and not one bucket.** This used to collect every tool and reasoning
 * part into a single `workflowParts` array and append all text after it. That
 * renders as one long timeline followed by a wall of text, which is not what the
 * turn looked like: a real reply interleaves them —
 *
 *     text → work → text → work → final text
 *
 * — and flattening that loses the narrative, because a paragraph that explains
 * what the *next* tool call was for ends up sitting under the last one.
 *
 * **Contiguity is the rule.** A run only continues while parts are groupable;
 * the first non-groupable part closes it. So two separate bursts of tool calls
 * with prose between them become two groups, not one.
 *
 * **Empty text does not break a run.** Streaming emits whitespace-only text
 * chunks between tool calls. Treating those as prose would split one burst of
 * work into three, so they are absorbed into the run and dropped.
 */
export function groupMessageParts(
	parts: any[] | undefined,
	isStreaming = false,
) {
	if (!parts) {
		if (isStreaming && !TOOL_DEBUG) {
			return [{ type: "grouped-tools", parts: [], key: "grouped-tools-0" }];
		}
		return [];
	}

	const isGroupable = (part: any) => {
		// Debug mode renders each tool call raw via tool.tsx — never collapse them.
		if (TOOL_DEBUG) return false;
		if (part.type === "reasoning") return true;
		if (!isToolPart(part)) return false;
		const toolPartData = extractToolPartData(part);
		// A tool part we cannot name is still a tool part. Bailing out here made it
		// a `single-part`, which **closes the run** — so one unrecognised call
		// fragmented the whole timeline into several groups.
		if (!toolPartData) return true;
		if (getMcpAppFromPart(part)) return false;
		return isGroupableTool(toolPartData.toolName);
	};

	/** Whitespace-only text is streaming noise, not prose. */
	const isBlankText = (part: any) =>
		part?.type === "text" && !(part.text ?? "").trim();

	const segments: any[] = [];
	/** Parts in the run currently being built. */
	let run: any[] = [];
	/** Monotonic index so keys stay stable as runs open and close. */
	let runIndex = 0;

	const closeRun = () => {
		if (run.length === 0) return;
		segments.push({
			type: "grouped-tools",
			parts: run,
			key: `grouped-tools-${runIndex++}`,
		});
		run = [];
	};

	for (let i = 0; i < parts.length; i++) {
		const part = parts[i];

		if (isGroupable(part)) {
			run.push(part);
			continue;
		}

		/**
		 * Whitespace-only text **closes** a run.
		 *
		 * It used to be absorbed, on the theory that streaming emits blank chunks
		 * between tool calls and absorbing them kept one burst together. That
		 * swallowed real phase breaks: the model separates two parts of an answer
		 * with a blank text part, so absorbing it made a two-phase turn render as
		 * one mega group.
		 *
		 * A run only continues through blank text while nothing has happened yet —
		 * leading whitespace before the first tool call is noise, but whitespace
		 * *after* work is a boundary.
		 */
		if (isBlankText(part)) {
			if (run.length === 0) continue;
			closeRun();
			continue;
		}

		closeRun();
		segments.push({ type: "single-part", part, key: `single-part-${i}` });
	}

	closeRun();

	// A turn that is still streaming with nothing to show yet: keep the group
	// slot so the timeline does not pop into existence a beat late.
	if (
		!TOOL_DEBUG &&
		segments.length === 0 &&
		isStreaming
	) {
		segments.push({ type: "grouped-tools", parts: [], key: `grouped-tools-${runIndex}` });
	}

	return segments;
}
