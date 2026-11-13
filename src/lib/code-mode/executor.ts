/**
 * Code-mode executor — runs model-written JavaScript against our tool set.
 *
 * **Model:** the model writes one program. The program calls host tools as
 * ordinary async functions (`await tools.web_search({...})`). The program runs
 * in QuickJS inside this isolate; the tools run here too, on the host. There is
 * no RPC, no second Worker, no container, and no metered compute.
 *
 * **Why QuickJS and not something else.** workerd forbids compiling WASM *at
 * runtime*, which is what every previous attempt hit. It does not forbid
 * instantiating a module that was compiled at upload time — and a `.wasm`
 * import arrives as exactly that. See `./quickjs.ts`.
 *
 * **The async problem.** QuickJS is synchronous, our tools are not. Rather
 * than pull in the `asyncify` variant (a different, larger wasm build), host
 * tool calls return a promise inside the sandbox and we pump the job queue
 * ourselves: run pending jobs, if the program is still waiting on a host
 * promise, await that promise on the host, then pump again. This is the
 * standard `resolvePromise` + `executePendingJobs` pattern.
 *
 * **Handle hygiene is not optional.** QuickJS aborts on `JS_FreeRuntime` if any
 * GC object is still alive (`Assertion failed: list_empty(&rt->gc_obj_list)`).
 * Every handle created here is disposed on every path, including errors. A
 * leak does not degrade gracefully — it takes down the isolate mid-stream.
 */
import type { QuickJSContext, QuickJSHandle, QuickJSRuntime } from 'quickjs-emscripten'
import { getQuickJS, DEFAULT_LIMITS, type SandboxLimits } from './quickjs'

/** A tool the sandbox may call. Host-side; arguments and results cross as JSON. */
export type HostTool = (args: Record<string, unknown>) => Promise<unknown>

/**
 * The live tool store for one program execution.
 *
 * **A store, not a snapshot.** The sandbox reads it on every `tools.<name>`
 * access, so a tool registered *while the program is running* — an MCP connector
 * connected by `list_tools` — is callable on the very next line. Copying the map
 * at start is what made every connector tool "not a function" even though
 * inspection had just succeeded.
 *
 * **Request-scoped.** One store per `code_mode` invocation, discarded with it.
 * Nothing here survives the turn: a Durable Object holding this would keep the
 * isolate awake, and a module-level store would leak one user's connectors into
 * another's.
 */
export interface ToolStore {
  get(name: string): HostTool | undefined
  set(name: string, tool: HostTool): void
  has(name: string): boolean
  names(): string[]
}

/** Build a store over a plain record, so callers can keep mutating it. */
export function createToolStore(initial: Record<string, HostTool> = {}): ToolStore {
  const map = new Map<string, HostTool>(Object.entries(initial))
  return {
    get: (name) => map.get(name),
    set: (name, tool) => void map.set(name, tool),
    has: (name) => map.has(name),
    names: () => [...map.keys()],
  }
}

export interface ExecutorOptions {
  /** Live store — may grow while the program runs. */
  tools: ToolStore
  limits?: Partial<SandboxLimits>
  /** Console output captured from the program, in order. */
  onLog?: (line: string) => void
  /**
   * Register tools named in the program before it runs.
   *
   * Called with the `mcp_*` names the source mentions, so a connector can be
   * connected before the sandbox tries to call it. The sandbox resolves names
   * synchronously and cannot await a connect itself.
   */
  ensureTools?: (names: string[]) => Promise<void>
}

export interface ExecutionResult {
  ok: boolean
  /** The program's return value, JSON-cloned out of the sandbox. */
  result?: unknown
  logs: string[]
  error?: string
  /** How many host tool calls the program made. */
  toolCalls: number
  durationMs: number
  /**
   * One entry per host call, in the order the program made them.
   *
   * This is what makes a program inspectable: `toolCalls: 7` says a program
   * replaced seven round trips, but not *which* seven. The UI renders these as
   * the individual tool cards, so a code_mode turn is as legible as seven
   * direct calls would have been.
   *
   * Arguments are included, capped: a single call with a huge payload should
   * not make the trace larger than the answer it produced.
   */
  trace: ToolCallTrace[]
}

