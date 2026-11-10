/**
 * Runtime agent setup — provisions the shared sandbox for one agent.
 *
 * Exported from its own module rather than added to `code-tools.ts` so the
 * sandbox tool surface stays a stable, small list and this can be tested
 * without dragging the whole tool graph in.
 */
import { tool } from 'ai'
import { z } from 'zod'
import { SandboxSession } from '#/lib/sandbox/session'
import { createLogger } from '#/lib/logger'
import { MAX_TOOL_OUTPUT_CHARS } from '#/lib/sandbox/config'
import { getSkill, skillZipKey } from '#/lib/skills/catalog'

const slog = createLogger('sandbox-setup')

/** Same context contract as the sandbox tools it drives. */
const sandboxContextSchema = z.object({
  sandboxSession: z.custom<SandboxSession>().optional(),
  userId: z.string().nullable().optional(),
  threadId: z.string().nullable().optional(),
  enabledSkills: z.custom<unknown[]>().optional(),
})

type ExecuteOptions = { context?: unknown }

function getSession(ctx: unknown): SandboxSession {
  const session = (ctx as { sandboxSession?: SandboxSession } | undefined)?.sandboxSession
  if (!session) {
    throw new Error('[sandbox_setup] No sandbox session in context.')
  }
  return session
}

function getThreadId(ctx: unknown): string | null {
  return (ctx as { threadId?: string | null } | undefined)?.threadId ?? null
}

function truncateOutput(text: string, maxChars: number = MAX_TOOL_OUTPUT_CHARS): string {
  if (text.length <= maxChars) return text
  const headLen = Math.floor(maxChars * 0.7)
  return `${text.slice(0, headLen)}\n\n… [output truncated] …\n\n${text.slice(-(maxChars - headLen))}`
}

// ── Init guard — mirrors code-tools.ts; the WeakMap is per-module, so the
// session's own `init()` is idempotent on the DO side regardless.
const initMap = new WeakMap<SandboxSession, Promise<unknown>>()

async function ensureInit(session: SandboxSession): Promise<void> {
  if (!initMap.has(session)) {
    initMap.set(
      session,
      session.init().then((r) => {
        if (r.error) throw new Error(r.error as string)
        return r
      }),
    )
  }
  await initMap.get(session)!
}

export interface AgentSetupSpec {
  npm?: string[]
  pip?: string[]
  apt?: string[]
  skills?: string[]
}

/** Stable fingerprint of a setup spec — a change means re-provisioning. */
function setupFingerprint(spec: AgentSetupSpec): string {
  const norm = JSON.stringify({
    npm: [...(spec.npm ?? [])].sort(),
    pip: [...(spec.pip ?? [])].sort(),
    apt: [...(spec.apt ?? [])].sort(),
    skills: [...(spec.skills ?? [])].sort(),
  })
  // Small, dependency-free hash. Not security — just change detection.
  let h = 0
  for (let i = 0; i < norm.length; i++) h = (Math.imul(31, h) + norm.charCodeAt(i)) | 0
  return `${(h >>> 0).toString(36)}`
}

const SETUP_DIR = '/workspace/.setup'

function setupMarkerPath(agentId: string): string {
  return `${SETUP_DIR}/${agentId.replace(/[^a-z0-9-]/gi, '_')}.json`
}

export const sandboxSetupTool = tool({
  description:
    'Prepare the sandbox for this agent. Runs once per thread and is skipped on ' +
    'later turns. Call this before your first real command if the agent declares ' +
    'setup requirements; it is safe to call again — it checks the marker and ' +
    'returns immediately when nothing has changed.',
  inputSchema: z.object({
    agentId: z
      .string()
      .describe('The agent/mode id whose setup to apply, e.g. "deployer".'),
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
    const threadId = getThreadId(context)
    const session = getSession(context)
    const marker = setupMarkerPath(agentId)
    const fingerprint = setupFingerprint(setup ?? {})

    slog.info('sandboxSetupTool:start', { threadId, agentId, fingerprint })

    yield { phase: 'warming' as const, message: 'Starting sandbox' }
    await ensureInit(session)

    // Marker check — one cheap read. Same fingerprint means nothing to do.
    try {
      const existing = await session.view(marker)
      const raw = (existing.content as string) ?? ''
      if (raw && raw.includes(fingerprint)) {
        slog.info('sandboxSetupTool:cached', { threadId, agentId })
        yield {
          phase: 'ready' as const,
          message: 'Sandbox already set up for this agent',
          cached: true,
          agentId,
        }
        return
      }
    } catch {
      // No marker — first run in this thread. Expected.
    }

    const installed: string[] = []

    if (setup?.apt?.length) {
      yield { phase: 'installing' as const, message: `Installing ${setup.apt.join(', ')}` }
      const res = await session.bash(
        `apt-get update -qq && apt-get install -y --no-install-recommends ${setup.apt.join(' ')}`,
      )
      if (res.exitCode !== 0) {
        throw new Error(`[sandbox_setup] apt failed: ${truncateOutput((res.output as string) ?? '')}`)
      }
      installed.push(...setup.apt)
    }

    if (setup?.pip?.length) {
      yield { phase: 'installing' as const, message: `Installing ${setup.pip.join(', ')}` }
      const res = await session.bash(
        `pip3 install --no-cache-dir --break-system-packages ${setup.pip.join(' ')}`,
      )
      if (res.exitCode !== 0) {
        throw new Error(`[sandbox_setup] pip failed: ${truncateOutput((res.output as string) ?? '')}`)
      }
      installed.push(...setup.pip)
    }

    if (setup?.npm?.length) {
      yield { phase: 'installing' as const, message: `Installing ${setup.npm.join(', ')}` }
      const res = await session.bash(`npm install -g ${setup.npm.join(' ')}`)
      if (res.exitCode !== 0) {
        throw new Error(`[sandbox_setup] npm failed: ${truncateOutput((res.output as string) ?? '')}`)
      }
      installed.push(...setup.npm)
    }

    // Skills are seeded to R2, not installed here — verify rather than download,
    // so a missing seed is reported now instead of failing mid-task later.
    if (setup?.skills?.length) {
      yield { phase: 'checking' as const, message: `Checking ${setup.skills.length} skill(s)` }
      const { getBindings } = await import('#/lib/bindings')
      const r2 = (await getBindings()).R2
      const missing: string[] = []
      for (const skillId of setup.skills) {
        const skill = getSkill(skillId)
        if (!skill) {
          missing.push(`${skillId} (unknown in catalog)`)
          continue
        }
        const head = await r2?.head(skillZipKey(skill)).catch(() => null)
        if (!head) missing.push(skillId)
      }
      if (missing.length > 0) {
        throw new Error(
          `[sandbox_setup] Skill(s) not seeded: ${missing.join(', ')}. ` +
            'Run `pnpm seed:skills` (or `--skill <id>`) before using this agent.',
        )
      }
      installed.push(...setup.skills.map((s) => `skill:${s}`))
    }

    await session.bash(
      `mkdir -p ${SETUP_DIR} && printf '%s' '${JSON.stringify({ agentId, fingerprint, installed, at: new Date().toISOString() }).replace(/'/g, "'\\''")}' > ${marker}`,
    )

    slog.info('sandboxSetupTool:done', { threadId, agentId, installed })
    yield {
      phase: 'ready' as const,
      message: installed.length > 0 ? 'Sandbox ready' : 'Sandbox ready — nothing to install',
      cached: false,
      agentId,
      installed,
    }
  },
})
