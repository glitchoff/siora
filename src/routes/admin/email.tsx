/**
 * /admin/email — the email studio.
 *
 * Send a message to one address, to a pasted list, or to a segment of the
 * user base, with a copy landing in the admin's own inbox so the send can be
 * eyeballed without waiting for a reply.
 *
 * ── What the server does that the client can't ──
 *
 * The "copy to me" address is the SESSION admin's email, resolved server-side
 * from the cookie. The client can only ask for a copy; it cannot redirect one.
 * Every request also re-checks the session (`requireAdmin`), because this
 * project runs with `spa: { enabled: true }` — a client-side gate is a UI
 * hint, never a permission check.
 *
 * ── No history table ──
 *
 * A send returns a report (sent / failed + the failing addresses) which is
 * rendered below. Nothing is persisted, so there is no migration and no
 * table to read back.
 */
import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangleIcon, CheckIcon, MailIcon, SearchIcon, SendIcon, XIcon } from 'lucide-react'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Checkbox } from '#/components/ui/checkbox'
import { Input } from '#/components/ui/input'
import { NativeSelect, NativeSelectOption } from '#/components/ui/native-select'
import { Textarea } from '#/components/ui/textarea'
import { buildEmailHtml } from '#/lib/email-html'
import { useTestFilter } from '#/lib/admin-test-filter'
import { useUser } from '#/lib/use-user'
import { Loading, PageHeader, PageShell, Panel, Stat, StatGrid } from './-_components'

export const Route = createFileRoute('/admin/email')({
  component: AdminEmail,
})

type Mode = 'single' | 'mass'

interface CampaignReport {
  total: number
  sent: number
  failed: number
  failures: { email: string; error: string }[]
  truncated: boolean
  copiedTo?: string
}

interface Config {
  configured: boolean
  from: string
  transport: 'api' | 'binding' | 'none'
  counts: { all: number; free: number; pro: number; recent: number }
  adminEmail: string
}

interface UserHit {
  id: string
  name: string
  email: string
  plan: string | null
}

const SEGMENT_OPTIONS = [
  { value: 'all', label: 'Everyone' },
  { value: 'free', label: 'Free' },
  { value: 'pro', label: 'Pro + Max' },
  { value: 'recent', label: 'Joined this week' },
] as const

