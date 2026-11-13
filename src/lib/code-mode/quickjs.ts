/**
 * QuickJS runtime, loaded from a pre-compiled WASM module.
 *
 * **Why this file exists at all.** `.memory/guide/deferred.md` §2 recorded that
 * workerd "cannot compile WebAssembly at runtime" and concluded that in-process
 * interpreters were permanently ruled out. The first half is true. The
 * conclusion was wrong.
 *
 * The actual rule (Cloudflare docs, *WebAssembly in JavaScript*):
 *   "`WebAssembly.instantiate()` only supports pre-compiled modules."
 *
 * A `.wasm` imported through the bundler arrives as a `WebAssembly.Module`
 * that was compiled **at upload time**. Instantiating it at runtime is
 * supported, documented, and is what the Cloudflare Workers example for
 * `quickjs-emscripten` does. What is forbidden is compiling *bytes* at
 * runtime — `WebAssembly.instantiate(bytes)`, which is what every failed
 * attempt did.
 *
 * The default quickjs variants fetch their wasm bytes at runtime (`fetch` /
 * `fs.readFileSync`), which is the forbidden path. `newVariant` lets us pass
 * the module directly; Emscripten's `instantiateWasm` hook is checked before
 * any fetch.
 */
import { newQuickJSWASMModule, newVariant, RELEASE_SYNC } from 'quickjs-emscripten'
import wasmModule from '#/assets/quickjs-release-sync.wasm'

const variant = newVariant(RELEASE_SYNC, { wasmModule })

/**
 * The compiled QuickJS module factory. Instantiated **once per isolate** at
 * module scope — the docs are explicit that instantiation should happen at the
 * top level so it is not repeated per request.
 *
 * `import` of the module is itself side-effect-free; this promise resolves on
 * first use and is then cached by the runtime.
 */
let quickjsPromise: ReturnType<typeof newQuickJSWASMModule> | null = null

export function getQuickJS() {
  quickjsPromise ??= newQuickJSWASMModule(variant)
  return quickjsPromise
}

/** Resource bounds for one execution. Chosen to fail loudly, not to be tight. */
export interface SandboxLimits {
  /** Heap cap for the QuickJS runtime. */
  memoryLimitBytes: number
  /** Stack cap — bounds recursion before it takes the isolate down. */
  maxStackBytes: number
  /** Wall-clock cap, enforced by an interrupt handler. */
  timeoutMs: number
}

export const DEFAULT_LIMITS: SandboxLimits = {
  memoryLimitBytes: 64 * 1024 * 1024,
  maxStackBytes: 1024 * 1024,
  timeoutMs: 10_000,
}
