/**
 * Email sending — Cloudflare `send_email` binding.
 *
 * Two entry points, deliberately different in error behaviour:
 *
 * - `sendEmail()` — NEVER throws. It logs and returns `{ messageId: null }`.
 *   This is what lifecycle emails (welcome, subscription) want: a failed
 *   welcome email must not break a signup.
 * - `sendEmailStrict()` — THROWS. The admin email studio needs to know that
 *   *this* recipient failed, so a campaign can report per-recipient failures.
 *
 * ── The From address ──
 *
 * `wrangler.jsonc` declares `send_email.allowed_sender_addresses`:
 * `welcome@sioralabs.com` and `noreply@sioralabs.com`. The Cloudflare Email
 * Service REJECTS anything else, so the default lives in that allowlist.
 * `EMAIL_FROM` can override it (accepts `Name <a@b.c>` or a bare address) —
 * but if it points outside the allowlist, every send fails at the provider.
 */
import { getBindings } from '#/lib/bindings'

export interface SendEmailParams {
  to: string | string[]
  subject: string
  html: string
  text: string
  /** Overrides the resolved From address. */
  from?: { email: string; name: string }
}

export interface EmailSendResult {
  messageId: string | null
}

export interface FromAddress {
  email: string
  name: string
}

/** Fallback sender — must stay inside `allowed_sender_addresses`. */
const DEFAULT_FROM: FromAddress = {
  email: 'noreply@sioralabs.com',
  name: 'Siora',
}

/**
 * Parse a `From` value into a pair.
 *
 * Accepts `Name <a@b.c>`, `<a@b.c>` and a bare `a@b.c`. Returns null for
 * anything unusable so the caller can fall back to the default.
 */
export function parseFromAddress(raw?: string | null): FromAddress | null {
  const value = (raw ?? '').trim()
  if (!value) return null

  const angled = value.match(/^(.*?)<([^>]+)>$/)
  if (angled) {
    const email = angled[2].trim()
    const name = angled[1].trim().replace(/^["']|["']$/g, '')
    if (!email) return null
    return { email, name: name || DEFAULT_FROM.name }
  }

  if (!value.includes('@')) return null
  return { email: value, name: DEFAULT_FROM.name }
}

/** The From address this deployment sends as. */
export async function resolveFromAddress(): Promise<FromAddress> {
  const bindings = await getBindings()
  const parsed = parseFromAddress(bindings.EMAIL_FROM) ?? DEFAULT_FROM
  // `EMAIL_FROM_NAME` is optional; when it is set it wins over the name
  // embedded in `EMAIL_FROM` (a bare address has no name of its own).
  const name = (bindings.EMAIL_FROM_NAME ?? '').trim()
  return name ? { ...parsed, name } : parsed
}

/** True when the `EMAIL` binding exists, i.e. sending is possible at all. */
export async function isEmailConfigured(): Promise<boolean> {
  const { EMAIL, CLOUDFLARE_EMAIL_API_KEY, CLOUDFLARE_ACCOUNT_ID } = await getBindings()
  return Boolean(EMAIL || (CLOUDFLARE_EMAIL_API_KEY && CLOUDFLARE_ACCOUNT_ID))
}

/**
 * Which transport a send would use.
 *
 * `api` — the Cloudflare Email Sending REST API. Chosen when
 * `CLOUDFLARE_EMAIL_API_KEY` + `CLOUDFLARE_ACCOUNT_ID` are set. This is the
 * only transport that actually delivers in `wrangler dev`: miniflare
 * SIMULATES the `EMAIL` binding (it writes the message to
 * `.wrangler/tmp/email/` and stops there), so a local test through the
 * binding never reaches an inbox.
 *
 * `binding` — the `EMAIL` send_email binding (production default).
 */
export async function resolveEmailTransport(): Promise<'api' | 'binding' | 'none'> {
  const { EMAIL, CLOUDFLARE_EMAIL_API_KEY, CLOUDFLARE_ACCOUNT_ID } = await getBindings()
  if (CLOUDFLARE_EMAIL_API_KEY && CLOUDFLARE_ACCOUNT_ID) return 'api'
  if (EMAIL) return 'binding'
  return 'none'
}

/**
 * Send via the Cloudflare Email Sending REST API.
 *
 * `POST /accounts/{account_id}/email/sending/send` with a bearer token.
 * Ported from siora-chat's `lib/email/email-service.ts` (which used the
 * `cloudflare` SDK); we call `fetch` directly so the Worker bundle does not
 * carry the whole SDK.
 */
async function sendViaApi(params: {
  to: string[]
  subject: string
  html: string
  text: string
  from: FromAddress
}): Promise<{ messageId: string | null }> {
  const { CLOUDFLARE_EMAIL_API_KEY, CLOUDFLARE_ACCOUNT_ID } = await getBindings()
  if (!CLOUDFLARE_EMAIL_API_KEY || !CLOUDFLARE_ACCOUNT_ID) {
    throw new Error('Cloudflare Email API is not configured.')
  }

  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/email/sending/send`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${CLOUDFLARE_EMAIL_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: params.from.email,
        to: params.to,
        subject: params.subject,
        html: params.html,
        text: params.text,
      }),
    },
  )

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`Cloudflare email API ${res.status}${detail ? `: ${detail}` : ''}`)
  }

  const json = (await res.json().catch(() => ({}))) as {
    result?: { message_id?: string }
  }
  return { messageId: json.result?.message_id ?? null }
}

/**
 * Send one message, throwing on any failure.
 *
 * Use this when the caller must know the outcome (admin tooling, a campaign
 * report). For lifecycle emails use `sendEmail()` instead.
 */
export async function sendEmailStrict({
  to,
  subject,
  html,
  text,
  from,
}: SendEmailParams): Promise<EmailSendResult> {
  const recipients = (Array.isArray(to) ? to : [to]).map((r) => r.trim()).filter(Boolean)
  if (recipients.length === 0) {
    throw new Error('No recipients.')
  }

  const resolvedFrom = from ?? (await resolveFromAddress())
  const transport = await resolveEmailTransport()

  if (transport === 'api') {
    return sendViaApi({ to: recipients, subject, html, text, from: resolvedFrom })
  }

  const { EMAIL } = await getBindings()
  if (!EMAIL) {
    throw new Error(
      'Email is not configured: set the EMAIL binding, or CLOUDFLARE_EMAIL_API_KEY + CLOUDFLARE_ACCOUNT_ID.',
    )
  }

  const result = await EMAIL.send({
    to: recipients,
    from: resolvedFrom,
    subject,
    html,
    text,
  })

  return { messageId: result.messageId ?? null }
}

/**
 * Send one message, never throwing.
 *
 * A failure here is a missing signup email, not a broken request, so it is
 * logged and swallowed.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
  from,
}: SendEmailParams): Promise<EmailSendResult> {
  const recipients = Array.isArray(to) ? to : [to]
  try {
    return await sendEmailStrict({ to, subject, html, text, from })
  } catch (err) {
    console.error(
      `Failed to send to=${recipients.join(', ')} subject="${subject}"`,
      err instanceof Error ? err.message : err,
    )
    return { messageId: null }
  }
}
