/**
 * Sandbox container DO — Sandbox SDK 1.0 (durable_object scheduling policy).
 *
 * One DO per threadId. It starts its own container, runs commands via
 * `container.exec()`, reads/writes files via `Files`, and mounts the user's R2
 * upload prefix via `S3Mount`. The chat tools reach this through
 * `SandboxSession` (`session.ts`), which calls these RPC methods.
 *
 * Ported from siora-chat `workers/sandbox/src/index.ts`, rewritten for the
 * 1.0 API: no `getSandbox()`, no WebSocket dispatch — the class owns the
 * container directly and the Worker calls these methods on the stub.
 */
import { DurableObject } from 'cloudflare:workers'
import { Files, S3Mount } from '@cloudflare/sandbox'
import type { AppBindings } from '#/lib/bindings'
import {
  INACTIVITY_TIMEOUT_MS,
  COMMAND_TIMEOUT_SEC,
  INSTANCE,
  MAX_FILE_SIZE,
} from './config'
import { getSkill, isValidSkillId, skillZipKey } from '#/lib/skills/catalog'

const BINARY_EXTENSIONS = new Set([
  'pdf', 'png', 'jpg', 'jpeg', 'gif', 'svg', 'webp', 'bmp', 'tiff', 'ico',
  'zip', 'exe', 'bin', 'mp3', 'mp4', 'mov', 'avi', 'wav', 'ogg', 'flac',
  'm4a', 'webm', 'mkv', 'rar', '7z', 'tar', 'gz',
  'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx',
])

const CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  json: 'application/json',
  txt: 'text/plain; charset=utf-8',
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'application/javascript',
  ts: 'application/typescript',
  md: 'text/markdown; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
  xml: 'application/xml; charset=utf-8',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

function validatePath(path: string): boolean {
  if (path.includes('..')) return false
  if (path.startsWith('/') && !path.startsWith('/home/') && !path.startsWith('/workspace/')) return false
  return true
}

function getExt(filename: string): string {
  return filename.split('.').pop()?.toLowerCase() ?? ''
}

export type SandboxRpcResult = Record<string, unknown>

export class Sandbox extends DurableObject<AppBindings> {
  private readonly files: Files
  private readonly mounts: S3Mount
  private setup: Promise<void> | null = null

