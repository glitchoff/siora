import { create } from 'zustand'

export interface User {
  id: string
  name: string
  email: string
  emailVerified: boolean
  image?: string | null
  anon?: boolean
  createdAt: string | Date
  updatedAt: string | Date
}

interface UserState {
  user: User | null
  loading: boolean
  error: string | null
  setUser: (user: User | null) => void
}

export const useUserStore = create<UserState>((set) => ({
  user: null,
  loading: true,
  error: null,
  setUser: (user) => set({ user, loading: false, error: null }),
}))

let started = false

function anonUser() {
  const now = new Date().toISOString()
  return {
    id: 'demo',
    name: 'User',
    email: 'anon@sioralabs.com',
    emailVerified: true,
    anon: true,
    createdAt: now,
    updatedAt: now,
  } satisfies User
}

export async function fetchUser(attempt = 1) {
  try {
    const res = await fetch('/api/me')

    if (res.status === 401) {
      const data = (await res.json().catch(() => ({}))) as { anon?: boolean }
      if (data.anon) {
        useUserStore.setState({ user: anonUser(), loading: false, error: null })
        return
      }
    }

    if (!res.ok) throw new Error('Failed to fetch user session')

    const data = (await res.json()) as { user: User }
    useUserStore.setState({ user: data.user, loading: false, error: null })
  } catch (err) {
    if (attempt < 3) {
      setTimeout(() => fetchUser(attempt + 1), attempt * 300)
      return
    }
    useUserStore.setState({
      user: anonUser(),
      loading: false,
      error: err instanceof Error ? err.message : 'Error syncing session',
    })
  }
}

if (typeof window !== 'undefined' && !started) {
  started = true
  void fetchUser()
}

export function useUser() {
  const user = useUserStore((s) => s.user)
  const loading = useUserStore((s) => s.loading)
  const error = useUserStore((s) => s.error)
  return { user, loading, error }
}
