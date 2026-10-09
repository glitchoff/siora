/**
 * One geometry + hover treatment for every plain row in the app sidebar.
 *
 * Rows drift apart easily: the base `SidebarMenuButton` ships `rounded-md p-2`
 * and a full-strength `--sidebar-accent` hover, while the nav rows override to
 * `rounded-lg h-9` and a 50% hover — same interaction, visibly different weight.
 * Everything that is not a deliberate primary (New chat, Sign in) uses these.
 */
export const sidebarRowClasses =
  'h-9 gap-2.5 rounded-xl px-2.5 text-[15px] font-medium text-sidebar-foreground transition-all duration-150 hover:bg-sidebar-hover hover:text-foreground hover:translate-x-0.5 group-data-[collapsible=icon]:size-9 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0 group-data-[collapsible=icon]:hover:translate-x-0'

/** Current page / current thread. Deliberately stronger than the hover wash. */
export const sidebarRowActiveClasses =
  'bg-gradient-to-b from-[var(--lagoon)]/15 to-[var(--lagoon)]/8 text-foreground ring-1 ring-[var(--lagoon)]/25 shadow-[0_1px_0_var(--inset-glint)_inset]'

/** Icon-only control (row menus, header toggles) that sits on top of a row. */
export const sidebarRowActionClasses =
  'rounded-md p-1 text-muted-foreground transition-colors duration-150 hover:bg-[var(--lagoon)]/12 hover:text-foreground focus-visible:ring-sidebar-ring focus-visible:ring-2 focus-visible:outline-none'