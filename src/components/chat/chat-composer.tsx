"use client"

import type { ReactNode } from 'react'
import { BorderBeam } from 'border-beam'
import { cn } from '#/lib/utils'

interface ChatComposerProps {
  /** Content above the textarea — attachment previews */
  attachments?: ReactNode
  /** The form element wrapping the textarea */
  form: ReactNode
  /** Left side of the toolbar — ChatToolsPopover */
  toolbarLeft: ReactNode
  /** Right side of the toolbar — ModelSelector + submit/stop button */
  toolbarRight: ReactNode
  /** Custom classes for outer wrapper */
  className?: string
  /** false pauses (fades out) the border beam — e.g. while a response streams */
  beamActive?: boolean
  /** Beam colors adapt to the app's resolved theme, not the OS */
  beamTheme?: 'dark' | 'light'
}

/**
 * Presentational layout shell for the chat input area.
 *
 * Quiet on purpose. The composer is the one thing on screen you look at every
 * turn, so it gets a plain card surface and a hairline — not a glow. The
 * border-beam is kept because it marks *where you type* and disappears while a
 * reply streams, which is information, not decoration; its strength is turned
 * down so it reads as a focus cue rather than an effect.
 *
 * The toolbar is one row with the textarea above it, so the control count never
 * changes the box's height — a taller composer on mobile is the fastest way to
 * lose the transcript.
 */
export function ChatComposer({
  attachments,
  form,
  toolbarLeft,
  toolbarRight,
  className,
  beamActive = true,
  beamTheme = 'dark',
}: ChatComposerProps) {
  return (
    <BorderBeam
      colorVariant="ocean"
      theme={beamTheme}
      active={beamActive}
      strength={0.28}
      className="w-full"
    >
      <div
        className={cn(
          'rounded-xl border border-border bg-card transition-colors duration-150',
          'focus-within:border-[var(--lagoon)]/45',
          className,
        )}
      >
        {attachments}
        {form}
        <div className="flex items-center justify-between gap-2 px-2.5 pb-2">
          {/* `min-w-0` on both sides: on a 320px phone the left group (+, mode,
              council) must shrink before it pushes send off the row. */}
          <div className="flex min-w-0 items-center gap-1 overflow-hidden">{toolbarLeft}</div>
          <div className="flex shrink-0 items-center gap-1">{toolbarRight}</div>
        </div>
      </div>
    </BorderBeam>
  )
}
