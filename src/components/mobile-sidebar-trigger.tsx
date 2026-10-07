import { SidebarTrigger } from '#/components/ui/sidebar'

/**
 * Mobile-only floating handle for opening the sidebar. On mobile the sidebar
 * lives in a sheet, so the in-sidebar header trigger (inside the sheet) is
 * unreachable while the sheet is closed — this is the only way in.
 */
export function MobileSidebarTrigger() {
  return (
    <div className="fixed top-1 left-3 z-40 md:hidden">
      <SidebarTrigger className="size-9 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] shadow-md backdrop-blur-md" />
    </div>
  )
}