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

/**
 * Default source set for a fresh install.
 *
 * `sandbox` is on by default: it is compute, not a data source — the thing that
 * runs code and produces downloadable files — so a user should not have to
 * discover and enable it before asking for a PDF or a chart. It stays
 * toggleable from the `+` menu like every other source.
 */
export const DEFAULT_SOURCES: Source[] = ['web', 'sandbox']

export const useSourceStore = create<SourceState>()(
  persist(
    (set) => ({
      sources: DEFAULT_SOURCES,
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