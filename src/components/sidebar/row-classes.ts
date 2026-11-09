/**
 * One geometry + hover treatment for every plain row in the app sidebar.
 *
 * Rows drift apart easily: the base `SidebarMenuButton` ships `rounded-md p-2`
 * and a full-strength `--sidebar-accent` hover, while the nav rows override to
 * `rounded-lg h-9` and a 50% hover — same interaction, visibly different weight.
 * Everything that is not a deliberate primary (New chat, Sign in) uses these.
 *
 * A hover is a surface step only — no sideways nudge. Rows sat still on touch
 * but slid 2px under a cursor, which made the rail feel loose and animated
 * width-adjacent properties on every hover. Colour transitions cheaply; motion
 * in a navigation list does not earn its place.
 *
 * Rows are taller on mobile (`h-11`) to clear the 44px touch target.
 *
 * `transition-none` cancels the base button's `transition-[width,height,
 * padding,...]`: the rail's own collapse is what moves, and rows animating
 * their own height/padding inside it stutter on weak devices. Colour only.
 */
export const sidebarRowClasses =
  'h-11 gap-2 rounded-lg px-2.5 text-sm font-normal text-sidebar-foreground transition-[color,background-color] duration-150 hover:bg-sidebar-hover hover:text-foreground active:bg-sidebar-hover md:h-9 group-data-[collapsible=icon]:size-9 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0'

/**
 * Current page / current thread. A flat tint one step above the hover wash plus
 * a 2px left rule — no gradient, ring or inset glint. Those stack into a glassy
 * sheen that reads heavier than the row it sits behind.
 *
 * Only one layer is allowed: the nav used to paint a sliding pill *behind* the
 * row while the row also painted its own `data-active` tint, so the active item
 * showed two overlapping washes. The row is now the only thing that paints it.
 *
 * The rule is what makes this rail recognisable: the current page reads as a
 * tab on a page edge, which is the one idea carried over from the product's
 * own material. It is drawn inside the row's padding so labels do not shift
 * between active and idle.
 */
export const sidebarRowActiveClasses =
  'bg-[var(--lagoon)]/12 text-foreground shadow-[inset_2px_0_0_0_var(--lagoon)] hover:bg-[var(--lagoon)]/16 data-active:hover:bg-[var(--lagoon)]/16 group-data-[collapsible=icon]:shadow-none'

/** Icon-only control (row menus, header toggles) that sits on top of a row. */
export const sidebarRowActionClasses =
  'rounded-md p-1 text-muted-foreground transition-colors duration-150 hover:bg-[var(--lagoon)]/12 hover:text-foreground focus-visible:ring-sidebar-ring focus-visible:ring-2 focus-visible:outline-none'