/**
 * /api/threads/$id/publish — publish, republish or retract a thread.
 *
 * POST   body { uptoMessageId?: string }
 *        Snapshots the thread up to (and including) that message into
 *        `shared_threads` and returns { slug, url }. Idempotent per thread:
 *        republishing reuses the same slug and rewrites the snapshot.
 *
 * DELETE retracts. The snapshot and slug survive so republishing restores the
 *        same link; `retracted_at` is what makes it unavailable.
 *
 * Owner-scoped. Reading the published result is `/api/share/$slug`, which has
 * no session at all.
 */
import { createFileRoute } from '@tanstack/react-router'
import type { ServerRouteContext } from '#/lib/api-route.ts'
import { getSession } from '#/lib/auth.ts'

export const Route = createFileRoute('/api/threads/$id/publish')({
  server: {
    handlers: {
      POST: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { uptoMessageId?: string } = {}
        try {
          body = (await request.json()) as typeof body
        } catch {
          // No body is valid: "publish everything so far".
        }

        const { publishThread } = await import('#/lib/db/threads.ts')
        const published = await publishThread(userId, params.id ?? '', body.uptoMessageId)
        if (!published) {
          return Response.json(
            { error: 'Nothing to publish, or the message does not belong to this chat' },
            { status: 400 },
          )
        }

        // A republish that would produce an identical snapshot is refused: it
        // would add a version indistinguishable from the last one, and the
        // version list is what a reader navigates. 409, not 400 — the request
        // is well-formed, the state simply has nothing new to say.
        if (published.unchanged) {
          return Response.json(
            {
              error: 'Nothing has changed since the last version',
              unchanged: true,
              shareSlug: published.slug,
              version: published.version,
            },
            { status: 409 },
          )
        }

        return Response.json({
          success: true,
          shareSlug: published.slug,
          version: published.version,
          publishedAt: published.publishedAt,
          url: `/s/${published.slug}`,
        })
      },

      DELETE: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        // `?version=N` retracts one snapshot; without it, the whole publication
        // goes dark and the slug stops resolving.
        const versionParam = new URL(request.url).searchParams.get('version')
        const version = versionParam ? Number(versionParam) : undefined
        if (versionParam && (!Number.isInteger(version) || (version ?? 0) < 1)) {
          return Response.json({ error: 'Invalid version' }, { status: 400 })
        }

        const { unpublishThread } = await import('#/lib/db/threads.ts')
        const ok = await unpublishThread(userId, params.id ?? '', version)
        if (!ok) return Response.json({ error: 'Not found' }, { status: 404 })
        return Response.json({ success: true })
      },

      /**
       * The publish studio's history: every version, newest first, retracted
       * ones included. `published` is false when the thread has no publication
       * at all (as opposed to one that has been retracted).
       */
      GET: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        const { getOwnedShareVersions } = await import('#/lib/db/threads.ts')
        const history = await getOwnedShareVersions(userId, params.id ?? '')
        if (!history) {
          return Response.json({ published: false, slug: null, versions: [] })
        }
        return Response.json({
          published: true,
          slug: history.slug,
          currentVersion: history.currentVersion,
          versions: history.versions.map((v) => ({
            version: v.version,
            createdAt: v.createdAt.toISOString(),
            retractedAt: v.retractedAt ? v.retractedAt.toISOString() : null,
            messageCount: v.messageCount,
            title: v.title,
          })),
        })
      },

      /** Un-retracts a single version, so it is reachable at its own link again. */
      PATCH: async ({ request, params }: ServerRouteContext) => {
        const session = await getSession(request.headers)
        const userId = session?.user?.id
        if (!userId) return Response.json({ error: 'Sign in required' }, { status: 401 })

        let body: { restoreVersion?: number } = {}
        try {
          body = (await request.json()) as typeof body
        } catch {
          return Response.json({ error: 'Invalid body' }, { status: 400 })
        }
        const version = Number(body.restoreVersion)
        if (!Number.isInteger(version) || version < 1) {
          return Response.json({ error: 'Invalid version' }, { status: 400 })
        }

        const { restoreThreadVersion } = await import('#/lib/db/threads.ts')
        const ok = await restoreThreadVersion(userId, params.id ?? '', version)
        if (!ok) return Response.json({ error: 'Not found' }, { status: 404 })
        return Response.json({ success: true })
      },
    },
  },
})
