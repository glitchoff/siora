/**
 * /api/admin/email — the admin email studio's backend.
 *
 *   GET  → { configured, from, counts }  — is sending possible, what From
 *          address, how many users each segment holds.
 *   POST → send a campaign (one address, a pasted list, or a segment).
 *
 * ── Gating ──
 *
 * `requireAdmin(request.headers)` runs BEFORE any email/DB module is
 * imported, so a non-admin request never touches a credential, the database
 * or the mail provider. The session email is also the "copy to me" address —
 * the client cannot redirect the copy to someone else, because the server
 * decides it.
 *
 * ── No history table ──
 *
 * A send returns its full report (sent / failed + the failing addresses) and
 * the page renders it. Nothing is persisted; see `admin-email.ts`.
 */
import { createFileRoute } from '@tanstack/react-router'
// Type-only: erased at compile time, so the server-only module never reaches
// the client bundle. The runtime import happens inside the handlers.
import type { Segment } from '../../../lib/admin-email'

export const Route = createFileRoute('/api/admin/email')({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        const { isEmailConfigured, resolveFromAddress, resolveEmailTransport } = await import(
          '../../../lib/email'
        )
        const { segmentCounts } = await import('../../../lib/admin-email')

        const configured = await isEmailConfigured()
        const from = await resolveFromAddress()
        const transport = await resolveEmailTransport()

        let counts = { all: 0, free: 0, pro: 0, recent: 0 }
        try {
          counts = await segmentCounts()
        } catch (err) {
          console.error('[api/admin/email] counts failed', err)
        }

        return Response.json({
          configured,
          from: `${from.name} <${from.email}>`,
          transport,
          counts,
          adminEmail: gate.adminEmail,
        })
      },

      POST: async ({ request }: { request: Request }) => {
        const { requireAdmin, adminError } = await import('../../../lib/admin-server')
        const gate = await requireAdmin(request.headers)
        if (!gate.ok) return adminError(gate.status)

        let body: {
          to?: string
          segment?: string
          subject?: string
          body?: string
          copyToAdmin?: boolean
        }

        try {
          body = await request.json()
        } catch {
          return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
        }

        const subject = (body.subject ?? '').trim()
        const message = (body.body ?? '').trim()

        if (!subject) {
          return Response.json({ error: 'Subject is required' }, { status: 400 })
        }
        if (!message) {
          return Response.json({ error: 'Message body is required' }, { status: 400 })
        }
        if (subject.length > 200 || message.length > 20_000) {
          return Response.json({ error: 'Subject or body is too long' }, { status: 400 })
        }

        const {
          parseRecipients,
          resolveSegment,
          sendCampaign,
          MAX_RECIPIENTS,
        } = await import('../../../lib/admin-email')

        const recipients: { email: string; name: string }[] = []
        const invalid: string[] = []
        let truncated = false

        // A segment is a list on its own; a pasted list can ride along with it.
        const segment = body.segment as Segment | undefined
        if (segment) {
          // Ask for one more than the cap so we can tell "exactly at the cap"
          // apart from "there are more people than we will send to".
          const list = await resolveSegment(segment, MAX_RECIPIENTS + 1)
          if (list.length > MAX_RECIPIENTS) {
            truncated = true
            recipients.push(...list.slice(0, MAX_RECIPIENTS))
          } else {
            recipients.push(...list)
          }
        }

        if (body.to) {
          const parsed = parseRecipients(body.to)
          recipients.push(...parsed.valid.map((email) => ({ email, name: '' })))
          invalid.push(...parsed.invalid)
        }

        // De-duplicate across segment + pasted list.
        const seen = new Set<string>()
        const unique = recipients.filter((r) => {
          const key = r.email.toLowerCase()
          if (seen.has(key)) return false
          seen.add(key)
          return true
        })

        if (unique.length === 0) {
          return Response.json(
            { error: 'No recipients. Pick a segment or enter at least one address.' },
            { status: 400 },
          )
        }

        const copyTo = body.copyToAdmin ? gate.adminEmail : null

        try {
          const report = await sendCampaign({
            recipients: unique,
            subject,
            body: message,
            copyTo,
            copyName: 'the admin',
          })
          return Response.json({ ok: true, report: { ...report, truncated }, invalid })
        } catch (err) {
          console.error('[api/admin/email] send failed', err)
          return Response.json(
            { error: err instanceof Error ? err.message : 'Send failed' },
            { status: 500 },
          )
        }
      },
    },
  },
})
