import { readdirSync } from 'node:fs'

const siteUrl = 'https://sioralabs.com'

const CHANGE_FREQUENCY_OVERRIDES = {
  '/terms': 'yearly',
  '/privacy': 'yearly',
  '/refund': 'yearly',
  '/contact': 'monthly',
}

const PRIORITY_OVERRIDES = {
  '': '1.0',
  '/about': '0.9',
  '/pricing': '0.8',
  '/blog': '0.8',
  '/apps': '0.7',
  '/skills': '0.6',
  '/contact': '0.4',
  '/terms': '0.3',
  '/privacy': '0.3',
  '/refund': '0.3',
}

const routes = []
function walk(dir, prefix = '') {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isFile() && entry.name === 'index.html') routes.push(prefix)
    else if (entry.isDirectory()) walk(`${dir}/${entry.name}`, `${prefix}/${entry.name}`)
  }
}
walk('dist/client')
const paths = routes
  .map((r) => r.replace(/^\/(index|api)/, '').replace(/\/index$/, ''))
  .filter((p) => p !== '/api' && p !== '/_shell')

const urls = paths
  .map((path) => {
    const loc = path === '' ? `${siteUrl}/` : `${siteUrl}${path}/`
    const lastmod = new Date().toISOString().slice(0, 10)
    return [
      '  <url>',
      `    <loc>${loc}</loc>`,
      `    <lastmod>${lastmod}</lastmod>`,
      `    <changefreq>${CHANGE_FREQUENCY_OVERRIDES[path] ?? 'monthly'}</changefreq>`,
      `    <priority>${PRIORITY_OVERRIDES[path] ?? '0.5'}</priority>`,
      '  </url>',
    ].join('\n')
  })
  .sort()

const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`

const { writeFile } = await import('node:fs/promises')
await writeFile('dist/client/sitemap.xml', xml)
console.log(`[sitemap] wrote ${urls.length} urls`)
