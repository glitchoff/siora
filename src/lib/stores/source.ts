import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Source } from '#/lib/tools/group-config'
import { sourceConfig, ENABLED_SOURCES } from '#/lib/tools/group-config'

const VALID_SOURCES = Object.keys(sourceConfig) as Source[]

function sanitizeSources(sources: Source[]): Source[] {
  // Only sources that are actually wired up this port are allowed to stay on.
  return [...new Set(sources)].filter((s) => VALID_SOURCES.includes(s) && ENABLED_SOURCES.includes(s))
}

interface SourceState {
  sources: Source[]
  setSources: (sources: Source[]) => void
  toggleSource: (source: Source) => void
}

export const useSourceStore = create<SourceState>()(
  persist(
    (set) => ({
      sources: ['web'],
      setSources: (sources) => set({ sources: sanitizeSources(sources) }),
      toggleSource: (source) =>
        set((s) => ({
          sources: s.sources.includes(source)
            ? s.sources.filter((x) => x !== source)
            : sanitizeSources([...s.sources, source]),
        })),
    }),
    {
      name: 'siora-chat-sources',
      merge: (persisted, current) => {
        const p = persisted as Partial<SourceState> | undefined
        return {
          ...current,
          ...(p ?? {}),
          sources: sanitizeSources(p?.sources ?? current.sources),
        }
      },
    },
  ),
)