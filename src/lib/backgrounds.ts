/**
 * New-chat backgrounds.
 *
 * A background is an image behind the front door. Two kinds:
 *
 * - `none` and the bundled presets, whose files ship in `public/backgrounds`
 *   and are served by the Worker like any other asset.
 * - `custom`, an image the account picked. The file itself lives in IndexedDB
 *   (see `#/lib/background-storage`), so it is per-browser and per-device with
 *   no upload, no storage bucket and no row in the database.
 *
 * `scrim` is the strength of the dark wash between the image and the page. It
 * depends on the picture: a bright one needs more, and without it the greeting
 * and the row list lose their contrast.
 */
export type BackgroundId = 'none' | 'custom'

export interface BackgroundPreset {
  id: BackgroundId
  label: string
  /** Path under `public/`. Empty for both entries; the file lives in IndexedDB. */
  src: string
  /** 0 to 1. Higher keeps more of the page background over the image. */
  scrim: number
}

export const BACKGROUNDS: BackgroundPreset[] = [
  { id: 'none', label: 'None', src: '', scrim: 0 },
  // The file comes from IndexedDB; this entry is only the label and the wash.
  // A custom image is whatever the account picked, and most pictures are darker
  // than a bundled landscape, so the wash is light. Too heavy and the page reads
  // as plain black, which is exactly how a correct background looks broken.
  { id: 'custom', label: 'Your image', src: '', scrim: 0.45 },
]

export const DEFAULT_BACKGROUND: BackgroundId = 'none'

/** Longest edge a picked image is kept at, in pixels. */
export const CUSTOM_MAX_EDGE = 2400

export function getBackground(id: string): BackgroundPreset {
  return BACKGROUNDS.find((b) => b.id === id) ?? BACKGROUNDS[0]!
}

/**
 * Downscale a picked file and re-encode it, returning a blob to store.
 *
 * A phone photo is routinely 4 to 8 MB at 4000px wide, and a background never
 * needs more than `CUSTOM_MAX_EDGE`. Drawn through a canvas so the stored blob
 * is a few hundred kilobytes instead of megabytes, and so the format is
 * predictable: PNG keeps its transparency, everything else becomes JPEG, which
 * is what a background wants anyway.
 */
export async function fileToBackgroundBlob(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, CUSTOM_MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable')

  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()

  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg'
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, type === 'image/jpeg' ? 0.85 : undefined),
  )
  if (!blob) throw new Error('Could not encode that image')
  return blob
}
