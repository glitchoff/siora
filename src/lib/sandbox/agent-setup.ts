/**
 * Runtime agent setup — the runner.
 *
 * One container per thread, shared by every agent in it, so an agent cannot get
 * its own sandbox. It gets setup *inside* the shared one, once per thread.
 *
 * **This runs before the model's first tool call**, not when the model decides
 * to ask for it. `prepareChatRequest` calls `provisionAgentSandbox` as a
 * pre-flight: an agent that declares `capabilities.setup` is provisioned before
 * it can run anything, so a missing package or an unseeded skill fails up front
 * instead of surfacing as a confusing mid-task error. The `sandbox_setup` tool
 * stays for the model to re-check, but correctness does not depend on it.
 */
import type { SandboxSession } from '#/lib/sandbox/session'
import { createLogger } from '#/lib/logger'
import { MAX_TOOL_OUTPUT_CHARS } from '#/lib/sandbox/config'
import { getSkill, skillZipKey } from '#/lib/skills/catalog'

const slog = createLogger('sandbox-setup')

export interface AgentSetupSpec {
  npm?: string[]
  pip?: string[]
  apt?: string[]
  skills?: string[]
}

export type SetupPhase =
  | { phase: 'warming'; message: string }
  | { phase: 'checking'; message: string }
  | { phase: 'installing'; message: string }
  | { phase: 'ready'; message: string; cached: boolean; agentId: string; installed?: string[] }

const SETUP_DIR = '/workspace/.setup'

export function setupMarkerPath(agentId: string): string {
  return `${SETUP_DIR}/${agentId.replace(/[^a-z0-9-]/gi, '_')}.json`
}

/** Stable fingerprint of a setup spec — a change means re-provisioning. */
export function setupFingerprint(spec: AgentSetupSpec): string {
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

function truncate(text: string, maxChars: number = MAX_TOOL_OUTPUT_CHARS): string {
  if (text.length <= maxChars) return text
  const headLen = Math.floor(maxChars * 0.7)
  return `${text.slice(0, headLen)}\n\n… [output truncated] …\n\n${text.slice(-(maxChars - headLen))}`
}

// Mirrors code-tools.ts. The WeakMap is per-module; `init()` is idempotent on
// the DO side, so a second call is cheap either way.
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

/**
 * Provision the shared sandbox for one agent. Yields progress so a caller can
 * stream it to the UI; the return value is the final state.
 *
 * Safe to call repeatedly: the marker holds a fingerprint of the spec, so an
 * unchanged agent returns `cached: true` after one cheap file read.
 */
export async function* provisionAgentSandbox(
  session: SandboxSession,
  agentId: string,
  setup: AgentSetupSpec,
  threadId?: string | null,
): AsyncGenerator<SetupPhase, SetupPhase> {
  const marker = setupMarkerPath(agentId)
  const fingerprint = setupFingerprint(setup)

  slog.info('provision:start', { threadId, agentId, fingerprint })

  yield { phase: 'warming', message: 'Starting sandbox' }
  await ensureInit(session)

  try {
    const existing = await session.view(marker)
    const raw = (existing.content as string) ?? ''
    if (raw && raw.includes(fingerprint)) {
      slog.info('provision:cached', { threadId, agentId })
      const done: SetupPhase = {
        phase: 'ready',
        message: 'Sandbox already set up for this agent',
        cached: true,
        agentId,
      }
      yield done
      return done
    }
  } catch {
    // No marker — first run in this thread. Expected.
  }

  const installed: string[] = []

  if (setup.apt?.length) {
    yield { phase: 'installing', message: `Installing ${setup.apt.join(', ')}` }
    const res = await session.bash(
      `apt-get update -qq && apt-get install -y --no-install-recommends ${setup.apt.join(' ')}`,
    )
    if (res.exitCode !== 0) {
      throw new Error(`[sandbox_setup] apt failed: ${truncate((res.output as string) ?? '')}`)
    }
    installed.push(...setup.apt)
  }

  if (setup.pip?.length) {
    yield { phase: 'installing', message: `Installing ${setup.pip.join(', ')}` }
    const res = await session.bash(
      `pip3 install --no-cache-dir --break-system-packages ${setup.pip.join(' ')}`,
    )
    if (res.exitCode !== 0) {
      throw new Error(`[sandbox_setup] pip failed: ${truncate((res.output as string) ?? '')}`)
    }
    installed.push(...setup.pip)
  }

  if (setup.npm?.length) {
    yield { phase: 'installing', message: `Installing ${setup.npm.join(', ')}` }
    const res = await session.bash(`npm install -g ${setup.npm.join(' ')}`)
    if (res.exitCode !== 0) {
      throw new Error(`[sandbox_setup] npm failed: ${truncate((res.output as string) ?? '')}`)
    }
    installed.push(...setup.npm)
  }

  // Skills are seeded to R2, not installed here — verify rather than download,
  // so a missing seed is reported now instead of failing mid-task later.
  if (setup.skills?.length) {
    yield { phase: 'checking', message: `Checking ${setup.skills.length} skill(s)` }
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
          'Run `pnpm seed:skills --agent <id>` before using this agent.',
      )
    }
    installed.push(...setup.skills.map((s) => `skill:${s}`))
  }

  const payload = JSON.stringify({ agentId, fingerprint, installed, at: new Date().toISOString() })
  await session.bash(
    `mkdir -p ${SETUP_DIR} && printf '%s' '${payload.replace(/'/g, "'\\''")}' > ${marker}`,
  )

  slog.info('provision:done', { threadId, agentId, installed })
  const done: SetupPhase = {
    phase: 'ready',
    message: installed.length > 0 ? 'Sandbox ready' : 'Sandbox ready — nothing to install',
    cached: false,
    agentId,
    installed,
  }
  yield done
  return done
}