export interface ToolCallTrace {
  /** Queue position. Lets the UI sort back into invocation order. */
  id: number
  name: string
  /** Serialised arguments, truncated for display. */
  args: string
  ok: boolean
  durationMs: number
  /** Error message when the call failed. */
  error?: string
  /**
   * What the call returned, serialised and capped.
   *
   * Kept so each call can nest its own result on a sub-rail — "what did this
   * step produce?" is the question a trace exists to answer, and a name plus a
   * duration does not answer it.
   */
  result?: string
}

/** Cap on serialised arguments kept per call, in characters. */
const MAX_TRACE_ARGS = 2000

/** Cap on serialised result kept per call. Larger than args: results carry the answer. */
const MAX_TRACE_RESULT = 4000

function traceArgs(args: Record<string, unknown>): string {
  let text: string
  try {
    text = JSON.stringify(args ?? {})
  } catch {
    return '{…}'
  }
  return text.length > MAX_TRACE_ARGS
    ? `${text.slice(0, MAX_TRACE_ARGS)}… (${text.length} chars)`
    : text
}

function traceResult(value: unknown): string {
  let text: string
  try {
    text = typeof value === 'string' ? value : JSON.stringify(value ?? null)
  } catch {
    return '{…}'
  }
  if (typeof text !== 'string') return String(text)
  return text.length > MAX_TRACE_RESULT
    ? `${text.slice(0, MAX_TRACE_RESULT)}… (${text.length} chars)`
    : text
}

/**
 * Ceiling on host-tool round trips per program. Each one is a real network
 * call, so an unbounded loop in generated code is a billing hazard, not just a
 * slow request. The model is told this limit in the tool description.
 */
const MAX_TOOL_CALLS = 25

/** Ceiling on promise-pump iterations, so a livelock cannot spin forever. */
const MAX_PUMP_ITERATIONS = 500

