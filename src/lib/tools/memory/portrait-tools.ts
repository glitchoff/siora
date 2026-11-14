import { tool } from "ai";
import { z } from "zod";
import {
  addMemoryNote,
  deleteMemoryNote,
  editMemoryNote,
  type EditResult,
} from "./edit-portrait";

const portraitContextSchema = z.object({
  userId: z.string().nullable().optional(),
});

type ExecuteOptions = { context?: unknown };

function getUserId(ctx: unknown): string {
  const userId = (ctx as { userId?: string | null } | undefined)?.userId;
  if (!userId) throw new Error("Portrait tools require an authenticated user.");
  return userId;
}

/**
 * Memory writes are awaited, not fire-and-forget.
 *
 * The old version scheduled the edit and returned "will be saved" regardless of
 * whether it worked — so a refused edit (no match, ambiguous match) still told
 * the user it had been applied. Appends are one small UPDATE, so the honest
 * thing costs nothing: run it, and report what actually happened.
 */
async function report(
  run: Promise<EditResult>,
  successNote: string,
): Promise<{ ok: boolean; note: string }> {
  const result = await run.catch((err: unknown) => ({
    ok: false as const,
    error: `Memory write failed: ${(err as Error).message}`,
  }));
  if (!result.ok) return { ok: false, note: result.error };
  return { ok: true, note: successNote };
}

export const addMemoryTool = tool({
  description:
    "Add to the user's persistent memory. Call when the user states a preference, a durable fact, " +
    "or asks to remember something ('remember that…', 'I always…', 'my project is…'). " +
    "The line is appended to the memory log; nothing already stored is changed.",
  inputSchema: z.object({
    content: z
      .string()
      .describe("What to remember about the user — one fact, in one line."),
  }),
  contextSchema: portraitContextSchema,
  execute: async ({ content }, { context }: ExecuteOptions) => {
    const userId = getUserId(context);
    return report(
      addMemoryNote(userId, content),
      "Saved to memory. It will be visible from your next message onward.",
    );
  },
});

export const editMemoryTool = tool({
  description:
    "Correct something already in the user's memory. `oldText` must be an exact, unique quote " +
    "from the existing memory — quote the whole line if one word appears more than once. " +
    "The correction is recorded as a new entry; the original line stays in the log and the " +
    "newer entry supersedes it. To delete, pass an empty `newText`.",
  inputSchema: z.object({
    oldText: z
      .string()
      .describe("Exact text currently in the user's memory. Must match once."),
    newText: z
      .string()
      .describe("What it should say instead. Empty string deletes it."),
  }),
  contextSchema: portraitContextSchema,
  execute: async ({ oldText, newText }, { context }: ExecuteOptions) => {
    const userId = getUserId(context);
    return report(
      editMemoryNote(userId, oldText, newText),
      "Memory updated. The correction applies from your next message onward.",
    );
  },
});

/**
 * Kept so conversations that already know this tool keep working. Deleting is
 * an edit with an empty replacement, and it is a tombstone append — the old
 * text is superseded, not erased.
 */
export const deleteMemoryTool = tool({
  description:
    "Remove something from the user's persistent memory. Call when the user asks to forget " +
    "('forget that…', 'I no longer…'). `oldText` must be an exact, unique quote from the " +
    "existing memory. The entry is superseded by a removal note.",
  inputSchema: z.object({
    oldText: z
      .string()
      .describe("Exact text currently in the user's memory. Must match once."),
  }),
  contextSchema: portraitContextSchema,
  execute: async ({ oldText }, { context }: ExecuteOptions) => {
    const userId = getUserId(context);
    return report(
      deleteMemoryNote(userId, oldText),
      "Removed from memory. It applies from your next message onward.",
    );
  },
});
