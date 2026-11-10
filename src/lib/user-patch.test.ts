import { describe, expect, it, beforeEach } from 'vitest'
import { useUserStore, type User } from '#/lib/use-user'

/**
 * A rename must land in the store, because the new-chat greeting reads
 * `user.name` from it. If `patchUser` only touched the server, the greeting
 * would keep the old name until a full reload — the exact bug this guards.
 */

function seeded(): User {
  const now = new Date().toISOString()
  return {
    id: 'u1',
    name: 'Abhay',
    email: 'abhay@example.com',
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  }
}

describe('patchUser', () => {
  beforeEach(() => {
    useUserStore.setState({ user: seeded() })
  })

  it('replaces the name and keeps every other field', () => {
    const before = useUserStore.getState().user!
    useUserStore.getState().patchUser({ name: 'GlitchOFF' })
    const after = useUserStore.getState().user!

    expect(after.name).toBe('GlitchOFF')
    expect(after.email).toBe(before.email)
    expect(after.id).toBe(before.id)
    expect(after.emailVerified).toBe(before.emailVerified)
    expect(after.createdAt).toBe(before.createdAt)
  })

  it('produces a new object so subscribers re-render', () => {
    const before = useUserStore.getState().user
    useUserStore.getState().patchUser({ name: 'GlitchOFF' })
    expect(useUserStore.getState().user).not.toBe(before)
  })

  it('is a no-op when there is no user (signed out)', () => {
    useUserStore.setState({ user: null })
    useUserStore.getState().patchUser({ name: 'Nobody' })
    expect(useUserStore.getState().user).toBeNull()
  })
})
