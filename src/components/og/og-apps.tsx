import {
  siAirtable,
  siAsana,
  siCloudflare,
  siDiscord,
  siDropbox,
  siFigma,
  siGithub,
  siHubspot,
  siLinear,
  siNotion,
  siSentry,
  siShopify,
  siSpotify,
  siStripe,
  siSupabase,
  siVercel,
} from 'simple-icons'

type BrandIcon = { path: string; hex: string }

const toDataUri = ({ path, hex }: BrandIcon) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="#${hex}" d="${path}"/></svg>`,
  )}`

// Hand-ordered so neighbouring brand colours don't clump.
const INNER = [siGithub, siStripe, siNotion, siCloudflare, siLinear, siSupabase].map(toDataUri)
const OUTER = [
  siVercel, siDiscord, siFigma, siShopify, siSentry,
  siSpotify, siHubspot, siAsana, siAirtable, siDropbox,
].map(toDataUri)

const CX = 850 // orbit centre on the 1200x630 canvas
const CY = 315

function ring(items: string[], radius: number, size: number, startDeg: number) {
  return items.map((src, i) => {
    const a = ((startDeg + (360 / items.length) * i) * Math.PI) / 180
    const left = Math.round(CX + radius * Math.cos(a) - size / 2)
    const top = Math.round(CY + radius * Math.sin(a) - size / 2)
    return (
      <div
        key={`${radius}-${i}`}
        tw="absolute flex items-center justify-center bg-white"
        style={{
          left,
          top,
          width: size,
          height: size,
          borderRadius: size * 0.28,
          boxShadow: '0 14px 30px rgba(30, 27, 75, 0.38)',
        }}
      >
        <img src={src} style={{ width: size * 0.54, height: size * 0.54 }} />
      </div>
    )
  })
}

const CHIPS = ['Dev Tools', 'CRM', 'Payments', 'Databases']

type OgAppsProps = { mark: string; title: string; count?: string }

export function OgApps({ mark, title, count = '70+ MCP connectors' }: OgAppsProps) {
  return (
    <div
      tw="relative flex h-full w-full text-white"
      style={{
        fontFamily: 'Geist Variable, sans-serif',
        backgroundColor: '#4338ca',
        backgroundImage:
          'radial-gradient(110% 80% at 78% 0%, rgba(129, 140, 248, 0.85), transparent 60%), linear-gradient(158deg, #4338ca 0%, #6366f1 100%)',
      }}
    >
      {/* glow behind the orbit */}
      <div
        tw="absolute"
        style={{
          left: CX - 330,
          top: CY - 330,
          width: 660,
          height: 660,
          backgroundImage: 'radial-gradient(circle, rgba(199, 210, 254, 0.5), transparent 62%)',
        }}
      />

      {/* orbit rings */}
      <div
        tw="absolute"
        style={{
          left: CX - 240,
          top: CY - 240,
          width: 480,
          height: 480,
          borderRadius: 9999,
          border: '2px solid rgba(255,255,255,0.18)',
        }}
      />
      <div
        tw="absolute"
        style={{
          left: CX - 140,
          top: CY - 140,
          width: 280,
          height: 280,
          borderRadius: 9999,
          border: '2px solid rgba(255,255,255,0.26)',
        }}
      />

      {ring(OUTER, 240, 76, -90)}
      {ring(INNER, 140, 68, -60)}

      {/* centre: the quill */}
      <div
        tw="absolute flex items-center justify-center"
        style={{
          left: CX - 62,
          top: CY - 62,
          width: 124,
          height: 124,
          borderRadius: 36,
          backgroundColor: 'rgba(255,255,255,0.16)',
          border: '2px solid rgba(255,255,255,0.45)',
        }}
      >
        <img src={mark} style={{ width: 36, height: 110 }} />
      </div>

      {/* left column */}
      <div
        tw="absolute flex flex-col items-start"
        style={{ left: 80, top: 0, bottom: 0, width: 500, justifyContent: 'center' }}
      >
        <span tw="text-3xl font-bold tracking-tight text-white">Siora AI</span>

        <div
          tw="mt-8 flex items-center rounded-full px-5 py-2"
          style={{
            backgroundColor: 'rgba(255,255,255,0.16)',
            border: '1.5px solid rgba(255,255,255,0.35)',
          }}
        >
          <span tw="text-2xl font-semibold text-white">{count}</span>
        </div>

        <span tw="mt-6 text-7xl font-bold leading-[1.05] text-white">{title}</span>

        <div tw="mt-8 flex flex-wrap" style={{ gap: 10 }}>
          {CHIPS.map((c) => (
            <span
              key={c}
              tw="rounded-full px-4 py-1 text-xl font-medium text-[#e0e7ff]"
              style={{ backgroundColor: 'rgba(30, 27, 75, 0.35)' }}
            >
              {c}
            </span>
          ))}
        </div>

        <span tw="mt-8 text-2xl text-[#c7d2fe]">sioralabs.com</span>
      </div>
    </div>
  )
}
