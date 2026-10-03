type OgProps = { mark: string; title: string }

/** Subpage OG — title left, quill right, no clipped wordmark. */
export function OgPage({ mark, title }: OgProps) {
  return (
    <div
      tw="flex h-full w-full items-center justify-between px-24 text-white"
      style={{
        fontFamily: 'Geist, sans-serif',
        backgroundColor: '#4f46e5',
        backgroundImage:
          'radial-gradient(120% 82% at 76% 6%, rgba(99, 102, 241, 0.9), transparent 58%), linear-gradient(158deg, #4f46e5 0%, #6366f1 100%)',
      }}
    >
      <div tw="flex flex-col items-start justify-center">
        <span tw="text-4xl font-bold tracking-tight text-white">Siora AI</span>
        <span tw="mt-6 text-6xl font-bold leading-[1.1] text-white">{title}</span>
        <span tw="mt-6 text-2xl text-[#e0e7ff]">sioralabs.com</span>
      </div>

      <div tw="flex items-center justify-center pr-8">
        <img src={mark} tw="h-[430px] w-[141px]" />
      </div>
    </div>
  )
}
