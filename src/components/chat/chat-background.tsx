'use client'

import { useEffect, useState } from 'react'
import { getBackground } from '#/lib/backgrounds'
import { readCustomBackground } from '#/lib/background-storage'
import { useSettingsStore } from '#/lib/stores/settings'
import { cn } from '#/lib/utils'

/**
 * The image's ambient colour, as the page actually shows it.
 *
 * Two wrong versions came before this one. A plain frame average is dominated
 * by whatever fills most of the picture, and most backgrounds are mostly dark,
 * so a lantern scene averaged to muddy brown matching nothing in it. Averaging
 * only the brightest third fixed that and then broke the opposite case: on a
 * pale image the brightest pixels are hair and highlights, so the rail came out
 * near-white.
 *
 * Both were guessing at which pixels "represent" the scene. This version stops
 * guessing: it composites the image under the same `background` wash the page
 * applies (`scrim`), then averages everything. That is the colour a person sees
 * when they look at the picture, which is the colour the rail should match.
 *
 * Returns null when the image cannot be read.
 */
function ambientColour(img: HTMLImageElement, scrim: number): string | null {
  try {
    const size = 16
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(img, 0, 0, size, size)

    // The page's own wash, read from the live token so the two cannot drift.
    const pageBg =
      getComputedStyle(document.documentElement).getPropertyValue('--background').trim() || '#000'
    ctx.globalAlpha = scrim
    ctx.fillStyle = pageBg
    ctx.fillRect(0, 0, size, size)
    ctx.globalAlpha = 1

    const { data } = ctx.getImageData(0, 0, size, size)
    let r = 0
    let g = 0
    let b = 0
    let n = 0
    for (let i = 0; i < data.length; i += 4) {
      r += data[i] ?? 0
      g += data[i + 1] ?? 0
      b += data[i + 2] ?? 0
      n++
    }
    if (n === 0) return null

    return `rgb(${Math.round(r / n)} ${Math.round(g / n)} ${Math.round(b / n)})`
  } catch {
    // A tainted canvas: the rail keeps whatever colour it already had.
    return null
  }
}

/**
 * The image behind the chat area.
 *
 * Absolutely positioned and behind everything, so it is one extra element in
 * the page and nothing in the column moves. Renders nothing for `none`, which
 * is the default, so an account that never opens the setting sees exactly the
 * page it had before.
 *
 * Lives in `ChatPage`, not `NewChat`, for one reason: the composer and the
 * column stay mounted across the `/c/new` → thread swap (there is no route
 * change), so a background owned by `NewChat` would vanish the instant you
 * sent a message. Here it outlives the swap and fades out on `fading` instead.
 *
 * A bundled preset is a plain path and paints immediately. A custom image is a
 * blob in IndexedDB: it is read once on mount and shown through an object URL,
 * which is revoked when it is replaced.
 *
 * The scrim is part of this component rather than the page: a background is
 * only legible if it is washed down, and keeping the two together means a new
 * preset cannot ship without one.
 */
export function ChatBackground({ fading = false }: { fading?: boolean }) {
  const background = useSettingsStore((s) => s.background)
  const preset = getBackground(background)

  const [customUrl, setCustomUrl] = useState<string | null>(null)

  useEffect(() => {
    if (background !== 'custom') return
    let url: string | null = null
    let cancelled = false
    void readCustomBackground().then((blob) => {
      if (cancelled || !blob) return
      url = URL.createObjectURL(blob)
      setCustomUrl(url)
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [background])

  const src = background === 'custom' ? customUrl : preset.src

  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null)

  // Publish the source so the sidebar can paint the same picture behind itself,
  // blurred. It cannot sample the real image — that one lives in the chat
  // column, beside the rail rather than behind it — so it keeps its own copy.
  // Same URL, so the browser fetches it once.
  //
  // Scoped to the new-chat view (`fading` is true everywhere else): the picture
  // is only the subject there, and a thread should not carry the front door's
  // colour.
  useEffect(() => {
    const root = document.documentElement
    if (!src || fading) {
      root.style.removeProperty('--bg-ambient-src')
      return
    }
    // The URL contains quotes-unafe characters from a blob, so it is handed
    // over as a CSS custom property value rather than interpolated into a rule.
    root.style.setProperty('--bg-ambient-src', `url("${src}")`)
    return () => {
      root.style.removeProperty('--bg-ambient-src')
    }
  }, [src, fading])

  // Publish the picture's average colour as a CSS variable so the sidebar can
  // tint itself to match. The rail sits beside the chat column, not over it, so
  // it can never sample the image itself; this is the cheap way to make the two
  // read as one scene without a second paint of a large image.
  //
  // Scoped to the new-chat view (`fading` is true everywhere else): the picture
  // is only the subject there, and a thread should not carry the front door's
  // colour. Sampled from the rendered element, not a second `new Image()`: a
  // blob URL decoded twice can fail on the copy while the real one paints fine,
  // and a failure must never clear the variable — that would flatten the rail.
  useEffect(() => {
    const root = document.documentElement
    if (!imgEl || fading) {
      root.style.removeProperty('--bg-ambient')
      return
    }

    const publish = () => {
      const colour = ambientColour(imgEl, preset.scrim)
      if (colour) root.style.setProperty('--bg-ambient', colour)
    }

    if (imgEl.complete && imgEl.naturalWidth > 0) {
      publish()
      return
    }
    imgEl.addEventListener('load', publish)
    return () => imgEl.removeEventListener('load', publish)
  }, [imgEl, src, fading])

  if (!src) return null
  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none absolute inset-0 overflow-hidden',
        // Same curve and length as the thread's arrival, so the two read as one
        // motion: the picture goes, the thread comes.
        'transition-opacity duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
        fading ? 'opacity-0' : 'opacity-100',
      )}
    >
      <img
        ref={setImgEl}
        src={src}
        alt=""
        className="size-full object-cover"
        // Above the fold and full width: it is the largest paint on the page,
        // so it is the one image worth fetching eagerly.
        fetchPriority="high"
        decoding="async"
      />
      {/* The flat wash keeps the picture readable as a picture. The second,
          bottom-weighted layer is what makes text legible: the chat list sits
          low on the page, over whatever the image happens to be there. */}
      <div className="absolute inset-0 bg-background" style={{ opacity: preset.scrim }} />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-background/40 to-background/80" />
    </div>
  )
}
