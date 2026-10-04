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
 * Presentational layout shell for the chat input area (ported from siora-chat).
 * Provides the border-beam, rounded box, border, shadow, backdrop-blur and the
 * toolbar separator without owning any logic.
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
    <BorderBeam colorVariant="ocean" theme={beamTheme} active={beamActive} strength={0.85} className="w-full">
      <div
        className={cn(
          'rounded-xl border border-[color-mix(in_oklab,var(--sea-ink-soft)_18%,transparent)] bg-card/90 shadow-xl backdrop-blur-xl outline-none transition-all duration-300',
          className,
        )}
      >
        {attachments}
        {form}
        <div className="flex items-center justify-between px-3 pb-2 gap-1.5">
          <div className="flex items-center gap-0.5 min-w-0">{toolbarLeft}</div>
          <div className="flex items-center gap-1">{toolbarRight}</div>
        </div>
      </div>
    </BorderBeam>
  )
}