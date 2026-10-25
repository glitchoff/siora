/**
 * One geometry + hover treatment for every plain row in the app sidebar.
 *
 * Rows drift apart easily: the base `SidebarMenuButton` ships `rounded-md p-2`
 * and a full-strength `--sidebar-accent` hover, while the nav rows override to
 * `rounded-lg h-9` and a 50% hover — same interaction, visibly different weight.
 * Everything that is not a deliberate primary (New chat, Sign in) uses these.
 *
 * The hover nudge is gated behind `hover: hover`: on touch a tap fires hover
 * first, so the row would slide sideways under the thumb before it registered.
 * Rows are also taller on mobile (`h-11`) to clear the 44px touch target.
 */
export const sidebarRowClasses =
  'h-11 gap-2.5 rounded-xl px-2.5 text-sm font-normal text-sidebar-foreground transition-all duration-150 hover:bg-sidebar-hover hover:text-foreground active:bg-sidebar-hover [@media(hover:hover)]:hover:translate-x-0.5 md:h-9 group-data-[collapsible=icon]:size-9 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:hover:translate-x-0'

/** Current page / current thread. Deliberately stronger than the hover wash. */
export const sidebarRowActiveClasses =
  'bg-gradient-to-b from-[var(--lagoon)]/15 to-[var(--lagoon)]/8 text-foreground ring-1 ring-[var(--lagoon)]/25 shadow-[0_1px_0_var(--inset-glint)_inset]'

/** Icon-only control (row menus, header toggles) that sits on top of a row. */
export const sidebarRowActionClasses =
  'rounded-md p-1 text-muted-foreground transition-colors duration-150 hover:bg-[var(--lagoon)]/12 hover:text-foreground focus-visible:ring-sidebar-ring focus-visible:ring-2 focus-visible:outline-none'