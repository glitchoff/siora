/**
 * Shared source-of-truth for the two catalogue scripts.
 *
 * `probe-mcp.ts` and `build-catalogue.ts` both need the list of entries to probe
 * and to generate. Neither can read the generated catalogue for this: the
 * generator produces it, and the generated file asserts invariants at load, so
 * importing it before a probe exists is a chicken-and-egg trap.
 *
 * So both read the reference catalogue directly, apply the same filters, and the
 * generated output stays committed.
 */

import referenceCatalog from './reference-catalog.json' with { type: 'json' }

/**
 * The reference catalogue, vendored into this repo as JSON.
 *
 * It used to be imported from a sibling checkout (`../../siora-chat/lib/catalog`).
 * That path only exists on the machine that has the old project cloned next to
 * this one, so CI failed with TS2307 on every push — the module simply is not
 * there on a runner. A relative path out of the repository is not a dependency,
 * it is an assumption about someone's disk.
 *
 * The data is a snapshot: these scripts regenerate the catalogue deliberately,
 * not continuously, so a frozen copy is the right shape. Refresh it by copying
 * `CATALOG` out of siora-chat when that list changes.
 */
export interface CatalogField {
  label: string
  placeholder: string
  headerName: string
  hintText?: string
  hintUrl?: string
  steps?: string[]
}

export interface ReferenceItem {
  name: string
  category: string
  url: string
  auth: 'oauth' | 'apikey' | 'open'
  maintainer: string
  maintainerUrl: string
  description: string
  icon?: string
  fields?: CatalogField[]
}

const REFERENCE = referenceCatalog as ReferenceItem[]

/** Entries deliberately not carried over. */
export const EXCLUDED = new Set(['tavily', 'spotify', 'shopify'])

/**
 * Corrections to the reference catalogue, from probing plus vendor docs.
 *
 * The dominant pattern is a systemic one, not a set of unrelated breakages: the
 * SSE transport was deprecated and vendors migrated `/sse` -> `/mcp`. Monday.com
 * documents this explicitly ("SSE is deprecated ... use Streamable HTTP at
 * https://mcp.monday.com/mcp only"), and Cloudflare keeps `/sse` only as an alias
 * that no longer serves the SSE transport.
 */
export interface Override {
  url?: string
  name?: string
  description?: string
  auth?: 'oauth' | 'apikey' | 'open'
}

export const OVERRIDES: Record<string, Override> = {
  sentry: { url: 'https://mcp.sentry.dev/mcp' },
  'cloudflare-workers': { url: 'https://bindings.mcp.cloudflare.com/mcp' },
  'cloudflare-observability': { url: 'https://observability.mcp.cloudflare.com/mcp' },
  'monday-com': { url: 'https://mcp.monday.com/mcp' },
  twilio: {
    url: 'https://mcp.twilio.com/docs',
    auth: 'open',
    description: 'Read-only access to Twilio API docs and OpenAPI specs. No account needed.',
  },
  datadog: { url: 'https://mcp.datadoghq.com/v1/mcp' },
  // There is no official Mailchimp Marketing API MCP server. The only official
  // one is Transactional (Mandrill), so say so rather than implying otherwise.
  mailchimp: {
    name: 'Mailchimp Transactional',
    url: 'https://mandrillapp.com/mcp',
    auth: 'apikey',
    description: 'Transactional email (Mandrill) — send and track transactional messages.',
  },
  salesforce: { url: 'https://api.salesforce.com/platform/mcp/v1/platform/sobject-all' },
}


export function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * Transport is inferred from the URL suffix, which is legitimate: `/sse` is an
 * SSE endpoint, `/mcp` is Streamable HTTP. This is a *transport* inference only —
 * it says nothing about the protocol generation (D19).
 */
export function transport(url: string): 'streamable-http' | 'sse' {
  try {
    const { pathname } = new URL(url)
    if (pathname.endsWith('/sse')) return 'sse'
  } catch {
    /* fall through */
  }
  return 'streamable-http'
}

/**
 * Catalogue transport -> SDK transport. This is the D9 boundary mapping, and it
 * is not cosmetic: the SDK's `createMcpTransport` switches on exactly `'http'`
 * and `'sse'`, so passing our catalogue value straight through falls through to
 * "Unsupported or invalid transport configuration" for every non-SSE entry.
 */
export function sdkTransport(kind: 'streamable-http' | 'sse'): 'http' | 'sse' {
  return kind === 'sse' ? 'sse' : 'http'
}

export const SOURCE: ReadonlyArray<{
  id: string
  item: ReferenceItem
  url: string
  auth: 'oauth' | 'apikey' | 'open'
  name: string
  description: string
}> = REFERENCE.filter(item => !EXCLUDED.has(slug(item.name))).map(item => {
  const id = slug(item.name)
  const fix = OVERRIDES[id]
  return {
    id,
    item,
    url: fix?.url ?? item.url,
    auth: fix?.auth ?? item.auth,
    name: fix?.name ?? item.name,
    description: fix?.description ?? item.description,
  }
})

/**
 * Servers that are not in the siora-chat reference at all.
 *
 * Kept here rather than in the reference repo because they are this product's
 * needs: an agent that has to read a timeline cannot wait for an upstream list
 * to grow. Same shape as `SOURCE`, so the generator does not special-case them.
 */
export const EXTRAS: ReadonlyArray<{
  id: string
  item: Pick<ReferenceItem, 'category' | 'icon'> & {
    maintainer: string
    maintainerUrl: string
    fields?: ReferenceItem['fields']
  }
  url: string
  auth: 'oauth' | 'apikey' | 'open'
  name: string
  description: string
}> = [
  {
    id: 'nitter',
    item: {
      category: 'search',
      maintainer: 'teapawt',
      maintainerUrl: 'https://nitter.cf',
    },
    url: 'https://nitter.cf/mcp',
    auth: 'open',
    name: 'X reader (nitter)',
    description:
      'Read public X posts, profiles and replies without an X account or API key. A nitter instance (teapawt) — search is rate-limited, profile and post reads are not.',
  },
]
