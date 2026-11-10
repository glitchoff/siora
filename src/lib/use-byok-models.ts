/**
 * The caller's registered BYOK models, as `SioraModel` records.
 *
 * These live on the server (they belong to a user's own key), so unlike the
 * hosted catalog they cannot be bundled. The list is fetched once per session
 * and cached in a module-level promise so opening the model picker repeatedly
 * does not re-request it.
 */
import { useEffect, useState } from 'react'
import type { SioraModel } from '#/lib/ai/model.ts'

let cache: SioraModel[] | null = null
let inflight: Promise<SioraModel[]> | null = null
const listeners = new Set<(models: SioraModel[]) => void>()

function publish(models: SioraModel[]) {
  cache = models
  for (const fn of listeners) fn(models)
}

/** Drops the cache so the next read refetches — call after add/remove. */
export function invalidateByokModels() {
  cache = null
  inflight = null
}

async function fetchByokModels(): Promise<SioraModel[]> {
  if (cache) return cache
  if (!inflight) {
    inflight = fetch('/api/user/models')
      .then(r => (r.ok ? r.json() : { models: [] }))
      .then((d: unknown) => {
        const models = (d as { models?: SioraModel[] })?.models ?? []
        publish(models)
        return models
      })
      .catch(() => {
        inflight = null
        return []
      })
  }
  return inflight
}

export function useByokModels(): SioraModel[] {
  const [models, setModels] = useState<SioraModel[]>(cache ?? [])

  useEffect(() => {
    let cancelled = false
    listeners.add(setModels)
    void fetchByokModels().then(m => {
      if (!cancelled) setModels(m)
    })
    return () => {
      cancelled = true
      listeners.delete(setModels)
    }
  }, [])

  return models
}
