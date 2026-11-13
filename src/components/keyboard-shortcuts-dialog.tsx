'use client'

import { useState } from 'react'
import { Keyboard } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { Kbd, KbdGroup } from '#/components/ui/kbd'
import { useKeyboardShortcutsStore } from '#/lib/stores/keyboard-shortcuts'
import { cn } from '#/lib/utils'

function useIsMac() {
  const [isMac] = useState(
    () =>
      typeof window !== 'undefined' &&
      /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent),
  )
  return isMac
}

function ShortcutRow({ keys, label }: { keys: string[]; label: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <span className="text-[13px] text-foreground">{label}</span>
      <KbdGroup className="shrink-0 gap-1">
        {keys.map((k) => (
          <Kbd key={k} className="h-6 min-w-6 px-1.5 text-[11px]">
            {k}
          </Kbd>
        ))}
      </KbdGroup>
    </div>
  )
}

function ShortcutSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="divide-y divide-border/40">{children}</div>
    </div>
  )
}

/** Icon-only corner trigger — positioned by the parent. */
export function KeyboardShortcutsButton({ className }: { className?: string }) {
  const isOpen = useKeyboardShortcutsStore((s) => s.isOpen)
  return (
    <button
      type="button"
      onClick={() => useKeyboardShortcutsStore.getState().open()}
      title="Keyboard shortcuts (?)"
      aria-label="Keyboard shortcuts"
      aria-haspopup="dialog"
      aria-expanded={isOpen}
      className={cn(
        'inline-flex size-8 shrink-0 items-center justify-center rounded-lg border border-border/50 bg-card/80 text-muted-foreground shadow-sm backdrop-blur transition-all hover:border-border hover:bg-muted/60 hover:text-foreground active:scale-[0.97] cursor-pointer select-none',
        className,
      )}
    >
      <Keyboard className="size-4" />
    </button>
  )
}

/** The dialog itself — driven by the store. */
export function KeyboardShortcutsDialog() {
  const isOpen = useKeyboardShortcutsStore((s) => s.isOpen)
  const isMac = useIsMac()
  const mod = isMac ? '⌘' : 'Ctrl'
  const setOpen = useKeyboardShortcutsStore((s) => s.open)
  const setClosed = useKeyboardShortcutsStore((s) => s.close)

  return (
    <Dialog open={isOpen} onOpenChange={(open) => (open ? setOpen() : setClosed())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Faster ways to move around Siora.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <ShortcutSection title="General">
            <ShortcutRow keys={['?']} label="Show keyboard shortcuts" />
            <ShortcutRow keys={[mod, 'K']} label="Open the command bar" />
            <ShortcutRow keys={[mod, 'B']} label="Toggle sidebar" />
            <ShortcutRow keys={[mod, 'Shift', 'E']} label="Export the current chat" />
            <ShortcutRow keys={['Alt', 'Shift', 'O']} label="Start a new chat" />
          </ShortcutSection>

          <ShortcutSection title="Composer">
            <ShortcutRow keys={['/']} label="Focus the composer" />
            <ShortcutRow keys={['/', '…']} label="Open the slash menu while typing" />
            <ShortcutRow keys={['Ctrl', 'U']} label="Attach a file" />
            <ShortcutRow keys={['Enter']} label="Send message" />
            <ShortcutRow keys={['Shift', 'Enter']} label="New line" />
          </ShortcutSection>

          <ShortcutSection title="In a chat">
            <ShortcutRow keys={['Alt', '↑']} label="Previous turn" />
            <ShortcutRow keys={['Alt', '↓']} label="Next turn" />
          </ShortcutSection>
        </div>

        <p className="text-xs text-muted-foreground">
          On mobile, Enter adds a new line instead of sending.
        </p>
      </DialogContent>
    </Dialog>
  )
}