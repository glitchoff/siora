import { tool } from "ai";
import { z } from "zod";
import { editPortrait } from "./edit-portrait";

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
 * Run an edit in the background (fire-and-forget) so the model never waits on
 * memory writes.
 */
function schedulePortraitEdit(userId: string, instruction: string): void {
  void editPortrait(userId, instruction).catch((err) => {
    console.error("background portrait edit error", err);
  });
}

export const addMemoryTool = tool({
  description:
    "Add to the user's persistent portrait. Call when the user states a preference, a durable fact, " +
    "or asks to remember something ('remember that…', 'I always…', 'my project is…'). The request is " +
    "merged into the fixed-size portrait in the background; duplicative or covered content is skipped automatically.",
  inputSchema: z.object({
    content: z
      .string()
      .describe("What to remember about the user — a preference, fact, or context."),
  }),
  contextSchema: portraitContextSchema,
  execute: async ({ content }, { context }: ExecuteOptions) => {
    const userId = getUserId(context);
    schedulePortraitEdit(userId, `Remember: ${content}`);
    return {
      ok: true,
      note: "Memory will be saved.",
    };
  },
});

export const deleteMemoryTool = tool({
  description:
    "Remove from the user's persistent portrait. Call when the user asks to forget something " +
    "('forget that…', 'I no longer…'). Matching portrait lines are removed in the background; " +
    "if nothing matches, the portrait is unchanged.",
  inputSchema: z.object({
    topic: z.string().describe("What to forget about the user."),
  }),
  contextSchema: portraitContextSchema,
  execute: async ({ topic }, { context }: ExecuteOptions) => {
    const userId = getUserId(context);
    schedulePortraitEdit(userId, `Forget: ${topic}`);
    return {
      ok: true,
      note: "Memory will be updated.",
    };
  },
});