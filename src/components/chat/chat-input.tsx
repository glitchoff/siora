/**
 * ChatInput — the composer.
 *
 * A textarea plus a send/stop control and the model picker. Height grows with
 * content up to a cap; Enter sends, Shift+Enter inserts a newline. It is
 * controlled and stateless about drafts — persistence is the layout's job.
 */
import { forwardRef, useCallback } from 'react'
import { ArrowUpIcon, SquareIcon } from 'lucide-react'
import { Button } from '#/components/ui/button.tsx'
import { ModelPicker } from '#/components/chat/model-picker.tsx'
import { cn } from '#/lib/utils.ts'

export interface ChatInputProps {
  input: string
  setInput: (value: string) => void
  onSubmit: (e: React.FormEvent) => void
  /** `'idle'` disables the send button; otherwise the control becomes Stop. */
  status: string
  stop: () => void
  /** New-chat screen: the input is never disabled, even while creating. */
  isCreatingThread?: boolean
  autoFocus?: boolean
  /** Thread still loading / branch in flight — disables send. */
  isLoading?: boolean
}

export const ChatInput = forwardRef<HTMLTextAreaElement, ChatInputProps>(
  function ChatInput(
    { input, setInput, onSubmit, status, stop, isCreatingThread, autoFocus, isLoading },
    ref,
  ) {
    const isRunning = status === 'submitted' || status === 'streaming'
    const canSend = input.trim().length > 0 && !isRunning && !isLoading

    const onKeyDown = useCallback(
      (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
        // A bare Enter must never bypass the disabled state into a send.
        if (!canSend) return
        e.preventDefault()
        onSubmit(e as unknown as React.FormEvent)
      },
      [canSend, onSubmit],
    )

    return (
      <form
        onSubmit={onSubmit}
        className="flex w-full flex-col gap-2 rounded-2xl border border-border bg-card/60 p-2 shadow-sm backdrop-blur transition-colors focus-within:border-border/80"
      >
        <textarea
          ref={ref}
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={onKeyDown}
          rows={1}
          placeholder="Ask Siora anything…"
          autoFocus={autoFocus}
          className={cn(
            'max-h-[200px] w-full resize-none bg-transparent px-1.5 py-1.5 text-[15px] leading-relaxed outline-none',
            'placeholder:text-muted-foreground',
          )}
        />
        <div className="flex items-center justify-between gap-2">
          <ModelPicker />
          <div className="flex items-center gap-1.5">
            {!isCreatingThread && isRunning ? (
              <Button
                type="button"
                size="icon"
                variant="secondary"
                onClick={stop}
                aria-label="Stop generating"
                className="size-8 rounded-full"
              >
                <SquareIcon className="size-3.5" />
              </Button>
            ) : (
              <Button
                type="submit"
                size="icon"
                disabled={!canSend}
                aria-label="Send message"
                className="size-8 rounded-full"
              >
                <ArrowUpIcon className="size-4" />
              </Button>
            )}
          </div>
        </div>
      </form>
    )
  },
)
