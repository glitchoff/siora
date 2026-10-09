/**
 * Feature flags — gate incomplete or not-yet-shipped features.
 *
 * Kept deliberately simple: a single const object, flipped by hand. Toggle a
 * flag here to show or hide the corresponding surface across the app.
 */
export const featureFlags = {
  /**
   * Agents are not shipped yet — the route is a placeholder. Hide the entry
   * point until the phase actually lands.
   */
  agents: false,
} as const

export type FeatureFlag = keyof typeof featureFlags

/** True when the named flag is enabled. */
export function isFeatureEnabled(flag: FeatureFlag): boolean {
  return featureFlags[flag]
}