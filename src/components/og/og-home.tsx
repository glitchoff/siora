import { site } from '#/lib/seo'

type OgProps = { mark: string }

/** Homepage OG — quill centered, giant half-clipped wordmark at the bottom. */
export function OgHome({ mark }: OgProps) {
  return (
    <div
      tw="relative flex h-full w-full items-center justify-center overflow-hidden text-white"
      style={{
        fontFamily: 'Geist Variable, sans-serif',
        backgroundColor: '#4f46e5',
        backgroundImage:
          'radial-gradient(120% 82% at 76% 6%, rgba(99, 102, 241, 0.9), transparent 58%), linear-gradient(158deg, #4f46e5 0%, #6366f1 100%)',
      }}
    >
      <img src={mark} tw="h-[430px] w-[141px]" style={{ marginBottom: '60px' }} />

      <div
        tw="absolute bottom-0 left-0 flex w-full justify-center whitespace-nowrap font-extrabold text-white"
        style={{
          fontSize: '240px',
          lineHeight: 0.82,
          letterSpacing: '-0.02em',
          marginBottom: '-55px',
        }}
      >
        Siora AI
      </div>
    </div>
  )
}

export const ogHomeMeta = { title: site.title }
