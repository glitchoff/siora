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

/**
 * Current page / current thread. A flat tint one step above the hover wash —
 * no gradient, ring or inset glint. Those stack into a glassy sheen that reads
 * heavier than the row it sits behind.
 *
 * Only one layer is allowed: the nav used to paint a sliding pill *behind* the
 * row while the row also painted its own `data-active` tint, so the active item
 * showed two overlapping washes. The row is now the only thing that paints it.
 */
export const sidebarRowActiveClasses =
  'bg-[var(--lagoon)]/12 text-foreground hover:bg-[var(--lagoon)]/16 data-active:hover:bg-[var(--lagoon)]/16'

/** Icon-only control (row menus, header toggles) that sits on top of a row. */
export const sidebarRowActionClasses =
  'rounded-md p-1 text-muted-foreground transition-colors duration-150 hover:bg-[var(--lagoon)]/12 hover:text-foreground focus-visible:ring-sidebar-ring focus-visible:ring-2 focus-visible:outline-none'