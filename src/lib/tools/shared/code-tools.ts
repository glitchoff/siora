/**
 * Sandbox tools — 5 tools (sandbox_load_skills deferred).
 *
 * Ported from siora-chat `lib/tools/shared/code-sandbox.ts`, adapted to call the
 * `SandboxSession` (DO-RPC) instead of the WebSocket client, and to the Sandbox
 * SDK 1.0 container API.
 */
import { tool } from 'ai'
import { z } from 'zod'
import { getDb } from '#/db'
import { schema } from '#/db'
import { SandboxSession } from '#/lib/sandbox/session'
import { createLogger } from '#/lib/logger'
import { MAX_TOOL_OUTPUT_CHARS } from '#/lib/sandbox/config'
import { getSkill, skillMdKey, getEnabledDefault, type SkillDef } from '#/lib/skills/catalog'
import { rankSkills } from '#/lib/skills/ranker'

const slog = createLogger('sandbox')

export interface SandboxToolContext {
  sandboxSession?: SandboxSession
  userId?: string | null
  threadId?: string | null
  /** The user's enabled skills (full defs). Falls back to core defaults. */
  enabledSkills?: SkillDef[]
}

const sandboxContextSchema = z.object({
  sandboxSession: z.custom<SandboxSession>().optional(),
  userId: z.string().nullable().optional(),
  threadId: z.string().nullable().optional(),
  enabledSkills: z.custom<SkillDef[]>().optional(),
})

type ExecuteOptions = { context?: unknown }

function getSession(ctx: unknown): SandboxSession {
  const session = (ctx as SandboxToolContext | undefined)?.sandboxSession
  if (!session) {
    throw new Error(
      'No sandbox session in context. Ensure sandbox source is active and user is authenticated.',
    )
  }
  return session
}

function getCtx(ctx: unknown): SandboxToolContext {
  return (ctx as SandboxToolContext | undefined) ?? {}
}

/**
 * Truncates large tool output keeping the head and the tail (errors usually
 * land at the end of bash output), with a clear truncation marker in between.
 */
function truncateOutput(text: string, maxChars: number = MAX_TOOL_OUTPUT_CHARS): string {
  if (text.length <= maxChars) return text
  const headLen = Math.floor(maxChars * 0.7)
  const tailLen = maxChars - headLen
  const removed = text.length - maxChars
  return (
    `${text.slice(0, headLen)}\n\n… [output truncated: ` +
    `${removed.toLocaleString()} chars removed] …\n\n${text.slice(-tailLen)}`
  )
}

// ── Init guard — mount R2 exactly once per session ─────────────────────────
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