export async function executeCode(
  code: string,
  opts: ExecutorOptions,
): Promise<ExecutionResult> {
  const started = Date.now()
  const limits: SandboxLimits = { ...DEFAULT_LIMITS, ...opts.limits }
  const logs: string[] = []
  const log = (line: string) => {
    logs.push(line)
    opts.onLog?.(line)
  }
  /** One entry per host call, in program order — the trace the UI renders. */
  const trace: ToolCallTrace[] = []

  // ── connect what the program names, before it runs ────────────────────
  //
  // MCP tools are not in the store until their connector is connected, and
  // connecting needs a network round trip. `__codeModeResolve` runs inside the
  // sandbox and cannot await, so a program that calls `tools.mcp_neon_*` needs
  // that connector registered BEFORE its first statement.
  //
  // Scanning the source is the only signal available at this point. It connects
  // exactly the connectors the program mentions, so a chat that never touches
  // MCP pays nothing. Anything inspected later is registered by the store itself.
  if (opts.ensureTools) {
    const mentioned = new Set<string>()
    for (const match of code.matchAll(/\bmcp_[a-z0-9][a-z0-9_-]*/gi)) {
      mentioned.add(match[0])
    }
    if (mentioned.size > 0) {
      try {
        await opts.ensureTools([...mentioned])
      } catch (err) {
        // A failed connect is not fatal: the program still runs, and the call
        // to the missing tool reports "not a function", which is the truth.
        log(`[mcp] connect before program failed: ${err instanceof Error ? err.message : String(err)}`)
      }
    }
  }

  let runtime: QuickJSRuntime | null = null
  let ctx: QuickJSContext | null = null
  const live = new Set<QuickJSHandle>()
  const track = (h: QuickJSHandle) => {
    live.add(h)
    return h
  }
  const dispose = (h: QuickJSHandle) => {
    if (live.delete(h)) h.dispose()
  }

  let toolCalls = 0

  try {
    const QuickJS = await getQuickJS()
    runtime = QuickJS.newRuntime()
    runtime.setMemoryLimit(limits.memoryLimitBytes)
    runtime.setMaxStackSize(limits.maxStackBytes)

    // Wall-clock guard. QuickJS calls this periodically while executing; a
    // `while (true)` in generated code must not pin the Durable Object awake.
    const deadline = started + limits.timeoutMs
    runtime.setInterruptHandler(() => Date.now() > deadline)

    ctx = runtime.newContext()

    // ── console capture ────────────────────────────────────────────────
    const consoleObj = track(ctx.newObject())
    for (const level of ['log', 'info', 'warn', 'error'] as const) {
      const fn = track(
        ctx.newFunction(`console.${level}`, (...argHandles) => {
          const parts = argHandles.map((a) => {
            try {
              return ctx!.dump(a)
            } catch {
              return '[unserializable]'
            }
          })
          log(parts.map((p) => (typeof p === 'string' ? p : JSON.stringify(p))).join(' '))
        }),
      )
      ctx.setProp(consoleObj, level, fn)
      dispose(fn)
    }
    ctx.setProp(ctx.global, 'console', consoleObj)
    dispose(consoleObj)

    // ── host tools ─────────────────────────────────────────────────────
    //
    // Each tool is a sandbox function returning a promise. The promise is
    // settled by the pump below, which awaits the real host implementation.
    //
    // The bridge object holds the resolution callbacks; it lives on the
    // *host*, so generated code cannot reach or forge it.
    type PendingCall = {
      id: number
      name: string
      args: Record<string, unknown>
      resolve: (h: QuickJSHandle) => void
      reject: (h: QuickJSHandle) => void
    }
    /**
     * Calls the program has queued but whose host implementation has not been
     * started. Drained as one batch per pump, so `Promise.all([a, b])` starts
     * `a` and `b` together.
     */
    const pending: PendingCall[] = []
    /** Calls already started on the host, awaiting their result. */
    const inFlight = new Set<Promise<void>>()
    let nextCallId = 1

    const toolsObj = track(ctx.newObject())

    /**
     * One sandbox function per name, created lazily.
     *
     * The host map can GROW while a program runs — `list_tools({ type: "mcp" })`
     * registers a connector's tools on inspection, and the program is expected
     * to call them in the same breath. Copying the map up front made every
     * connector tool "not a function" because it did not exist when the
     * program started.
     *
     * `tools.<name>` therefore resolves through a Proxy: any name the map has
     * NOW is callable, including ones added a moment ago. A name that is still
     * absent resolves to `undefined`, which the program sees as "not a
     * function" — the honest answer, because it really is not callable.
     */
    const fnCache = new Map<string, QuickJSHandle>()
    const makeFn = (name: string): QuickJSHandle => {
      const cached = fnCache.get(name)
      if (cached) return cached
      const fn = track(
        ctx!.newFunction(name, (argsHandle) => {
          // Build a deferred: `ctx.newPromise()` gives us the resolve/reject
          // pair plus the promise handle the program awaits.
          const deferred = ctx!.newPromise()
          let args: Record<string, unknown> = {}
          try {
            const dumped = ctx!.dump(argsHandle)
            if (dumped && typeof dumped === 'object' && !Array.isArray(dumped)) {
              args = dumped as Record<string, unknown>
            }
          } catch {
            // Non-JSON arguments are the model's error; the tool receives {}.
          }

          if (++toolCalls > MAX_TOOL_CALLS) {
            const err = ctx!.newString(
              `Tool call limit reached (${MAX_TOOL_CALLS}). Write a shorter program.`,
            )
            deferred.reject(err)
            dispose(err)
            return deferred.handle
          }

          pending.push({
            id: nextCallId++,
            name,
            args,
            resolve: (h) => {
              deferred.resolve(h)
              dispose(h)
            },
            reject: (h) => {
              deferred.reject(h)
              dispose(h)
            },
          })
          return deferred.handle
        }),
      )
      fnCache.set(name, fn)
      return fn
    }

    // Pre-create the functions for what exists now, so `Object.keys(tools)` and
    // `for (const k in tools)` in a program see a real surface. Anything added
    // later resolves through the proxy below.
    for (const name of opts.tools.names()) {
      ctx.setProp(toolsObj, name, makeFn(name))
    }

    // `tools` as a Proxy: unknown names resolve on demand against the LIVE map,
    // so a connector registered mid-program is callable immediately.
    const proxyCode = `
      (() => {
        const target = globalThis.__codeModeTools;
        return new Proxy(target, {
          get(t, prop) {
            if (typeof prop !== 'string') return t[prop];
            if (prop in t) return t[prop];
            const fn = globalThis.__codeModeResolve(prop);
            return fn === undefined ? undefined : fn;
          },
          has(t, prop) { return typeof prop === 'string' ? true : prop in t; },
          ownKeys(t) { return Reflect.ownKeys(t); },
        });
      })()
    `
    // `__codeModeResolve(name)` builds a sandbox function on first use.
    //
    // Synchronous by necessity — it runs inside the sandbox. Anything that needs
    // a network round trip (connecting an MCP server) must happen BEFORE the
    // program starts, which is why `ensureTools` is awaited above.
    ctx.setProp(
      ctx.global,
      '__codeModeResolve',
      track(
        ctx.newFunction('__codeModeResolve', (nameHandle) => {
          const name = ctx!.getString(nameHandle)
          if (!opts.tools.has(name)) return ctx!.undefined
          return makeFn(name)
        }),
      ),
    )
    ctx.setProp(ctx.global, '__codeModeTools', toolsObj)
    const proxied = ctx.evalCode(proxyCode)
    if (proxied.error) {
      const errHandle = proxied.error
      const message = describeError(ctx, errHandle)
      dispose(errHandle)
      return { ok: false, result: undefined, logs, error: message, toolCalls, durationMs: Date.now() - started, trace }
    }
    ctx.setProp(ctx.global, 'tools', track(proxied.value))

    // ── run the program ────────────────────────────────────────────────
    //
    // Wrapped in an async IIFE so the model can use top-level `await` and
    // `return`. `evalCode` returns a promise handle for it.
    const wrapped = `(async () => {\n${code}\n})()`
    const evalResult = ctx.evalCode(wrapped, 'code_mode.js')
    if (evalResult.error) {
      const errHandle = evalResult.error
      const message = describeError(ctx, errHandle)
      dispose(errHandle)
      return { ok: false, result: undefined, logs, error: message, toolCalls, durationMs: Date.now() - started, trace }
    }

    const programPromise = track(evalResult.value)

    // Pump: run microtasks, then start whatever host calls the program queued.
    //
    // Only the *queue* is drained per pass — which calls are in it is decided
    // entirely by the program's own control flow. `await a; await b` queues `b`
    // only after `a` settles (still serial), `Promise.all([a, b])` queues both
    // before any pump runs (parallel), and `if (c) await b` queues `b` only when
    // the branch is taken. The executor imposes no ordering of its own.
    let settled: QuickJSHandle | null = null
    for (let i = 0; i < MAX_PUMP_ITERATIONS; i++) {
      const jobs = runtime.executePendingJobs()
      if (jobs.error) {
        const message = describeError(ctx, jobs.error)
        dispose(jobs.error)
        return { ok: false, result: undefined, logs, error: message, toolCalls, durationMs: Date.now() - started, trace }
      }

      // ── start every queued call at once ───────────────────────────────
      //
      // This is the whole of the parallelism. QuickJS is synchronous, so a
      // program can only *queue* host calls; the host decides when they run.
      // Starting them one at a time and awaiting each to completion made
      // `Promise.all([slow, fast])` take slow + fast — the model was told
      // independent lookups run in parallel and they did not.
      //
      // Serial code is unaffected: its second call is not queued until the
      // first has settled, so each pass drains a batch of one.
      //
      // So: drain the queue, kicking off every implementation before awaiting
      // any of them. Settling the deferred happens in the `.then`, which also
      // means a fast call's program continuation is pumped as soon as it lands,
      // not when the slowest sibling finishes.
      const batch = pending.splice(0, pending.length)
      for (const call of batch) {
        const impl = opts.tools.get(call.name)
        if (!impl) {
          trace.push({
            id: call.id,
            name: call.name,
            args: traceArgs(call.args),
            ok: false,
            durationMs: 0,
            error: `Unknown tool: ${call.name}`,
          })
          const h = ctx.newString(`Unknown tool: ${call.name}`)
          call.reject(h)
          continue
        }
        const callStarted = Date.now()
        // `.then(onOk, onErr)` rather than try/catch around an await: the two
        // callbacks must run in the same microtask as the settlement, so the
        // sandbox sees the result before the next pump.
        const job = impl(call.args).then(
          (value) => {
            trace.push({
              // `call.id` is assigned when the program *queues* the call, so
              // the trace sorts back into invocation order even though entries
              // are appended on completion.
              id: call.id,
              name: call.name,
              args: traceArgs(call.args),
              ok: true,
              durationMs: Date.now() - callStarted,
              result: traceResult(value),
            })
            call.resolve(jsonToHandle(ctx!, value))
          },
          (err: unknown) => {
            const msg = err instanceof Error ? err.message : String(err)
            trace.push({
              id: call.id,
              name: call.name,
              args: traceArgs(call.args),
              ok: false,
              durationMs: Date.now() - callStarted,
              error: msg,
            })
            call.reject(ctx!.newString(msg))
          },
        )
        inFlight.add(job)
        void job.finally(() => inFlight.delete(job))
      }

      // Wait for the batch. `allSettled`, not `all`: one rejected call is the
      // program's business, not the executor's — it is rejected inside the
      // sandbox and caught there if the program catches it. Our callbacks above
      // already handle every rejection, so nothing escapes.
      if (inFlight.size > 0) {
        await Promise.allSettled([...inFlight])
      }
      // A host call may have queued more jobs.
      const after = runtime.executePendingJobs()
      if (after.error) {
        const message = describeError(ctx, after.error)
        dispose(after.error)
        return { ok: false, result: undefined, logs, error: message, toolCalls, durationMs: Date.now() - started, trace }
      }

      const state = ctx.getPromiseState(programPromise)
      if (state.type === 'fulfilled') {
        settled = state.value
        break
      }
      if (state.type === 'rejected') {
        const message = describeError(ctx, state.error)
        dispose(state.error)
        return { ok: false, result: undefined, logs, error: message, toolCalls, durationMs: Date.now() - started, trace }
      }
      // Still pending with nothing to service: one more pump, then give up.
      if (pending.length === 0 && inFlight.size === 0) {
        const again = runtime.executePendingJobs()
        if (again.error) dispose(again.error)
        if (ctx.getPromiseState(programPromise).type === 'pending') break
      }
    }

    if (!settled) {
      return {
        ok: false,
        result: undefined,
        logs,
        error: 'Program did not finish. Did it await something that never resolves?',
        toolCalls,
        durationMs: Date.now() - started,
        trace,
      }
    }

    const value = ctx.dump(settled)
    dispose(settled)
    return { ok: true, result: value, logs, error: undefined, toolCalls, durationMs: Date.now() - started, trace }
  } catch (err) {
    const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err)
    return { ok: false, result: undefined, logs, error: message, toolCalls, durationMs: Date.now() - started, trace }
  } finally {
    // Dispose in reverse creation order; QuickJS asserts if anything survives.
    for (const h of [...live].reverse()) {
      try {
        h.dispose()
      } catch {
        // Already disposed (e.g. via a deferred) — ignore.
      }
    }
    live.clear()
    try {
      ctx?.dispose()
    } catch {
      // A dirty context cannot always be freed; the runtime dispose below is
      // the one that must succeed.
    }
    try {
      runtime?.dispose()
    } catch (err) {
      // Never let teardown mask the real result.
      console.error('[code-mode] runtime dispose failed:', err)
    }
  }
}

