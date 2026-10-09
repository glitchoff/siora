import {
  siAirtable,
  siArxiv,
  siAsana,
  siAtlassian,
  siBox,
  siCloudflare,
  siCloudinary,
  siDatadog,
  siDiscord,
  siDropbox,
  siFigma,
  siGithub,
  siHuggingface,
  siHubspot,
  siIntercom,
  siLinear,
  siMailchimp,
  siNeon,
  siNetlify,
  siNotion,
  siPagerduty,
  siPaypal,
  siRender,
  siResend,
  siSentry,
  siShopify,
  siSpotify,
  siSquare,
  siStackoverflow,
  siStripe,
  siSupabase,
  siUpstash,
  siVercel,
  siWebflow,
  siWikipedia,
  siWix,
  siZapier,
  siGoogledrive,
  siExcalidraw,
} from 'simple-icons'

type BrandIcon = { path: string; hex: string }

/**
 * Catalogue slug -> brand icon.
 *
 * Every name below was checked against the installed `simple-icons` with
 * `Object.keys(require('simple-icons'))`. That check is not optional: this
 * package drops and renames brands between versions, and an import of a name
 * that no longer exists is a hard build error, not a `undefined` at runtime.
 *
 * A slug that is absent is therefore deliberate, not an oversight — those
 * connectors render the letter tile instead. Currently: salesforce, twilio,
 * google-workspace's Microsoft sibling entries, exa-search, and the rest of
 * the long tail.
 */
const BRAND: Record<string, BrandIcon> = {
  github: siGithub,
  notion: siNotion,
  figma: siFigma,
  linear: siLinear,
  stripe: siStripe,
  vercel: siVercel,
  supabase: siSupabase,
  'prisma-postgres': siSupabase,
  cloudflare: siCloudflare,
  'cloudflare-workers': siCloudflare,
  'cloudflare-observability': siCloudflare,
  dropbox: siDropbox,
  asana: siAsana,
  hubspot: siHubspot,
  datadog: siDatadog,
  sentry: siSentry,
  neon: siNeon,
  upstash: siUpstash,
  pagerduty: siPagerduty,
  resend: siResend,
  mailchimp: siMailchimp,
  airtable: siAirtable,
  shopify: siShopify,
  spotify: siSpotify,
  discord: siDiscord,
  box: siBox,
  atlassian: siAtlassian,
  intercom: siIntercom,
  square: siSquare,
  paypal: siPaypal,
  zapier: siZapier,
  webflow: siWebflow,
  wix: siWix,
  'google-workspace': siGoogledrive,
  arxiv: siArxiv,
  wikipedia: siWikipedia,
  'stack-overflow': siStackoverflow,
  'hugging-face': siHuggingface,
  excalidraw: siExcalidraw,
  cloudinary: siCloudinary,
  render: siRender,
  netlify: siNetlify,
}

function brandDataUri(slug: string): string | null {
  const icon = BRAND[slug]
  if (!icon?.path) return null
  return `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#${icon.hex}" d="${icon.path}"/></svg>`,
  )}`
}

type OgConnectorProps = {
  mark: string
  slug: string
  name: string
  title: string
  chips?: string[]
}

/** Per-connector OG card — brand tile left, connector name + what it unlocks. */
export function OgConnector({ mark, slug, name, title, chips = [] }: OgConnectorProps) {
  const brand = brandDataUri(slug)
  const initial = name.replace(/[^A-Za-z]/g, '').charAt(0).toUpperCase() || '?'

  return (
    <div
      tw="relative flex h-full w-full text-white"
      style={{
        fontFamily: 'Geist Variable, sans-serif',
        backgroundColor: '#4338ca',
        backgroundImage:
          'radial-gradient(110% 80% at 80% 0%, rgba(129, 140, 248, 0.85), transparent 60%), linear-gradient(158deg, #4338ca 0%, #6366f1 100%)',
      }}
    >
      <div
        tw="absolute flex items-center justify-center"
        style={{
          left: 80,
          top: 175,
          width: 280,
          height: 280,
          borderRadius: 76,
          backgroundColor: brand ? '#ffffff' : 'rgba(255,255,255,0.16)',
          border: brand ? 'none' : '2px solid rgba(255,255,255,0.4)',
          boxShadow: '0 24px 50px rgba(30, 27, 75, 0.38)',
        }}
      >
        {brand ? (
          <img src={brand} style={{ width: 148, height: 148 }} />
        ) : (
          <span tw="font-bold text-white" style={{ fontSize: 150, lineHeight: 1 }}>
            {initial}
          </span>
        )}
      </div>

      <div
        tw="absolute flex flex-col items-start"
        style={{ left: 420, top: 0, bottom: 0, width: 700, justifyContent: 'center' }}
      >
        <span tw="text-3xl font-bold tracking-tight text-white">Siora AI</span>

        <span tw="mt-7 text-7xl font-bold leading-[1.05] text-white">{title}</span>

        {chips.length > 0 && (
          <div tw="mt-7 flex flex-wrap" style={{ gap: 10 }}>
            {chips.map(c => (
              <span
                key={c}
                tw="rounded-full px-4 py-1 text-xl font-medium text-[#e0e7ff]"
                style={{ backgroundColor: 'rgba(30, 27, 75, 0.35)' }}
              >
                {c}
              </span>
            ))}
          </div>
        )}

        <span tw="mt-7 text-2xl text-[#c7d2fe]">sioralabs.com</span>
      </div>

      <div
        tw="absolute flex items-center justify-center"
        style={{
          right: 44,
          top: 150,
          width: 150,
          height: 330,
          borderRadius: 44,
          backgroundColor: 'rgba(255,255,255,0.14)',
          border: '2px solid rgba(255,255,255,0.32)',
        }}
      >
        <img src={mark} style={{ width: 44, height: 132 }} />
      </div>
    </div>
  )
}