export const sandboxBashTool = tool({
  description:
    "Run any bash command inside an isolated Linux sandbox. " +
    "Use this to execute scripts, compile and run code, process data, or perform any shell operation. " +
    "Try installing dependencies with pip3, npm, or apt if needed — most common packages are pre-installed. " +
    "Returns stdout, stderr, and exitCode. Non-zero exitCode means failure — always check it. " +
    "Commands are capped at 60 seconds; a longer command is killed. " +
    "Output is capped at ~4k tokens — for long output, redirect to a file and page through it with sandbox_view. " +
    "Set background: true for work over ~30s that does not block your next step — " +
    "it returns a taskId immediately and the result arrives later as a task message.",
  inputSchema: z.object({
    command: z
      .string()
      .describe(
        "The bash command to run, e.g. 'python3 script.py' or 'pip install pandas && python3 analysis.py'",
      ),
    background: z
      .boolean()
      .optional()
      .describe(
        "Run detached and return a taskId immediately instead of waiting. Use for work " +
          "that will take longer than ~30 seconds and does not block your next step: builds, " +
          "test suites, scrapes of many URLs, long installs. Do NOT use it for quick commands, " +
          "or for work whose result you need to decide what to do next — waiting is simpler " +
          "and you get the output directly.",
      ),
  }),
  contextSchema: sandboxContextSchema,
  execute: async ({ command, background }, { context }: ExecuteOptions) => {
    const ctx = getCtx(context)
    const session = getSession(context)
    slog.info('sandboxBashTool:start', {
      threadId: ctx.threadId,
      cmd: command.slice(0, 120),
      background: !!background,
    })
    await ensureInit(session)

    if (background) {
      try {
        const started = await session.taskStart(command)
        if (started.error) throw new Error(started.error as string)
        slog.info('sandboxBashTool:task-started', {
          threadId: ctx.threadId,
          taskId: started.taskId,
        })
        return {
          taskId: started.taskId as string,
          status: 'running' as const,
          startedAt: started.startedAt as number,
          timeoutSec: started.timeoutSec as number,
          note:
            'Running in the background. You do NOT have its output yet — do not claim it ' +
            'succeeded or failed. Its result will arrive as a task message; use sandbox_task ' +
            'with action "status" to check on it sooner.',
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err)
        slog.error('sandboxBashTool:task-error', { threadId: ctx.threadId, msg })
        throw new Error(`[sandbox_bash] ${msg}`)
      }
    }

    try {
      const result = await session.bash(command)
      if (result.error && result.exitCode === undefined) throw new Error(result.error as string)
      const rawOutput = (result.output as string) ?? ''
      const output = truncateOutput(rawOutput)
      slog.info('sandboxBashTool:done', {
        threadId: ctx.threadId,
        exitCode: result.exitCode,
        outputLen: rawOutput.length,
        truncated: rawOutput.length > MAX_TOOL_OUTPUT_CHARS,
      })
      return {
        output,
        error: (result.error as string) ?? '',
        exitCode: (result.exitCode as number) ?? 0,
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      slog.error('sandboxBashTool:error', { threadId: ctx.threadId, msg })
      throw new Error(`[sandbox_bash] ${msg}`)
    }
  },
})

export const sandboxTaskTool = tool({
  description:
    "Manage background tasks started with sandbox_bash({ background: true }). " +
    "list — every task in this thread with id, label, status and elapsed time. " +
    "status — one task's status, exit code and log tail; use this when you need the " +
    "output now rather than waiting for the result message. " +
    "cancel — stop a running task, killing its whole process group.",
  inputSchema: z.object({
    action: z
      .enum(['list', 'status', 'cancel'])
      .describe(
        'list — all tasks in this thread. ' +
          'status — one task’s status, exit code and log tail. ' +
          'cancel — stop a running task and kill its process group.',
      ),
    taskId: z
      .string()
      .optional()
      .describe('Required for status and cancel. Omit for list.'),
  }),
  contextSchema: sandboxContextSchema,
  execute: async ({ action, taskId }, { context }: ExecuteOptions) => {
    const ctx = getCtx(context)
    const session = getSession(context)
    slog.info('sandboxTaskTool:start', { threadId: ctx.threadId, action, taskId })
    await ensureInit(session)

    if (action !== 'list' && !taskId) {
      throw new Error(`[sandbox_task] taskId is required for action "${action}"`)
    }

    try {
      if (action === 'list') {
        const res = await session.taskList()
        return res
      }
      if (action === 'status') {
        const res = await session.taskStatus(taskId as string)
        if (res.error) throw new Error(res.error as string)
        return { ...res, tail: truncateOutput((res.tail as string) ?? '') }
      }
      const res = await session.taskCancel(taskId as string)
      if (res.error) throw new Error(res.error as string)
      return res
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      slog.error('sandboxTaskTool:error', { threadId: ctx.threadId, action, taskId, msg })
      throw new Error(`[sandbox_task] ${msg}`)
    }
  },
})

export const sandboxCreateFileTool = tool({
  description:
    "Write a file at the given path inside the sandbox. " +
    "Parent directories are created automatically. " +
    "Use this to write source code, config files, data, or any text content. " +
    "IMPORTANT — you can only emit a limited number of tokens per response, so a large " +
    "single write WILL be cut off mid-JSON. Keep each write small (roughly <=100 lines). " +
    "For bigger files: write the first chunk with this tool, then extend the file with bash " +
    "appends (cat >> file <<'EOF' … EOF) or further small writes.",
  inputSchema: z.object({
    path: z.string().describe("Absolute path in the sandbox, e.g. '/workspace/app.py'"),
    content: z.string().describe('Full text content to write'),
  }),
  contextSchema: sandboxContextSchema,
  execute: async ({ path, content }, { context }: ExecuteOptions) => {
    const ctx = getCtx(context)
    const session = getSession(context)
    slog.info('sandboxCreateFileTool:start', { threadId: ctx.threadId, path, size: content.length })
    await ensureInit(session)
    try {
      const result = await session.createFile(path, content)
      if (result.error) throw new Error(result.error as string)
      slog.info('sandboxCreateFileTool:done', { threadId: ctx.threadId, path })
      return { success: true, message: (result.message as string) ?? `Written to ${path}` }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      slog.error('sandboxCreateFileTool:error', { threadId: ctx.threadId, path, msg })
      throw new Error(`[sandbox_create_file] ${msg}`)
    }
  },
})

export const sandboxStrReplaceTool = tool({
  description:
    "Surgically replace a unique string in an existing sandbox file. " +
    "The target must appear exactly once — make it more specific if not. " +
    "Prefer this over rewriting whole files for small edits. " +
    "You can only emit a limited number of tokens per response — keep each " +
    "replacement small and split large edits into sequential replacements.",
  inputSchema: z.object({
    path: z.string().describe('Path of the file to edit'),
    target: z.string().describe('Exact string to find — must appear exactly once in the file'),
    replacement: z.string().describe('String to replace it with'),
  }),
  contextSchema: sandboxContextSchema,
  execute: async ({ path, target, replacement }, { context }: ExecuteOptions) => {
    const ctx = getCtx(context)
    const session = getSession(context)
    slog.info('sandboxStrReplaceTool:start', { threadId: ctx.threadId, path, targetLen: target.length })
    await ensureInit(session)
    try {
      const result = await session.strReplace(path, target, replacement)
      if (result.error) throw new Error(result.error as string)
      slog.info('sandboxStrReplaceTool:done', { threadId: ctx.threadId, path })
      return { success: true, message: (result.message as string) ?? `Replaced in ${path}` }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      slog.error('sandboxStrReplaceTool:error', { threadId: ctx.threadId, path, msg })
      throw new Error(`[sandbox_str_replace] ${msg}`)
    }
  },
})

export const sandboxViewTool = tool({
  description:
    "Read a file's content or list a directory in the sandbox. " +
    "Append '/' to the path to list a directory. " +
    "Use startLine/endLine to read a slice of a large file. " +
    "Large reads are capped at ~4k tokens — use startLine/endLine to page through. " +
    "Binary files cannot be viewed — use sandbox_present_files instead.",
  inputSchema: z.object({
    path: z.string().describe("File path to read, or directory path ending with '/' to list"),
    startLine: z.number().int().positive().optional().describe('First line to return (1-indexed, inclusive)'),
    endLine: z.number().int().positive().optional().describe('Last line to return (1-indexed, inclusive)'),
  }),
  contextSchema: sandboxContextSchema,
  execute: async ({ path, startLine, endLine }, { context }: ExecuteOptions) => {
    const ctx = getCtx(context)
    const session = getSession(context)
    slog.info('sandboxViewTool:start', { threadId: ctx.threadId, path, startLine, endLine })
    await ensureInit(session)
    try {
      const result = await session.view(path, startLine, endLine)
      if (result.error) throw new Error(result.error as string)
      const rawContent = (result.content as string) ?? ''
      const content = truncateOutput(rawContent)
      slog.info('sandboxViewTool:done', {
        threadId: ctx.threadId,
        path,
        contentLen: rawContent.length,
        truncated: rawContent.length > MAX_TOOL_OUTPUT_CHARS,
      })
      return { content }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      slog.error('sandboxViewTool:error', { threadId: ctx.threadId, path, msg })
      throw new Error(`[sandbox_view] ${msg}`)
    }
  },
})

export const sandboxPresentFilesTool = tool({
  description:
    "Upload a file from the sandbox to cloud storage and return a public URL. " +
    "The file must already exist in the sandbox (created via bash or create_file). " +
    "Always call this for any output the user should download or view (CSV, PDF, image, zip, etc). " +
    "Present the returned URL to the user as a clickable link.",
  inputSchema: z.object({
    path: z.string().describe("Path to the file in the sandbox, e.g. '/workspace/report.pdf'"),
  }),
  contextSchema: sandboxContextSchema,
  execute: async ({ path }, { context }: ExecuteOptions) => {
    const ctx = getCtx(context)
    const session = getSession(context)
    slog.info('sandboxPresentFilesTool:start', { threadId: ctx.threadId, path })
    await ensureInit(session)
    try {
      const result = await session.presentFiles(path)
      if (result.error) throw new Error(result.error as string)

      const url = result.url as string
      const filename = result.filename as string
      const key = result.key as string
      const sizeBytes = (result.sizeBytes as number) ?? 0

      // Record in uploads table so the file appears in the user's files page.
      if (ctx.userId && ctx.threadId) {
        const db = await getDb()
        const ext = filename.split('.').pop()?.toLowerCase() ?? ''
        const mimeMap: Record<string, string> = {
          pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg',
          jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml',
          json: 'application/json', txt: 'text/plain', csv: 'text/csv',
          html: 'text/html', md: 'text/markdown', zip: 'application/zip',
          mp4: 'video/mp4', mp3: 'audio/mpeg',
          doc: 'application/msword',
          docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          ppt: 'application/vnd.ms-powerpoint',
          pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          xls: 'application/vnd.ms-excel',
          xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        }
        const fileType = mimeMap[ext] ?? 'application/octet-stream'
        await db.insert(schema.uploads).values({
          userId: ctx.userId,
          threadId: ctx.threadId,
          fileKey: key,
          fileUrl: url,
          fileName: filename,
          fileSize: sizeBytes,
          fileType,
        }).onConflictDoNothing()
      }

      slog.info('sandboxPresentFilesTool:done', { threadId: ctx.threadId, path, url, sizeBytes })
      return { url, filename, key, sizeBytes }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      slog.error('sandboxPresentFilesTool:error', { threadId: ctx.threadId, path, msg })
      throw new Error(`[sandbox_present_files] ${msg}`)
    }
  },
})

function resolveEnabledSkills(ctx: SandboxToolContext): SkillDef[] {
  return ctx.enabledSkills && ctx.enabledSkills.length > 0
    ? ctx.enabledSkills
    : getEnabledDefault().map((id) => getSkill(id)!).filter(Boolean)
}

export const sandboxSearchSkillTool = tool({
  description:
    "Find a skill to load. Skills are specialized instruction packs the model can load " +
    "for specific work (documents, design, data viz, writing style, teaching, planning). " +
    "Search when a task might need a skill — it ranks the user's enabled skills against " +
    "your query and returns the matching skillIds and their descriptions. " +
    "Then call sandbox_load_skill with the chosen skillId and follow its instructions.",
  inputSchema: z.object({
    query: z.string().describe(
      "What the user wants to do, e.g. 'make a slideshow', 'generate a PDF report', 'draw a chart'",
    ),
  }),
  contextSchema: sandboxContextSchema,
  execute: async ({ query }, { context }: ExecuteOptions) => {
    const ctx = getCtx(context)
    const enabled = resolveEnabledSkills(ctx)
    slog.info('sandboxSearchSkillTool:start', { threadId: ctx.threadId, query, enabled: enabled.length })
    const results = rankSkills(query, enabled).map((s) => ({
      skillId: s.skillId,
      description: s.description,
    }))
    return {
      query,
      count: results.length,
      results,
    }
  },
})

export const sandboxLoadSkillTool = tool({
  description:
    "Load a skill into the sandbox and get its instructions. Call this after " +
    "sandbox_search_skill picks a skillId. It returns the skill's SKILL.md to follow, " +
    "and extracts the skill's folder into /workspace/.skills/<skillId>/ so its scripts " +
    "and any reference files are runnable/readable with sandbox_bash and sandbox_view. " +
    "Every skill — including instruction-only packs — lands on disk the same way.",
  inputSchema: z.object({
    skillId: z.string().describe(
      "The skillId to load, e.g. 'pdf' or 'frontend-design' (from sandbox_search_skill)",
    ),
  }),
  contextSchema: sandboxContextSchema,
  execute: async ({ skillId }, { context }: ExecuteOptions) => {
    const ctx = getCtx(context)
    const skill = getSkill(skillId)
    if (!skill) throw new Error(`[sandbox_load_skill] Unknown skillId: ${skillId}`)

    const enabled = new Set(resolveEnabledSkills(ctx).map((s) => s.skillId))
    if (!enabled.has(skillId)) {
      throw new Error(
        `[sandbox_load_skill] Skill '${skillId}' is disabled. Call sandbox_search_skill to see enabled skills.`,
      )
    }

    const session = getSession(context)
    slog.info('sandboxLoadSkillTool:start', { threadId: ctx.threadId, skillId })
    await ensureInit(session)

    // Read the instructions (fast, from the R2 SKILL.md sidecar) and extract the
    // full folder into /workspace/.skills/<skillId>/ in parallel. All skills are
    // handled identically — the folder is always on disk so referenced files work.
    try {
      const { getBindings } = await import('#/lib/bindings')
      const [sidecar, loaded] = await Promise.all([
        (await getBindings()).R2?.get(skillMdKey(skill)).catch(() => undefined),
        session.loadSkill(skillId).catch(() => undefined),
      ])
      if (!loaded || loaded.error) {
        throw new Error(
          (loaded as { error?: string } | undefined)?.error ?? `Failed to load skill '${skillId}'`,
        )
      }
      const instructions =
        sidecar ? await sidecar.text() : (loaded.skillMd as string)
      slog.info('sandboxLoadSkillTool:done', {
        threadId: ctx.threadId,
        skillId,
        cached: loaded.cached,
      })
      return {
        skillId,
        mode: 'full',
        loadedPath: loaded.loadedPath,
        instructions,
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      slog.error('sandboxLoadSkillTool:error', { threadId: ctx.threadId, skillId, msg })
      throw new Error(`[sandbox_load_skill] ${msg}`)
    }
  },
})