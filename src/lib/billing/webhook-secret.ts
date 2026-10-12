/**
 * Dodo webhook secret accessor. Reads `DODO_WEBHOOK_SECRET` from bindings so
 * the webhook route doesn't reach into bindings itself.
 */
import { getBindings } from '#/lib/bindings.ts'

export async function getDodoWebhookKey(): Promise<string | null> {
  const bindings = await getBindings()
  return bindings.DODO_WEBHOOK_SECRET ?? null
}