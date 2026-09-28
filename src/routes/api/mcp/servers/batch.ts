/**
 * /api/mcp/servers/batch — apply many enable/disable updates.
 *
 * Body: { updates: [{ id, isEnabled }] }. Every id is scoped to the caller.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'
import { z } from 'zod'
import { createLogger } from '#/lib/logger'

export const Route = createFileRoute('/api/mcp/servers/batch')({
  server: {
    handlers: {
      PATCH: async ({ request }: ServerRouteContext) => {
        const log = createLogger('mcp', 'batch')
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
          log.error('invalid body', error)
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
          // row. A plain loop keeps it working on the Neon HTTP driver (the
          // transaction path was returning 500).
          for (const u of body.updates) {
            await db
              .update(serversTable)
              .set({ isEnabled: u.isEnabled, updatedAt: new Date() })
              .where(and(eq(serversTable.id, u.id), eq(serversTable.userId, userId)))
          }
        } catch (error) {
          log.error('update failed', error)
          return Response.json(
            { error: error instanceof Error ? error.message : 'Batch update failed' },
            { status: 500 },
          )
        }

        log.info({ updates: body.updates.map(u => ({ id: u.id, isEnabled: u.isEnabled })) })
        return Response.json({ success: true })
      },
    },
  },
})