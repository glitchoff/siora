import { SidebarTrigger } from '#/components/ui/sidebar'
import { cn } from '#/lib/utils'

/**
 * Mobile-only handle for opening the sidebar. On mobile the sidebar lives in a
 * sheet, so the in-sidebar header trigger (inside the sheet) is unreachable
 * while the sheet is closed — this is the only way in.
 *
 * By default it floats over the top-left corner, which is what the non-chat
 * routes need (they have no header). Inside the chat header it is rendered
 * `static` so it sits *in* the bar and the title gets the real remaining width.
 *
 * Both modes use one size (32px) and one radius (8px) so the button does not
 * change shape when you move between /c/new and a thread, and the floating
 * position uses the header's own 4px inset so it does not shift sideways
 * either.
 */
export function MobileSidebarTrigger({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'safe-t safe-x fixed left-1 z-40 [--safe-min:0.25rem] md:hidden',
        className,
      )}
    >
      <SidebarTrigger
        aria-label="Open sidebar"
        className="tap-44 size-8 rounded-lg border border-border bg-muted text-foreground transition-colors hover:bg-muted/70"
      />
    </div>
  )
}
