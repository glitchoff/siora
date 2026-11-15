/**
 * ChatInput — the composer (ported from siora-chat).
 *
 * Border-beam shell + auto-resizing textarea + slash-command menu + tools
 * popover (sources/reasoning/upload) + full model selector + send/stop.
 * Voice/transcription is intentionally dropped in this port.
 */
import {
  forwardRef,
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { ArrowUp, RotateCcw, X, FileTextIcon } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { ChatComposer } from '#/components/chat/chat-composer'
import { ComposerSlashMenu, type ComposerSlashHandle } from '#/components/chat/composer-commands'
import {
  Attachment,
  AttachmentMedia,
  AttachmentContent,
  AttachmentTitle,
  AttachmentDescription,
  AttachmentActions,
  AttachmentAction,
  AttachmentGroup,
} from '#/components/ui/attachment'
import { useUploadStore } from '#/lib/stores/upload'
import { UPLOAD_MAX_BYTES, isAllowedFile } from '#/lib/upload-config'
import { useImagePaste } from '#/lib/use-image-paste'
import { useAutoResize } from '#/lib/use-auto-resize'
import { useHaptics } from '#/lib/use-haptics'
import { useIsMobile } from '#/hooks/use-mobile'
import { takeComposerRect } from '#/lib/composer-transition'
import { ModePicker } from '#/components/chat/mode-picker'
import { useChatStore } from '#/lib/stores/chat'
import { useUser } from '#/lib/use-user'
import { useTheme } from '#/components/theme-provider'
import { toast } from 'sonner'
import { cn } from '#/lib/utils'

// Interaction-only / decorative children are lazy-loaded so the composer shell
// (textarea + send) paints immediately on /c/new and the chat page, and the
// heavy model catalog / picker sheets / tools popover only download when the
// user actually opens them.
const ChatToolsPopover = lazy(() =>
  import('#/components/chat/chat-tools-popover').then((m) => ({ default: m.ChatToolsPopover })),
)
const MobilePickerSheet = lazy(() =>
  import('#/components/chat/mobile-picker-sheet').then((m) => ({ default: m.MobilePickerSheet })),
)
const ModelSelector = lazy(() =>
  import('#/components/chat/model-selector').then((m) => ({ default: m.ModelSelector })),
)
const TextRotate = lazy(() => import('#/components/ui/text-rotate'))

// Skeleton shown while a lazy composer control downloads. Static, not a pulse:
// nothing is live yet, and a pulsing row is the loudest thing in the composer.
function ToolbarFallback({ width = 'h-8 w-8' }: { width?: string }) {
  return <div className={`${width} shrink-0 rounded-lg bg-muted/50`} aria-hidden />
}

const inputTheme = {
  border: 'border-border',
  button: 'bg-primary text-primary-foreground',
  buttonHover: 'hover:bg-primary/90',
}

interface ChatInputProps {
  input: string
  setInput: (value: string) => void
  onSubmit: (e: React.FormEvent) => void
  isLoading?: boolean
  status: 'idle' | 'submitted' | 'streaming'
  stop?: () => void
  isCreatingThread?: boolean
  /** Send was pressed while uploads were in flight — show "queued" spinner on the button */
  isAwaitingUploads?: boolean
  placeholder?: string
  /** When set, cycles through these hints over an empty input (Scira-style rotating placeholder). */
  placeholderTexts?: string[]
  formId?: string
  autoUploadFiles?: boolean
  fileOnly?: boolean
  autoFocus?: boolean
  /** Fired when the slash menu opens or closes, so the page can make room. */
  onSlashMenuOpenChange?: (open: boolean) => void
}

export const ChatInput = memo(
  forwardRef<HTMLTextAreaElement, ChatInputProps>(
    (
    {
      input,
      setInput,
      onSubmit,
      isLoading = false,
      status,
      stop,
      isCreatingThread = false,
      isAwaitingUploads = false,
      placeholder = 'Send a message...',
      placeholderTexts,
      formId = 'chat-form',
      autoUploadFiles = true,
      fileOnly = false,
      autoFocus,
      onSlashMenuOpenChange,
    },
    ref,
  ) => {
    const { user } = useUser()
    const { trigger: haptic } = useHaptics()
    const { mode } = useTheme()
    const isMobile = useIsMobile()
    const selectedModelSlug = useChatStore((s) => s.selectedModelSlug)
    const setSelectedModelSlug = useChatStore((s) => s.setSelectedModel)

    const { uploads, isUploading, addFile, removeUpload, uploadFile } = useUploadStore()
    const { textareaRef: localTextareaRef, autoResize } = useAutoResize(200, ref)

    const [isInputFocused, setIsInputFocused] = useState(false)
    const [cursorPosition, setCursorPosition] = useState(input.length)

    const fileInputRef = useRef<HTMLInputElement>(null)
    const formRef = useRef<HTMLFormElement>(null)
    const slashRef = useRef<ComposerSlashHandle>(null)
    const rootRef = useRef<HTMLDivElement>(null)

    // FLIP: if the previous screen left us its composer rect, start this one
    // there and animate to where it really sits. Runs before paint, so the card
    // never flashes at its final position first.
    useLayoutEffect(() => {
      const el = rootRef.current
      const from = takeComposerRect()
      if (!el || !from) return
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

      const to = el.getBoundingClientRect()
      const dx = from.left - to.left
      const dy = from.top - to.top
      // Sub-pixel moves are not worth an animation.
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return

      el.animate(
        [
          { transform: `translate(${dx}px, ${dy}px)` },
          { transform: 'translate(0, 0)' },
        ],
        {
          duration: 420,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'both',
        },
      )
    }, [])

    const handlePaste = useImagePaste((file) => addFile(file, autoUploadFiles))

    const removeSlashRange = useCallback(
      (range: { start: number; end: number } | null) => {
        if (!range) return
        const next = input.slice(0, range.start).trimEnd() + input.slice(range.end)
        setInput(next)
        requestAnimationFrame(() => autoResize())
      },
      [input, setInput, autoResize],
    )

    // No handle needed: `useAutoResize` is given the forwarded ref, so
    // `ref.current` IS the textarea from the moment React attaches it. The old
    // `useImperativeHandle(ref, () => localTextareaRef.current)` ran once on
    // mount, when the node was still null, so every caller that focused through
    // the ref (`/` to refocus, the desktop autofocus) silently did nothing.

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (slashRef.current?.handleKeyDown(e)) return
        if (window.matchMedia('(pointer: coarse)').matches) return
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          formRef.current?.requestSubmit()
        }
      },
      [],
    )

    const handleFileInputChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        if (!user || user.anon) {
          toast.error('Sign in to upload files.')
          return
        }
        const files = Array.from(e.target.files ?? [])
        for (const file of files) {
          if (!isAllowedFile(file.name, file.type)) {
            toast.error(`"${file.name}" is not a supported file type.`)
            continue
          }
          if (file.size > UPLOAD_MAX_BYTES) {
            toast.error(
              `"${file.name}" exceeds the ${(UPLOAD_MAX_BYTES / 1024 / 1024).toFixed(0)} MB limit.`,
            )
            continue
          }
          addFile(file, autoUploadFiles)
        }
        e.target.value = ''
      },
      [user, addFile, autoUploadFiles],
    )

    const hasSendableFiles = uploads.some((u) => u.status !== 'error')
    const isSubmitDisabled =
      (!input.trim() && !hasSendableFiles) || isLoading || isCreatingThread || isUploading

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (!(e.ctrlKey && e.key.toLowerCase() === 'u')) return
        e.preventDefault()
        fileInputRef.current?.click()
      }
      window.addEventListener('keydown', onKeyDown)
      return () => window.removeEventListener('keydown', onKeyDown)
    }, [])

    const isRunning = status === 'submitted' || status === 'streaming'

    return (
      // `data-composer` marks the one element that travels between /c/new and a
      // thread. The new screen measures itself on mount and animates out of the
      // old position; see `#/lib/composer-transition`.
      <div ref={rootRef} data-composer className="w-full relative">
        <input
          ref={fileInputRef}
          type="file"
          accept="*/*"
          multiple
          aria-label="Attach files"
          className="hidden"
          onChange={handleFileInputChange}
        />

        <ComposerSlashMenu
          ref={slashRef}
          input={input}
          cursorPosition={cursorPosition}
          focused={isInputFocused}
          onOpenChange={onSlashMenuOpenChange}
          onPick={(cmd, range) => {
            removeSlashRange(range)
            cmd.run()
          }}
          onDismiss={(range) => {
            removeSlashRange(range)
          }}
        />

        <ChatComposer
          beamActive={!isRunning}
          beamTheme={mode === 'light' ? 'light' : 'dark'}
          className={cn(inputTheme.border)}
          attachments={
            uploads.length > 0 ? (
              <div className="px-3 pt-3 pb-1">
                <AttachmentGroup>
                  {uploads.map((upload) => {
                    const isImage = upload.mediaType?.startsWith('image/')
                    const state =
                      upload.status === 'uploading'
                        ? 'uploading'
                        : upload.status === 'error'
                          ? 'error'
                          : upload.status === 'done'
                            ? 'done'
                            : 'idle'

                    return (
                      <Attachment key={upload.id} state={state} orientation="vertical" className="relative">
                        <AttachmentMedia variant={isImage ? 'image' : 'icon'}>
                          {isImage && upload.url ? (
                            <img alt={upload.file.name} className="size-full object-cover" src={upload.url} />
                          ) : (
                            <FileTextIcon />
                          )}
                        </AttachmentMedia>
                        <AttachmentContent>
                          <AttachmentTitle>{upload.file.name}</AttachmentTitle>
                          <AttachmentDescription aria-live="polite">
                            {state === 'uploading'
                              ? `Uploading${upload.progress > 0 ? ` · ${upload.progress}%` : ''}`
                              : state === 'error'
                                ? 'Upload failed'
                                : state === 'done'
                                  ? 'Uploaded'
                                  : 'Pending'}
                          </AttachmentDescription>
                        </AttachmentContent>
                        <AttachmentActions>
                          {state === 'error' ? (
                            <AttachmentAction aria-label="Retry upload" onClick={() => uploadFile(upload.id)}>
                              <RotateCcw />
                            </AttachmentAction>
                          ) : null}
                          <AttachmentAction
                            aria-label={`Remove ${upload.file.name}`}
                            onClick={() => removeUpload(upload.id)}
                          >
                            <X />
                          </AttachmentAction>
                        </AttachmentActions>
                      </Attachment>
                    )
                  })}
                </AttachmentGroup>
              </div>
            ) : undefined
          }
          form={
            <form ref={formRef} id={formId} onSubmit={onSubmit} className="relative">
              <textarea
                ref={localTextareaRef}
                data-onboarding-chat-input
                value={input}
                disabled={isLoading}
                onChange={(e) => {
                  setInput(e.target.value)
                  setCursorPosition(e.target.selectionStart ?? e.target.value.length)
                  autoResize()
                }}
                onKeyDown={handleKeyDown}
                onKeyUp={(e) => setCursorPosition(e.currentTarget.selectionStart ?? e.currentTarget.value.length)}
                onClick={(e) => setCursorPosition(e.currentTarget.selectionStart ?? e.currentTarget.value.length)}
                onSelect={(e) => setCursorPosition(e.currentTarget.selectionStart ?? e.currentTarget.value.length)}
                onPaste={handlePaste}
                aria-label="Message"
                autoFocus={autoFocus && !isMobile}
                onFocus={() => setIsInputFocused(true)}
                onBlur={() => setTimeout(() => setIsInputFocused(false), 200)}
                placeholder={isLoading ? 'Loading conversation…' : placeholderTexts ? '' : placeholder}
                className="w-full resize-none border-0 bg-transparent px-3.5 pt-3 pb-1 text-base text-foreground placeholder:text-[15px] placeholder:text-muted-foreground outline-none focus-visible:ring-0 focus-visible:ring-offset-0 shadow-none min-h-[44px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                rows={1}
              />
              {/* Rotating placeholder overlay — sits on top of the empty textarea (Scira-style). */}
              {placeholderTexts && !input && !isLoading && (
                <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-3.5 pt-3">
                  <Suspense
                    fallback={
                      <span className="text-[15px] text-muted-foreground">
                        {placeholderTexts[0]}
                      </span>
                    }
                  >
                    <TextRotate
                      texts={placeholderTexts}
                      rotationInterval={3000}
                      splitBy="words"
                      staggerDuration={0.04}
                      staggerFrom="first"
                      transition={{ type: 'spring', damping: 30, stiffness: 400 }}
                      mainClassName="text-[15px] leading-normal text-muted-foreground"
                    />
                  </Suspense>
                </div>
              )}
            </form>
          }
          toolbarLeft={
            <>
              <Suspense fallback={<ToolbarFallback />}>
                <ChatToolsPopover fileInputRef={fileInputRef} fileOnly={fileOnly} showBadge={false} />
              </Suspense>
              {/* The mode pill sits beside `+` on every screen. It was briefly
                  mobile-only, which left desktop with no visible indication of
                  which agent a chat runs in — the mode was still reachable from
                  the `+` menu, but nothing on the toolbar said so. */}
              <ModePicker />
            </>
          }
          toolbarRight={
            <>
              {isMobile ? (
                <Suspense fallback={<ToolbarFallback />}>
                  <MobilePickerSheet />
                </Suspense>
              ) : (
                <>
                  <Suspense fallback={<ToolbarFallback />}>
                    <ChatToolsPopover fileInputRef={fileInputRef} fileOnly={fileOnly} showPlus={false} />
                  </Suspense>
                  {/* The council picker floats above the composer
                      (chat-layout), so the toolbar keeps the model selector. */}
                  <Suspense fallback={<ToolbarFallback width="h-8 w-[6.5rem]" />}>
                    <ModelSelector value={selectedModelSlug} onValueChange={setSelectedModelSlug} />
                  </Suspense>
                </>
              )}
              {isRunning && stop ? (
                <Button
                  type="button"
                  size="icon"
                  onClick={(e) => {
                    e.preventDefault()
                    void haptic('nudge')
                    stop()
                  }}
                  className="bg-foreground text-background transition-colors hover:bg-foreground/80 cursor-pointer"
                  aria-label="Stop generating"
                  title="Stop generating"
                >
                  <span className="size-3 rounded-[2px] bg-current" />
                </Button>
              ) : (
                <Button
                  type="submit"
                  size="icon"
                  form={formId}
                  disabled={isSubmitDisabled}
                  onClick={() => void haptic('success')}
                  className={cn(inputTheme.button, inputTheme.buttonHover)}
                  aria-label="Send message"
                >
                  {isCreatingThread || isAwaitingUploads || isLoading ? (
                    <span className="size-4 rounded-sm border-2 border-current border-t-transparent animate-spin" />
                  ) : (
                    <ArrowUp className="size-5" />
                  )}
                </Button>
              )}
            </>
          }
        />
      </div>
    )
  },
  ),
)

ChatInput.displayName = 'ChatInput'