import { site } from './seo'

/**
 * Absolute canonical URL for a route path.
 *
 * Trailing-slash policy matches what the build emits: `autoSubfolderIndex`
 * writes `dist/client/<path>/index.html`, so the served URL is `<path>/`.
 * Root is a bare `/`. Canonicals that disagree with the served form are
 * themselves a duplicate signal, so this is deliberately not configurable.
 */
export function canonicalUrl(path: string): string {
  const clean = path.replace(/\/+$/, '')
  return clean === '' ? `${site.url}/` : `${site.url}${clean}/`
}

type PageHeadInput = {
  /** Route path, e.g. `/pricing` or `/blog/my-post`. */
  path: string
  title: string
  description?: string
  /** Set for pages that must not be indexed (app shell, auth, admin). */
  noindex?: boolean
}

/**
 * The per-page `head()` payload.
 *
 * The root route supplies site-wide defaults (icons, theme, twitter card); this
 * supplies the things that are per-page and were previously inherited wrongly:
 * `title`, `og:url`, and `rel=canonical`. Leaving `og:url` to the root meant
 * every page declared the homepage as its own URL.
 */
export function pageHead({ path, title, description, noindex }: PageHeadInput) {
  const url = canonicalUrl(path)
  const desc = description ?? site.description

  return {
    meta: [
      { title },
      { name: 'description', content: desc },
      ...(noindex ? [{ name: 'robots', content: 'noindex, follow' }] : []),
      { property: 'og:title', content: title },
      { property: 'og:description', content: desc },
      { property: 'og:url', content: url },
      { name: 'twitter:title', content: title },
      { name: 'twitter:description', content: desc },
    ],
    links: [{ rel: 'canonical', href: url }],
  }
}

/** Head payload for a route that must never appear in search results. */
export function noindexHead(path: string, title: string) {
  return pageHead({ path, title, noindex: true })
}