function AdminEmail() {
  const { user } = useUser()
  const [config, setConfig] = useState<Config | null>(null)
  const [configError, setConfigError] = useState<string | null>(null)

  const [mode, setMode] = useState<Mode>('single')
  const [to, setTo] = useState('')
  const [segment, setSegment] = useState<'all' | 'free' | 'pro' | 'recent'>('all')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [copyToAdmin, setCopyToAdmin] = useState(true)
  const [confirmed, setConfirmed] = useState(false)
  const [showPreview, setShowPreview] = useState(false)

  const [sending, setSending] = useState(false)
  const [report, setReport] = useState<CampaignReport | null>(null)
  const [sendError, setSendError] = useState<string | null>(null)
  const [invalidAddresses, setInvalidAddresses] = useState<string[]>([])

  const [search, setSearch] = useState('')
  const [hits, setHits] = useState<UserHit[]>([])

  useEffect(() => {
    const ac = new AbortController()
    ;(async () => {
      try {
        const res = await fetch('/api/admin/email', { signal: ac.signal })
        if (res.status === 401 || res.status === 403) return
        if (!res.ok) throw new Error(`Failed to load (${res.status})`)
        setConfig((await res.json()) as Config)
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        setConfigError(err instanceof Error ? err.message : 'Failed to load')
      }
    })()
    return () => ac.abort()
  }, [])

  // Debounced user lookup so the admin can find "any user" by name or email
  // instead of hunting for an address.
  useEffect(() => {
    const q = search.trim()
    if (q.length < 2) {
      setHits([])
      return
    }
    const ac = new AbortController()
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/users?search=${encodeURIComponent(q)}`, {
          signal: ac.signal,
        })
        if (!res.ok) return
        const text = await res.text()
        const rows: UserHit[] = []
        for (const line of text.split('\n')) {
          if (!line.trim()) continue
          try {
            const frame = JSON.parse(line) as { type?: string; rows?: UserHit[] }
            if (frame.type === 'chunk' && frame.rows) rows.push(...frame.rows)
          } catch {
            // A partial frame — ignore it, the stream will deliver the rest.
          }
        }
        setHits(useTestFilter.getState().filterRows(rows).slice(0, 6))
      } catch {
        // Aborted or offline — leave the previous results in place.
      }
    }, 250)
    return () => {
      clearTimeout(t)
      ac.abort()
    }
  }, [search])

  const extraAddresses = useMemo(
    () =>
      to
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean),
    [to],
  )

  const segmentCount = config?.counts[segment] ?? 0
  const estimatedRecipients = mode === 'mass' ? segmentCount + extraAddresses.length : extraAddresses.length
  const isMass = mode === 'mass'

  const preview = useMemo(
    () => buildEmailHtml(subject || '(subject)', body || ''),
    [subject, body],
  )

  async function send() {
    setSending(true)
    setSendError(null)
    setReport(null)
    setInvalidAddresses([])
    try {
      const res = await fetch('/api/admin/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: mode === 'single' ? to : extraAddresses.join(', '),
          segment: mode === 'mass' ? segment : undefined,
          subject,
          body,
          copyToAdmin,
        }),
      })
      const data = (await res.json().catch(() => ({}))) as {
        report?: CampaignReport
        invalid?: string[]
        error?: string
      }
      if (!res.ok) {
        setSendError(data.error ?? `Failed to send (${res.status})`)
        return
      }
      setReport(data.report ?? null)
      setInvalidAddresses(data.invalid ?? [])
      setConfirmed(false)
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Failed to send')
    } finally {
      setSending(false)
    }
  }

  const canSend =
    Boolean(config?.configured) &&
    subject.trim().length > 0 &&
    body.trim().length > 0 &&
    estimatedRecipients > 0 &&
    (!isMass || confirmed) &&
    !sending

  return (
    <PageShell>
      <PageHeader
        title="Email"
        subtitle="Send a message to any user, or to a segment of the user base."
      />

      {configError ? (
        <p className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-center text-sm text-destructive">
          {configError}
        </p>
      ) : !config ? (
        <Loading label="Loading email settings…" />
      ) : (
        <>
          <StatGrid>
            <div className="rounded-2xl border border-[var(--line)]/40 bg-[var(--surface)]/60 px-4 py-3 shadow-sm backdrop-blur-xl">
              <p className="text-xs font-medium text-muted-foreground">From</p>
              <p className="mt-0.5 truncate text-sm font-semibold">{config.from}</p>
              <p className="mt-0.5 text-[0.7rem] text-muted-foreground">
                {config.transport === 'api'
                  ? 'Cloudflare Email API'
                  : config.transport === 'binding'
                    ? 'EMAIL binding'
                    : 'not configured'}
              </p>
            </div>
            <Stat label="Everyone" value={config.counts.all} />
            <Stat label="Free" value={config.counts.free} />
            <Stat label="Pro + Max" value={config.counts.pro} />
          </StatGrid>

          {!config.configured && (
            <p className="rounded-2xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              The <code className="text-xs">EMAIL</code> binding is missing, so
              sending is not possible right now.
            </p>
          )}

          <Panel title="Compose">
            <div className="flex flex-col gap-4 p-4">
              {/* mode */}
              <div className="flex gap-1.5">
                <Button
                  variant={mode === 'single' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setMode('single')}
                >
                  <MailIcon className="size-3.5" />
                  One person
                </Button>
                <Button
                  variant={mode === 'mass' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setMode('mass')}
                >
                  <SendIcon className="size-3.5" />
                  A whole segment
                </Button>
              </div>

              {/* segment */}
              {isMass && (
                <div className="flex flex-col gap-1.5">
                  <label className="text-sm font-medium" htmlFor="segment">
                    Segment
                  </label>
                  <NativeSelect
                    id="segment"
                    value={segment}
                    onChange={(e) => setSegment(e.target.value as typeof segment)}
                    className="w-full"
                  >
                    {SEGMENT_OPTIONS.map((s) => (
                      <NativeSelectOption key={s.value} value={s.value}>
                        {s.label} — {config.counts[s.value].toLocaleString()}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  <p className="text-xs text-muted-foreground">
                    {segmentCount.toLocaleString()} user
                    {segmentCount === 1 ? '' : 's'} in this segment.
                  </p>
                </div>
              )}

              {/* recipients */}
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium" htmlFor="to">
                  {isMass ? 'Extra addresses (optional)' : 'To'}
                </label>
                <div className="flex gap-2">
                  <Input
                    id="to"
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                    placeholder={isMass ? 'paste addresses, comma separated' : 'someone@example.com'}
                  />
                  {!isMass && user?.email && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setTo(user.email)}
                    >
                      Me
                    </Button>
                  )}
                </div>

                {!isMass && (
                  <div className="relative">
                    <div className="relative">
                      <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Find a user by name or email…"
                        className="pl-8.5"
                      />
                    </div>
                    {hits.length > 0 && (
                      <div className="mt-1.5 overflow-hidden rounded-xl border border-[var(--line)]/40">
                        {hits.map((h) => (
                          <button
                            key={h.id}
                            type="button"
                            onClick={() => {
                              setTo(h.email)
                              setSearch('')
                              setHits([])
                            }}
                            className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-muted"
                          >
                            <span className="truncate">
                              {h.name || '—'}{' '}
                              <span className="text-muted-foreground">{h.email}</span>
                            </span>
                            {h.plan && h.plan !== 'free' && (
                              <Badge variant="outline">{h.plan}</Badge>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* subject */}
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium" htmlFor="subject">
                  Subject
                </label>
                <Input
                  id="subject"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="What's this about?"
                />
              </div>

              {/* body */}
              <div className="flex flex-col gap-1.5">
                <label className="text-sm font-medium" htmlFor="body">
                  Message
                </label>
                <Textarea
                  id="body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={9}
                  placeholder="Write the message. {{name}} and {{email}} are replaced per recipient."
                  className="min-h-40 font-[var(--font-mono)] text-sm"
                />
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    <code className="text-[0.7rem]">{'{{name}}'}</code> and{' '}
                    <code className="text-[0.7rem]">{'{{email}}'}</code> are replaced
                    per recipient.
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() => setShowPreview((v) => !v)}
                  >
                    {showPreview ? 'Hide preview' : 'Preview'}
                  </Button>
                </div>
              </div>

              {showPreview && (
                <iframe
                  title="Email preview"
                  sandbox=""
                  srcDoc={preview}
                  className="h-96 w-full rounded-2xl border border-[var(--line)]/40 bg-[#09090b]"
                />
              )}

              {/* options */}
              <div className="flex flex-col gap-2 border-t border-[var(--line)]/40 pt-3">
                <label className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={copyToAdmin}
                    onCheckedChange={(v) => setCopyToAdmin(v === true)}
                  />
                  <span>
                    Send a copy to {config.adminEmail}
                  </span>
                </label>

                {isMass && (
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={confirmed}
                      onCheckedChange={(v) => setConfirmed(v === true)}
                    />
                    <span className="text-muted-foreground">
                      I know this goes to{' '}
                      <span className="font-medium text-foreground">
                        {estimatedRecipients.toLocaleString()}
                      </span>{' '}
                      people.
                    </span>
                  </label>
                )}
              </div>

              <div className="flex items-center gap-3">
                <Button onClick={send} disabled={!canSend}>
                  {sending ? 'Sending…' : 'Send email'}
                </Button>
                <span className="text-xs text-muted-foreground">
                  {estimatedRecipients.toLocaleString()} recipient
                  {estimatedRecipients === 1 ? '' : 's'}
                </span>
              </div>

              {sendError && (
                <p className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {sendError}
                </p>
              )}

              {invalidAddresses.length > 0 && (
                <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-600 dark:text-amber-400">
                  Skipped {invalidAddresses.length} invalid address
                  {invalidAddresses.length === 1 ? '' : 'es'}:{' '}
                  {invalidAddresses.join(', ')}
                </p>
              )}
            </div>
          </Panel>

          {report && (
            <Panel title="Last send">
              <div className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge className="bg-[var(--lagoon)]/15 text-[var(--lagoon-deep)]">
                    <CheckIcon className="size-3" />
                    {report.sent} sent
                  </Badge>
                  {report.failed > 0 && (
                    <Badge variant="outline" className="border-destructive/40 text-destructive">
                      <AlertTriangleIcon className="size-3" />
                      {report.failed} failed
                    </Badge>
                  )}
                  <span className="text-muted-foreground">
                    {report.total} recipient{report.total === 1 ? '' : 's'}
                    {report.copiedTo ? ` · copy to ${report.copiedTo}` : ''}
                  </span>
                </div>

                {report.truncated && (
                  <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-600 dark:text-amber-400">
                    The segment was larger than the 500-recipient cap — the
                    newest 500 were sent.
                  </p>
                )}

                {report.failures.length > 0 && (
                  <ul className="flex flex-col gap-1 text-xs text-muted-foreground">
                    {report.failures.map((f) => (
                      <li key={f.email} className="flex items-center gap-2">
                        <XIcon className="size-3 text-destructive" />
                        <span className="font-mono">{f.email}</span>
                        <span className="truncate">{f.error}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Panel>
          )}
        </>
      )}
    </PageShell>
  )
}
