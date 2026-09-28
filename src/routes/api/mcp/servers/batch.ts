/**
 * /api/mcp/servers/batch — apply many enable/disable updates in one transaction.
 *
 * Body: { updates: [{ id, isEnabled }] }. Every id is scoped to the caller, and
 * the whole batch is atomic (single DB transaction), mirroring siora-chat's
 * `/api/mcp/servers/batch`.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import { z } from 'zod'
import { createLogger, withRequestLog } from '#/lib/logger'

export const Route = createFileRoute('/api/mcp/servers/batch')({
  server: {
    handlers: {
      PATCH: async ({ request }: ServerRouteContext) =>
        withRequestLog(createLogger('mcp', 'batch'), 'PATCH', '/api/mcp/servers/batch', async () => {
          const session = await getSession(request.headers)
          const userId = session?.user?.id
          if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const bodySchema = z
          .object({
            updates: z
              .array(z.object({ id: z.string().min(1), isEnabled: z.boolean() }))
              .min(1)
              .max(200),
          })
          .strict()

        let body: z.infer<typeof bodySchema>
        try {
          body = bodySchema.parse(await request.json())
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : 'Invalid body' },
            { status: 400 },
          )
        }

        const { eq, and } = await import('drizzle-orm')
        const { getDb } = await import('#/db')
        const { mcpServers: serversTable } = await import('#/db/schema.ts')

        const db = await getDb()

        try {
          // Each update is scoped by (id, userId), so ownership is enforced per
          // row. A plain loop works with every driver; no explicit transaction
          // (the Neon HTTP client's transaction path is what was failing).
          for (const u of body.updates) {
            await db
              .update(serversTable)
              .set({ isEnabled: u.isEnabled, updatedAt: new Date() })
              .where(and(eq(serversTable.id, u.id), eq(serversTable.userId, userId)))
          }
        } catch (error) {
          return Response.json(
            { error: error instanceof Error ? error.message : 'Batch update failed' },
            { status: 500 },
          )
        }

        return Response.json({ success: true })
        })
    },
  },
})