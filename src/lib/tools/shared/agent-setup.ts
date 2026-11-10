/**
 * `sandbox_setup` — the tool form of the agent pre-flight.
 *
 * The real work lives in `#/lib/sandbox/agent-setup` and is called by
 * `prepareChatRequest` **before the model's first tool call**, so correctness
 * never depends on the model choosing to ask. This tool stays so the model can
 * re-check or report the state, and because an async generator tool streams its
 * yields to the UI as preliminary results — the visible "warming → installing →
 * ready" comes from here.
 */
import { tool } from 'ai'
import { z } from 'zod'
import type { SandboxSession } from '#/lib/sandbox/session'
import { provisionAgentSandbox } from '#/lib/sandbox/agent-setup'

/** Same context contract as the sandbox tools it drives. */
const sandboxContextSchema = z.object({
  sandboxSession: z.custom<SandboxSession>().optional(),
  userId: z.string().nullable().optional(),
  threadId: z.string().nullable().optional(),
  enabledSkills: z.custom<unknown[]>().optional(),
})

type ExecuteOptions = { context?: unknown }

export const sandboxSetupTool = tool({
  description:
    'Prepare the sandbox for this agent. It has normally already run before ' +
    'your first command, so call it only to re-check or to report setup state. ' +
    'Runs once per thread and is skipped on later turns when nothing changed.',
  inputSchema: z.object({
    agentId: z.string().describe('The agent/mode id whose setup to apply, e.g. "prototype-deployer".'),
    setup: z
      .object({
        npm: z.array(z.string()).optional(),
        pip: z.array(z.string()).optional(),
        apt: z.array(z.string()).optional(),
        skills: z.array(z.string()).optional(),
      })
      .describe('The setup spec declared by the agent config.'),
  }),
  contextSchema: sandboxContextSchema,
  execute: async function* ({ agentId, setup }, { context }: ExecuteOptions) {
    const ctx = context as { sandboxSession?: SandboxSession; threadId?: string | null } | undefined
    const session = ctx?.sandboxSession
    if (!session) throw new Error('[sandbox_setup] No sandbox session in context.')

    yield* provisionAgentSandbox(session, agentId, setup ?? {}, ctx?.threadId ?? null)
  },
})
