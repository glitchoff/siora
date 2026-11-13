/**
 * `.wasm` imports resolve to a pre-compiled `WebAssembly.Module`.
 *
 * Wrangler bundles `.wasm` / `.wasm?module` as a `WebAssembly.Module` by
 * default, and `@cloudflare/vite-plugin` inherits that rule. This overrides
 * `vite/client`'s asset-URL typing (`string`), which is the browser assumption
 * and is wrong for the Worker.
 *
 * See `.memory/guide/code-mode.md` for why this matters: workerd forbids
 * compiling WASM *at runtime*, but instantiating an already-compiled module
 * that was bundled at upload time is the supported path.
 */
declare module '*.wasm' {
  const wasmModule: WebAssembly.Module
  export default wasmModule
}
