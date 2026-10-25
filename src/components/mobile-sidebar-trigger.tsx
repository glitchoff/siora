import { SidebarTrigger } from '#/components/ui/sidebar'
import { cn } from '#/lib/utils'

/**
 * Mobile-only handle for opening the sidebar. On mobile the sidebar lives in a
 * sheet, so the in-sidebar header trigger (inside the sheet) is unreachable
 * while the sheet is closed — this is the only way in.
 *
 * By default it floats over the top-left corner, which is what the non-chat
 * routes need (they have no header). Inside the chat header it is rendered
 * `static` so it sits *in* the bar and the title gets the real remaining width
 * instead of being squeezed by `calc(100vw - 8rem)`.
 */
export function MobileSidebarTrigger({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        'safe-t safe-x fixed top-1 left-3 z-40 [--safe-min:0.25rem] md:hidden',
        className,
      )}
    >
      <SidebarTrigger
        aria-label="Open sidebar"
        className="tap-44 size-9 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] shadow-md backdrop-blur-md"
      />
    </div>
  )
}
