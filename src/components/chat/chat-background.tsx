'use client'

import { useEffect, useState } from 'react'
import { getBackground } from '#/lib/backgrounds'
import { readCustomBackground } from '#/lib/background-storage'
import { useSettingsStore } from '#/lib/stores/settings'

/**
 * The image behind the new-chat screen.
 *
 * Absolutely positioned and behind everything, so it is one extra element in
 * the page and nothing in the column moves. Renders nothing for `none`, which
 * is the default, so an account that never opens the setting sees exactly the
 * page it had before.
 *
 * A bundled preset is a plain path and paints immediately. A custom image is a
 * blob in IndexedDB: it is read once on mount and shown through an object URL,
 * which is revoked when it is replaced. The `background` value is read straight
 * from the store's state so a new pick does not have to wait for a re-render.
 *
 * The scrim is part of this component rather than the page: a background is
 * only legible if it is washed down, and keeping the two together means a new
 * preset cannot ship without one.
 */
export function ChatBackground() {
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
  if (!src) return null

  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <img
        src={src}
        alt=""
        className="size-full object-cover"
        // Above the fold and full width: it is the largest paint on the page,
        // so it is the one image worth fetching eagerly.
        fetchPriority="high"
        decoding="async"
      />
      <div className="absolute inset-0 bg-background" style={{ opacity: preset.scrim }} />
    </div>
  )
}
