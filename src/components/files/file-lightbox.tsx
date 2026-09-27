'use client'

import { useCallback, useEffect, useRef } from 'react'
import { ChevronLeft, ChevronRight, X, Download, ExternalLink } from 'lucide-react'
import {
  getFileMeta,
  isPreviewableImage,
  isTooLarge,
  VIDEO_EXTS,
  AUDIO_EXTS,
  OFFICE_EXTS,
} from '#/lib/files/preview'

export interface LightboxFile {
  id: string
  url: string
  filename: string
  sizeBytes?: number
  fileType?: string
  createdAt?: string
  threadId?: string | null
}

function OpenCard({ file, tooLarge }: { file: LightboxFile; tooLarge: boolean }) {
  const meta = getFileMeta(file.filename)
  return (
    <div className="flex flex-col items-center gap-5 rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
      <div className="flex size-16 items-center justify-center rounded-2xl border border-white/10 bg-white/10 shadow-inner">
        <meta.icon className="size-8 text-muted-foreground" />
      </div>
      <div className="min-w-0 space-y-1">
        <p className="mx-auto max-w-full truncate text-sm font-medium text-white">{file.filename}</p>
        <p className="text-xs text-white/40">
          {tooLarge ? 'This file is too large to preview inline' : "Preview isn't available inline — open it instead"}
        </p>
      </div>
      <div className="flex w-full items-stretch gap-2">
        <a
          href={file.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-black transition-colors hover:bg-white/90"
        >
          <ExternalLink className="size-4" />
          Open
        </a>
        <a
          href={file.url}
          download={file.filename}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10"
          title="Download"
        >
          <Download className="size-4" />
        </a>
      </div>
    </div>
  )
}

/**
 * Simplified files-page lightbox: an image-first gallery overlay. Images,
 * video, audio, PDF/HTML/Office render inline; everything else falls back to
 * an open/download card. (Rich code/CSV/markdown viewers are not ported.)
 */
export function FileLightbox({
  files,
  index,
  onClose,
  onIndexChange,
  onLoadMore,
  hasMore,
}: {
  files: LightboxFile[]
  index: number
  onClose: () => void
  onIndexChange: (index: number) => void
  onLoadMore?: () => void
  hasMore?: boolean
}) {
  const touchStartX = useRef<number | null>(null)
  const file = files[index]
  const hasMultiple = files.length > 1

  const next = useCallback(() => {
    if (index >= files.length - 1) {
      if (hasMore) onLoadMore?.()
      return
    }
    onIndexChange(index + 1)
  }, [index, files.length, onIndexChange, hasMore, onLoadMore])
  const prev = useCallback(() => onIndexChange(Math.max(index - 1, 0)), [index, onIndexChange])

  useEffect(() => {
    if (!file) return
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') next()
      if (e.key === 'ArrowLeft') prev()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [file, onClose, next, prev])

  useEffect(() => {
    if (!file) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [file])

  if (!file) return null

  const { ext } = getFileMeta(file.filename)
  const isImg = isPreviewableImage(file.filename)
  const isVideo = VIDEO_EXTS.has(ext)
  const isAudio = AUDIO_EXTS.has(ext)
  const isPdf = ext === 'pdf'
  const isHtml = ext === 'html' || ext === 'htm'
  const isOffice = OFFICE_EXTS.has(ext)
  const tooLarge = isTooLarge(file.sizeBytes)

  return (
    <div className="absolute inset-y-0 right-0 z-50 flex w-full flex-col border-l border-white/10 bg-black/95 text-white shadow-2xl backdrop-blur-sm sm:w-1/2">
      <div className="flex shrink-0 items-center gap-2 px-2 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 text-white sm:gap-3 sm:px-4 sm:py-3">
        <button
          onClick={onClose}
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20 sm:size-9 sm:bg-transparent"
          title="Close (Esc)"
          aria-label="Close"
        >
          <X className="size-5" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium leading-tight">{file.filename}</p>
          {hasMultiple && (
            <p className="text-xs leading-tight text-white/50 tabular-nums">
              {index + 1} of {files.length}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <a
            href={file.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex size-10 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white active:bg-white/15 sm:size-9"
            title="Open in new tab"
            aria-label="Open in new tab"
          >
            <ExternalLink className="size-4" />
          </a>
          <a
            href={file.url}
            download={file.filename}
            className="inline-flex size-10 items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white active:bg-white/15 sm:size-9"
            title="Download"
            aria-label="Download"
          >
            <Download className="size-4" />
          </a>
        </div>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center p-2 sm:p-6"
        onTouchStart={(e) => {
          touchStartX.current = e.touches[0].clientX
        }}
        onTouchEnd={(e) => {
          if (touchStartX.current == null) return
          const dx = e.changedTouches[0].clientX - touchStartX.current
          touchStartX.current = null
          if (Math.abs(dx) < 48) return
          if (dx < 0) next()
          else prev()
        }}
      >
        {isImg ? (
          <img
            key={file.id}
            src={file.url}
            alt={file.filename}
            className="max-h-full max-w-full select-none object-contain"
            draggable={false}
          />
        ) : isVideo ? (
          <video
            key={file.id}
            src={file.url}
            controls
            preload="metadata"
            className="max-h-full max-w-full rounded-md shadow-lg"
          >
            Your browser does not support video playback.
          </video>
        ) : isAudio ? (
          <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border border-white/10 bg-white/5 p-8">
            <audio src={file.url} controls className="w-full" preload="metadata">
              Your browser does not support audio playback.
            </audio>
          </div>
        ) : isPdf || isHtml || isOffice ? (
          <>
            <div className="w-full max-w-xs sm:hidden">
              <OpenCard file={file} tooLarge={tooLarge} />
            </div>
            {isPdf || isHtml ? (
              <iframe
                key={file.id}
                src={file.url}
                title={file.filename}
                sandbox={isHtml ? 'allow-same-origin' : undefined}
                className="hidden h-full w-full rounded-xl border-0 bg-white shadow-2xl sm:block"
              />
            ) : (
              <iframe
                key={file.id}
                src={`https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(file.url)}`}
                title={file.filename}
                className="hidden h-full w-full rounded-xl border-0 bg-white shadow-2xl sm:block"
              />
            )}
          </>
        ) : (
          <OpenCard file={file} tooLarge={tooLarge} />
        )}
        {hasMultiple && (
          <>
            <button
              onClick={prev}
              disabled={index === 0}
              className="absolute left-2 top-1/2 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-sm transition-all hover:bg-white/20 disabled:pointer-events-none disabled:opacity-0 sm:inline-flex sm:size-11"
              title="Previous (←)"
            >
              <ChevronLeft className="size-5" />
            </button>
            <button
              onClick={next}
              disabled={index === files.length - 1}
              className="absolute right-2 top-1/2 hidden size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-sm transition-all hover:bg-white/20 disabled:pointer-events-none disabled:opacity-0 sm:inline-flex sm:size-11"
              title="Next (→)"
            >
              <ChevronRight className="size-5" />
            </button>
          </>
        )}
      </div>
    </div>
  )
}