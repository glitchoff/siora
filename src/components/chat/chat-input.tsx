/**
 * ChatInput — the composer (ported from siora-chat).
 *
 * Border-beam shell + auto-resizing textarea + slash-command menu + tools
 * popover (sources/reasoning/upload) + full model selector + send/stop.
 * Voice/transcription is intentionally dropped in this port.
 */
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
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
import { ChatToolsPopover } from '#/components/chat/chat-tools-popover'
import { MobilePickerSheet } from '#/components/chat/mobile-picker-sheet'
import { ModePicker } from '#/components/chat/mode-picker'
import { ModelSelector } from '#/components/chat/model-selector'
import TextRotate from '#/components/ui/text-rotate'
import { useUploadStore } from '#/lib/stores/upload'
import { UPLOAD_MAX_BYTES, isAllowedFile } from '#/lib/upload-config'
import { useImagePaste } from '#/lib/use-image-paste'
import { useAutoResize } from '#/lib/use-auto-resize'
import { useHaptics } from '#/lib/use-haptics'
import { useChatStore } from '#/lib/stores/chat'
import { useUser } from '#/lib/use-user'
import { useIsMobile } from '#/hooks/use-mobile'
import { useTheme } from '#/components/theme-provider'
import { toast } from 'sonner'
import { cn } from '#/lib/utils'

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
}

const inputTheme = {
  border: 'border-border/80',
  button: 'bg-primary text-primary-foreground',
  buttonHover: 'hover:bg-primary/90',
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
    const { textareaRef: localTextareaRef, autoResize } = useAutoResize()

    const [isInputFocused, setIsInputFocused] = useState(false)
    const [cursorPosition, setCursorPosition] = useState(input.length)

    const fileInputRef = useRef<HTMLInputElement>(null)
    const formRef = useRef<HTMLFormElement>(null)
    const slashRef = useRef<ComposerSlashHandle>(null)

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

    useImperativeHandle(ref, () => localTextareaRef.current as HTMLTextAreaElement)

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
      <div className="w-full relative">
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
                autoFocus={autoFocus}
                onFocus={() => setIsInputFocused(true)}
                onBlur={() => setTimeout(() => setIsInputFocused(false), 200)}
                placeholder={placeholderTexts ? '' : placeholder}
                className="w-full resize-none border-0 bg-transparent px-6 pt-4 pb-2 text-base text-foreground placeholder:font-serif placeholder:italic placeholder:text-[15px] placeholder:text-muted-foreground/80 outline-none focus-visible:ring-0 focus-visible:ring-offset-0 shadow-none min-h-[44px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                rows={1}
              />
              {/* Rotating placeholder overlay — sits on top of the empty textarea (Scira-style). */}
              {placeholderTexts && !input && (
                <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-6 pt-4">
                  <TextRotate
                    texts={placeholderTexts}
                    rotationInterval={3000}
                    splitBy="words"
                    staggerDuration={0.04}
                    staggerFrom="first"
                    transition={{ type: 'spring', damping: 30, stiffness: 400 }}
                    mainClassName="font-serif italic text-[15px] leading-normal text-muted-foreground/80"
                  />
                </div>
              )}
            </form>
          }
          toolbarLeft={
            <>
              <ChatToolsPopover fileInputRef={fileInputRef} fileOnly={fileOnly} showBadge={false} />
              <ModePicker />
            </>
          }
          toolbarRight={
            <>
              {isMobile ? (
                <MobilePickerSheet />
              ) : (
                <>
                  <ChatToolsPopover fileInputRef={fileInputRef} fileOnly={fileOnly} showPlus={false} />
                  <ModelSelector value={selectedModelSlug} onValueChange={setSelectedModelSlug} />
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
                  className="bg-foreground text-background shadow-sm transition-all hover:bg-foreground/80 cursor-pointer"
                  aria-label="Stop generating"
                  title="Stop generating"
                >
                  <span className="size-3 rounded-[2px] bg-current animate-pulse" />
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
                  {isCreatingThread || isAwaitingUploads ? (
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