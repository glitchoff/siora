/**
 * Catalogue -> SDK transport mapping. See D9: this is a real boundary, not
 * cosmetic. `createMcpTransport` in the SDK switches on exactly `'http'` and
 * `'sse'`, so passing the catalogue's own value straight through falls through to
 * "Unsupported or invalid transport configuration" for every non-SSE entry.
 */

export type CatalogTransport = 'streamable-http' | 'sse'
export type RowTransport = 'http' | 'sse'

export function sdkTransport(kind: CatalogTransport): 'http' | 'sse' {
  return kind === 'sse' ? 'sse' : 'http'
}

/** DB row transport -> catalogue transport (the inverse of the D9 mapping). */
export function rowToCatalogTransport(kind: RowTransport): CatalogTransport {
  return kind === 'sse' ? 'sse' : 'streamable-http'
}