/**
 * Turn a host value into a sandbox handle.
 *
 * Tools return real objects, so the promise must resolve to a real object —
 * a JSON *string* would make `r.results` undefined and every program written
 * against a tool's documented shape fail. The value crosses as JSON text (only
 * data moves between host and sandbox), but it is parsed *inside* the sandbox
 * so what the program receives is a plain JS value.
 */
function jsonToHandle(ctx: QuickJSContext, value: unknown): QuickJSHandle {
  const json = JSON.stringify(value ?? null)
  // `JSON.parse` on a literal is the cheapest way to build an arbitrary
  // object graph without recursing over handles by hand.
  const parsed = ctx.evalCode(`JSON.parse(${JSON.stringify(json)})`)
  if (parsed.error) {
    const errHandle = parsed.error
    errHandle.dispose()
    // Fall back to undefined rather than throwing across the boundary; the
    // program sees an empty result and its own code will surface the problem.
    return ctx.undefined
  }
  return parsed.value
}

/** Best-effort human-readable message from a QuickJS error handle. */
function describeError(ctx: QuickJSContext, handle: QuickJSHandle): string {
  try {
    const dumped = ctx.dump(handle)
    if (dumped && typeof dumped === 'object' && 'message' in dumped) {
      return String((dumped as { message: unknown }).message)
    }
    return typeof dumped === 'string' ? dumped : JSON.stringify(dumped)
  } catch {
    return 'Program failed with an unreadable error'
  }
}