  constructor(ctx: DurableObjectState, env: AppBindings) {
    super(ctx, env)
    const container = ctx.container
    if (!container) throw new Error('The container binding is not configured')
    // ctx.container stays the same object while the Durable Object runs.
    this.files = new Files(container)
    const s3Gateway = (ctx.exports as Record<string, unknown>).S3Gateway
    this.mounts = new S3Mount(container, s3Gateway as never)

    // A restarted Durable Object sets the timeout again.
    if (container.running) {
      void ctx.blockConcurrencyWhile(() =>
        container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS),
      )
    }
  }

  private get container(): Container {
    const container = this.ctx.container
    if (!container) throw new Error('The container binding is not configured')
    return container
  }

  private ensureRunning(): Promise<void> {
    if (this.setup === null || !this.container.running) {
      this.setup = this.startContainer().catch((error) => {
        this.setup = null
        throw error
      })
    }
    return this.setup
  }

  private async startContainer(): Promise<void> {
    const newContainer = !this.container.running

    if (newContainer) {
      this.container.start({
        image: this.container.images.sandbox,
        instance: INSTANCE,
        enableInternet: true,
      })
    }

    try {
      await this.container.setInactivityTimeout(INACTIVITY_TIMEOUT_MS)
    } catch (error) {
      await this.container.destroy()
      throw error
    }
  }

  private decode(bytes: ArrayBuffer): string {
    return new TextDecoder().decode(bytes)
  }

  private async run(command: string): Promise<{ output: string; error: string; exitCode: number }> {
    await this.ensureRunning()
    const process = await this.container.exec(
      ['timeout', `--kill-after=5`, String(COMMAND_TIMEOUT_SEC), 'bash', '-c', command],
      { cwd: '/workspace', stderr: 'pipe', stdout: 'pipe' },
    )
    const result = await process.output()
    return {
      output: this.decode(result.stdout),
      error: this.decode(result.stderr),
      exitCode: result.exitCode,
    }
  }

  // ── RPC methods (called by SandboxSession) ───────────────────────────────

  /** R2 mount lives per user+thread; the session sends userId+threadId. */
  async init({ userId, threadId }: { userId: string; threadId: string }): Promise<SandboxRpcResult> {
    await this.ensureRunning()
    const mountPath = '/workspace/uploads'
    const keyPrefix = `${userId}/${threadId}`

    // The R2 mount is an enhancement, not a prerequisite. Without credentials
    // (local dev, or a worker missing the R2 secrets) the sandbox is still
    // fully usable for bash + files — the mount just silently degrades to
    // "no uploads visible". Never let a mount failure block a tool call.
    let mounted = false
    const creds = {
      accessKeyId: this.env.R2_ACCESS_KEY_ID,
      secretAccessKey: this.env.R2_SECRET_ACCESS_KEY,
    }
    if (this.env.R2_ACCOUNT_ID && creds.accessKeyId && creds.secretAccessKey) {
      try {
        await this.mounts.mount({
          mountPath,
          source: {
            type: 's3',
            endpoint: `https://${this.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
            region: 'auto',
            bucket: this.env.R2_BUCKET_NAME ?? 'siora-chat-bucket',
            credentials: {
              type: 'static',
              accessKeyId: creds.accessKeyId as string,
              secretAccessKey: creds.secretAccessKey as string,
            },
          },
          keyPrefix,
          access: 'read-only',
        })
        mounted = true
      } catch (e: unknown) {
        // Reconnect (already mounted) is fine; anything else degrades gracefully.
        const msg = e instanceof Error ? e.message : String(e)
        mounted = /conflict|already/i.test(msg)
        if (!mounted) console.warn(`[sandbox] R2 mount skipped: ${msg}`)
      }
    }

    await this.files.mkdir('/workspace', { recursive: true })

    // Manifest of the user's uploaded files (only when mounted).
    const files: { filename: string; size: number; path: string }[] = []
    if (mounted) {
      const r2Prefix = `${keyPrefix}/`
      const objects = await this.env.R2?.list({ prefix: r2Prefix })
      if (objects) {
        for (const obj of objects.objects) {
          files.push({
            filename: obj.key.slice(r2Prefix.length),
            size: obj.size,
            path: `${mountPath}/${obj.key.slice(r2Prefix.length)}`,
          })
        }
      }
    }

    return {
      success: true,
      files,
      mountPath,
      mounted,
      message: mounted
        ? `R2 mounted readonly at ${mountPath} — cp to /workspace/ before editing`
        : 'Sandbox ready (R2 mount unavailable)',
    }
  }

  async bash({ command }: { command: string }): Promise<SandboxRpcResult> {
    const result = await this.run(`cd /workspace 2>/dev/null; ${command}`)
    return result
  }

  async createFile({ path, content }: { path: string; content: string }): Promise<SandboxRpcResult> {
    if (!validatePath(path)) return { error: 'Invalid path: traversal not allowed' }
    await this.ensureRunning()
    const dir = path.split('/').slice(0, -1).join('/')
    if (dir) await this.files.mkdir(dir, { recursive: true })
    await this.files.writeFile(path, content)
    return { success: true, message: `File created at ${path}` }
  }

  async strReplace({ path, target, replacement }: { path: string; target: string; replacement: string }): Promise<SandboxRpcResult> {
    await this.ensureRunning()
    let content: string
    try {
      content = await (await this.files.readFile(path)).text()
    } catch {
      return { error: 'File not found' }
    }
    if (!content.includes(target)) return { error: 'Target string not found in file' }
    const occurrences = content.split(target).length - 1
    if (occurrences > 1) return { error: `Target found ${occurrences} times — must be unique` }
    await this.files.writeFile(path, content.replace(target, replacement))
    return { success: true, message: `Replaced in ${path}` }
  }

  async view({ path, startLine, endLine }: { path: string; startLine?: number; endLine?: number }): Promise<SandboxRpcResult> {
    await this.ensureRunning()
    if (path.endsWith('/')) {
      const ls = await this.run(`ls -la ${path}`)
      return { content: ls.output }
    }
    const ext = getExt(path)
    if (BINARY_EXTENSIONS.has(ext)) {
      return { error: `Cannot view binary file (.${ext}). Use present_files to upload it.` }
    }
    let content: string
    try {
      content = await (await this.files.readFile(path)).text()
    } catch {
      return { error: 'File not found' }
    }
    if (startLine !== undefined && endLine !== undefined) {
      const start = Math.max(0, Number(startLine) - 1)
      const end = Number(endLine)
      if (!Number.isNaN(start) && !Number.isNaN(end)) {
        content = content.split('\n').slice(start, end).join('\n')
      }
    }
    return { content }
  }

  async presentFiles({ path, userId, threadId }: { path: string; userId: string; threadId: string }): Promise<SandboxRpcResult> {
    if (!validatePath(path)) return { error: 'Invalid path: traversal not allowed' }
    await this.ensureRunning()
    const filename = path.split('/').pop() ?? 'file'
    const ext = getExt(filename)
    const isBinary = BINARY_EXTENSIONS.has(ext)
    const contentType = CONTENT_TYPES[ext] ?? 'application/octet-stream'

    let bytes: Uint8Array
    try {
      if (isBinary) {
        bytes = new Uint8Array(await (await this.files.readFile(path)).arrayBuffer())
      } else {
        bytes = new TextEncoder().encode(await (await this.files.readFile(path)).text())
      }
    } catch {
      return { error: 'File not found' }
    }

    if (bytes.byteLength > MAX_FILE_SIZE) {
      return { error: `File exceeds 50MB limit (${(bytes.byteLength / 1024 / 1024).toFixed(1)}MB)` }
    }

    // Unique key keeps objects immutable (1-year edge cache).
    const uniqueName = `${crypto.randomUUID()}-${filename}`
    const key = `${userId}/${threadId}/${uniqueName}`

    await this.env.R2?.put(key, bytes, { httpMetadata: { contentType } })

    const publicUrl = `${this.env.R2_PUBLIC_URL ?? 'https://api.sioralabs.com'}/${key}`
    return { success: true, url: publicUrl, filename, key, sizeBytes: bytes.byteLength }
  }

  /**
   * Load one skill's folder into the container. Downloads its zip from R2,
   * unzips it into `/workspace/.skills/<skillId>/`, and returns SKILL.md.
   * Session-cached on the container filesystem (survives DO sleep, unlike an
   * in-memory flag) — the marker is the extracted `SKILL.md` itself.
   */
  async loadSkill({ skillId }: { skillId: string }): Promise<SandboxRpcResult> {
    if (!isValidSkillId(skillId)) return { error: `Invalid skillId: ${skillId}` }

    await this.ensureRunning()
    const skillDir = `/workspace/.skills/${skillId}`
    const skillMdPath = `${skillDir}/SKILL.md`

    // Cached already on disk? Return it without touching R2.
    try {
      await this.files.stat(skillMdPath)
      const skillMd = await (await this.files.readFile(skillMdPath)).text()
      return { success: true, skillId, skillMd, loadedPath: skillDir, cached: true }
    } catch {
      // not yet loaded — fall through
    }

    const skill = getSkill(skillId)
    if (!skill) return { error: `Unknown skillId: ${skillId}` }

    const key = skillZipKey(skill)
    const object = await this.env.R2?.get(key)
    if (!object) return { error: `Skill '${skillId}' is not seeded in R2` }
    const bytes = new Uint8Array(await object.arrayBuffer())
    await this.files.writeFile(`/tmp/${skillId}.zip`, bytes)

    const extract = await this.run(
      `mkdir -p ${skillDir} && cd /tmp && python3 -m zipfile -e ${skillId}.zip ${skillDir}`,
    )
    if (extract.exitCode !== 0) {
      return { error: `Unzip failed: ${extract.error || extract.output}` }
    }

    try {
      const skillMd = await (await this.files.readFile(skillMdPath)).text()
      return { success: true, skillId, skillMd, loadedPath: skillDir, cached: false }
    } catch {
      return { error: `Skill '${skillId}' has no SKILL.md after extraction` }
    }
  }
}