import { describe, expect, it, beforeEach } from 'vitest'
import { useUserStore, type User } from '#/lib/use-user'

/**
 * Reproduces "name saved but the greeting did not change".
 *
 * The greeting reads `useUserStore((s) => s.user).name`. If a rename patches the
 * store but the subscriber does not observe a new value, the UI stays stale even
 * though the database is correct.
 */

function seeded(): User {
  return {
    id: 'u1',
    name: 'Abhay',
    email: 'a@b.com',
    emailVerified: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

describe('rename reaches subscribers', () => {
  beforeEach(() => {
    useUserStore.setState({ user: seeded(), loading: false, error: null })
  })

  it('the selector the greeting uses returns the new name', () => {
    // Exactly what new-chat.tsx subscribes with.
    const select = (s: { user: User | null }) => s.user
    const before = select(useUserStore.getState())

    const seen: string[] = []
    const unsub = useUserStore.subscribe((s) => {
      seen.push(select(s)?.name ?? '')
    })

    useUserStore.getState().patchUser({ name: 'GlitchOFF' })

    // The subscriber fired and saw the new value...
    expect(seen).toContain('GlitchOFF')
    // ...and the snapshot changed identity, so React re-renders.
    const after = select(useUserStore.getState())
    expect(after).not.toBe(before)
    expect(after?.name).toBe('GlitchOFF')

    unsub()
  })
})
