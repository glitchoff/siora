/**
 * The caller's registered BYOK models, as `SioraModel` records.
 *
 * Seeded by `/api/me` and held in the user store, so the first render already
 * knows the list. This used to fetch `/api/user/models` on mount, which
 * resolved *after* the model picker had rendered — the picker fell back to the
 * default model, so a BYOK selection showed the wrong name (or the word
 * "Model") until the request landed.
 *
 * Writes go through `invalidateByokModels`, which re-reads `/api/user/models`
 * once after an add/remove and pushes the result back into the store.
 */
import { useUserStore } from '#/lib/use-user'
import type { SioraModel } from '#/lib/ai/model.ts'

/** Refetch the list after it changes on the server (add/remove a model). */
export async function invalidateByokModels(): Promise<void> {
  try {
    const res = await fetch('/api/user/models')
    if (!res.ok) return
    const data = (await res.json()) as { models?: SioraModel[] }
    useUserStore.getState().setByokModels(data.models ?? [])
  } catch {
    // A failed refresh leaves the previous list in place; the picker still works.
  }
}

export function useByokModels(): SioraModel[] {
  return useUserStore(s => s.byokModels)
}
