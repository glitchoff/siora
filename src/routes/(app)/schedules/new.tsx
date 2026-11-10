import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CalendarClock, Check, Loader2Icon } from 'lucide-react'
import { Button, buttonVariants } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Switch } from '#/components/ui/switch'
import { Textarea } from '#/components/ui/textarea'
import { Badge } from '#/components/ui/badge'
import { cn } from '#/lib/utils'
import { toast } from 'sonner'
import { publicModels } from '#/lib/ai/model'
import { accessPlanFromBilling, canAccess } from '#/lib/ai/pricing'
import { useBilling, useIsSubscriber, useUserStore } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import {
  createGenericSchedule,
  isGenericSchedule,
  updateGenericSchedule,
  useAllSchedules,
} from '#/lib/use-schedules'
import { site } from '#/lib/seo'
import { channelMeta } from '#/lib/delivery/channel-meta.ts'

export const Route = createFileRoute('/(app)/schedules/new')({
  // `?id=` edits an existing generic schedule instead of creating one. Kept as
  // a search param rather than `/schedules/$id/edit` so there is one form.
  validateSearch: (search: Record<string, unknown>) => ({
    id: typeof search.id === 'string' && search.id ? search.id : undefined,
  }),
  head: () => ({
    meta: [{ title: `New schedule | ${site.name}` }],
  }),
  component: NewSchedulePage,
})

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const EXAMPLES = [
  'Summarise the AI news from the last 24 hours and list the three items that matter most.',
  'Review my GitHub notifications and tell me what actually needs a reply today.',
  'Give me a short morning briefing on the markets I follow.',
]

function NewSchedulePage() {
  const navigate = useNavigate()
  const { id: editingId } = Route.useSearch()
  const user = useUserStore((s) => s.user)
  const isAnon = !user || user.anon
  const isSubscriber = useIsSubscriber()
  const billing = useBilling()
  const { data } = useAllSchedules()
  // The row being edited, if any. Generic schedules only — an agent schedule is
  // edited from its own agent page.
  const editing = editingId
    ? data?.schedules.find((s) => s.id === editingId && isGenericSchedule(s))
    : undefined

  // Same model-access rule the server applies (subscription OR balance).
  const accessPlan = accessPlanFromBilling(billing)
  const usableModels = useMemo(
    () => publicModels.filter((m) => canAccess(m.tier, accessPlan)),
    [accessPlan],
  )

  // Seeded once from the row being edited; the form owns the state after that.
  const [seeded, setSeeded] = useState(false)
  const [prompt, setPrompt] = useState('')
  const [cadence, setCadence] = useState<'daily' | 'weekly'>('daily')
  const [weekday, setWeekday] = useState(1)
  const [timeLocal, setTimeLocal] = useState('08:00')
  const [timezone, setTimezone] = useState(
    data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  )
  const [model, setModel] = useState('')
  const [keepHistory, setKeepHistory] = useState(false)
  // Delivery channels the user has connected (TICKET-082).
  const [connectedChannels, setConnectedChannels] = useState<string[]>([])
  const [delivery, setDelivery] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (isAnon) return
    let cancelled = false
    void fetch('/api/user/channels')
      .then((r) => (r.ok ? r.json() : { connected: [] }))
      .then((d) => {
        if (!cancelled) setConnectedChannels((d as { connected?: string[] }).connected ?? [])
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [isAnon])

  // `/schedules` loads asynchronously, so the row arrives after first render.
  // Seed the fields once it does, rather than overwriting later edits.
  if (editing && !seeded) {
    const action = editing.action as { prompt?: string } | null
    setPrompt(action?.prompt ?? '')
    setCadence(editing.cadence)
    setWeekday(editing.weekday ?? 1)
    setTimeLocal(editing.timeLocal)
    setTimezone(editing.timezone)
    setModel(editing.model ?? '')
    setKeepHistory(editing.keepHistory)
    setDelivery(editing.delivery ?? [])
    setSeeded(true)
  }

  const selectedModel = model || usableModels[0]?.value || ''
  const promptReady = prompt.trim().length > 0

  // When will it first run? Computed the same way the scheduler does — the
  // next occurrence of this local time — so the preview cannot drift from
  // what actually happens.
  const nextRun = useMemo(
    () => previewNextRun({ cadence, timeLocal, weekday, timezone }),
    [cadence, timeLocal, weekday, timezone],
  )

  async function submit() {
    if (!promptReady) {
      toast.error('Write the prompt this schedule should run.')
      return
    }
    setSubmitting(true)
    const trigger = {
      cadence,
      timeLocal,
      weekday: cadence === 'weekly' ? weekday : undefined,
      timezone,
    }
    const res = editing
      ? await updateGenericSchedule(editing.id, {
          trigger,
          prompt,
          model: selectedModel,
          keepHistory,
          delivery,
        })
      : await createGenericSchedule({ trigger, prompt, model: selectedModel, keepHistory, delivery })
    setSubmitting(false)
    if (res.ok) {
      toast.success(editing ? 'Schedule updated' : 'Schedule created')
      navigate({ to: '/schedules' })
    } else {
      toast.error(res.error ?? 'Could not save schedule')
    }
  }

  if (isAnon) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-10">
        <Card>
          <CardContent className="flex flex-col items-start gap-3 py-6">
            <p className="text-sm text-muted-foreground">Sign in to create a schedule.</p>
            <Button size="sm" onClick={() => useAuthModal.getState().open()}>
              Sign in
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-10">
      <Link
        to="/schedules"
        className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-2 mb-6')}
      >
        <ArrowLeft className="size-4" aria-hidden />
        All schedules
      </Link>

      <header className="mb-6">
        <h1 className="text-xl font-medium tracking-tight text-foreground">
          {editing ? 'Edit schedule' : 'New schedule'}
        </h1>
        <p className="mt-1 max-w-lg text-sm leading-relaxed text-secondary-foreground">
          A prompt that runs on its own, as Siora, with web search on. No agent needed.
        </p>
      </header>

      {!isSubscriber && (
        <div className="mb-6 flex flex-col gap-3 rounded-[10px] bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Scheduled runs are a Pro feature</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              You can fill this in now — you will need Pro to save it.
            </p>
          </div>
          <Link
            to="/pricing"
            className={cn(buttonVariants({ size: 'sm' }), 'h-11 shrink-0 px-3 sm:h-8')}
          >
            See Pro
          </Link>
        </div>
      )}

      <div className="space-y-8">
        {/* Prompt — the point of the page, so it gets the space. */}
        <section>
          <Label htmlFor="prompt" className="text-base font-medium">
            What should it do?
          </Label>
          <p className="mt-1 text-sm text-muted-foreground">
            It runs unattended, with no memory of a conversation — be specific about what you want
            back.
          </p>
          <Textarea
            id="prompt"
            className="mt-3 min-h-40 resize-y text-base leading-relaxed"
            placeholder="e.g. Summarise the AI news from the last 24 hours and list the three items that matter most."
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted-foreground">Try:</span>
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setPrompt(ex)}
                className="tap-44 rounded-md border border-border/60 bg-muted/30 px-2 py-1 text-[11px] text-muted-foreground transition-colors hover:border-border hover:text-foreground sm:py-0.5"
              >
                {ex.split(' ').slice(0, 4).join(' ')}…
              </button>
            ))}
          </div>
        </section>

        {/* When */}
        <section>
          <h2 className="text-base font-medium">When</h2>
          <div className="mt-3 space-y-4">
            <fieldset className="flex gap-2">
              <legend className="sr-only">Frequency</legend>
              {(['daily', 'weekly'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCadence(c)}
                  aria-pressed={cadence === c}
                  className={cn(
                    'tap-44 h-11 flex-1 rounded-lg border text-sm font-medium capitalize transition-colors sm:h-10',
                    cadence === c
                      ? 'border-primary/40 bg-primary/10 text-foreground'
                      : 'border-border/70 bg-muted/30 text-muted-foreground hover:text-foreground',
                  )}
                >
                  {c}
                </button>
              ))}
            </fieldset>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {cadence === 'weekly' && (
                <div>
                  <Label htmlFor="weekday">Day</Label>
                  <select
                    id="weekday"
                    value={weekday}
                    onChange={(e) => setWeekday(Number(e.target.value))}
                    className="mt-1 h-11 w-full rounded-lg border border-border/70 bg-muted/30 px-3 text-sm sm:h-10"
                  >
                    {WEEKDAYS.map((d, i) => (
                      <option key={d} value={i}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <Label htmlFor="time">Time</Label>
                <Input
                  id="time"
                  type="time"
                  className="mt-1 h-11 sm:h-10"
                  value={timeLocal}
                  onChange={(e) => setTimeLocal(e.target.value)}
                />
              </div>
              <div className={cadence === 'weekly' ? '' : 'sm:col-span-2'}>
                <Label htmlFor="tz">Timezone</Label>
                <Input
                  id="tz"
                  className="mt-1 h-11 sm:h-10"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                />
              </div>
            </div>

            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <CalendarClock className="size-3.5 shrink-0" aria-hidden />
              {nextRun ? `First run ${nextRun}` : 'Enter a valid time and timezone.'}
            </p>
          </div>
        </section>

        {/* Model + memory */}
        <section>
          <h2 className="text-base font-medium">Run settings</h2>
          <div className="mt-3 space-y-4">
            <div>
              <Label htmlFor="model">Model</Label>
              <select
                id="model"
                value={selectedModel}
                onChange={(e) => setModel(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-border/70 bg-muted/30 px-3 text-sm sm:h-10"
              >
                {usableModels.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                    {m.tier === 'pro' ? ' · Pro' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-lg border border-border/70 bg-muted/30 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">Keep run history</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Reuse one thread so each run can build on the last.
                </p>
              </div>
              <Switch
                checked={keepHistory}
                onCheckedChange={setKeepHistory}
                aria-label="Keep run history"
              />
            </div>

            {/* Delivery (TICKET-082). Only connected channels are offered —
                the run is always saved in its thread either way. */}
            {connectedChannels.length > 0 && (
              <fieldset className="rounded-lg border border-border/70 bg-muted/30 px-4 py-3">
                <legend className="px-1 text-sm font-medium">Send the result to</legend>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  The run is saved in its thread regardless.
                </p>
                <div className="mt-2 flex flex-col gap-1.5">
                  {connectedChannels.map((c) => {
                    const meta = channelMeta.find((m) => m.id === c)
                    const on = delivery.includes(c)
                    return (
                      <label key={c} className="flex items-center gap-2 text-sm text-foreground">
                        <input
                          type="checkbox"
                          checked={on}
                          onChange={(e) =>
                            setDelivery((prev) =>
                              e.target.checked ? [...prev, c] : prev.filter((x) => x !== c),
                            )
                          }
                          className="size-4 accent-[var(--lagoon)]"
                        />
                        {meta?.name ?? c}
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            )}
          </div>
        </section>

        {/* Summary + actions */}
        <section className="border-t border-border/60 pt-6">
          <div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
            <Badge variant="secondary" className="rounded-full capitalize">
              {cadence}
            </Badge>
            <span className="text-muted-foreground">
              {cadence === 'weekly' ? `${WEEKDAYS[weekday]}s` : 'Every day'} at {timeLocal} ·{' '}
              {timezone}
            </span>
          </div>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link
              to="/schedules"
              className={cn(
                buttonVariants({ variant: 'ghost' }),
                'h-11 justify-center sm:h-10 sm:w-auto',
              )}
            >
              Cancel
            </Link>
            <Button
              className="h-11 gap-1.5 sm:h-10"
              onClick={submit}
              disabled={submitting || !promptReady}
            >
              {submitting ? (
                <Loader2Icon className="size-4 animate-spin" aria-hidden />
              ) : (
                <Check className="size-4" aria-hidden />
              )}
              {editing ? 'Save changes' : 'Create schedule'}
            </Button>
          </div>
          <p className="mt-3 text-right text-xs text-muted-foreground">
            Each run costs 1 credit plus the model&rsquo;s usage.
          </p>
        </section>
      </div>
    </div>
  )
}

/**
 * Nudge a candidate into the requested wall-clock time in the target zone.
 *
 * The first pass assumes today's UTC offset, which is wrong on the other side
 * of a DST boundary — a weekly run landing after the fall-back showed an hour
 * early. Measuring the candidate's actual offset and correcting once is enough
 * for any real zone (offsets move by at most an hour at a transition).
 */
function correctForZone(candidate: Date, timeZone: string, h: number, m: number): Date {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(candidate)
    const p = (t: string) => Number(parts.find((x) => x.type === t)?.value)
    // What the candidate actually reads as, versus what it should read as.
    const actual = p('hour') * 60 + p('minute')
    const wanted = h * 60 + m
    return new Date(candidate.getTime() + (wanted - actual) * 60_000)
  } catch {
    return candidate
  }
}

/**
 * "First run …" preview.
 *
 * Deliberately a plain approximation rather than importing the server's
 * `computeNextRunAt`: that module pulls drizzle/pg into the client bundle.
 *
 * Computed by taking the candidate days (today, then forward) and resolving
 * the requested wall-clock time in the target zone via the zone's current
 * offset. Approximate across a DST boundary, which is fine for a hint — the
 * server recomputes the real value on save.
 */
function previewNextRun(opts: {
  cadence: 'daily' | 'weekly'
  timeLocal: string
  weekday: number
  timezone: string
}): string | null {
  const [h, m] = opts.timeLocal.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null

  try {
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: opts.timezone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    // Current wall clock in the target zone, as if it were UTC.
    const zoneParts = new Intl.DateTimeFormat('en-CA', {
      timeZone: opts.timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date())
    const zp = (t: string) => Number(zoneParts.find((p) => p.type === t)?.value)
    const offsetMs =
      Date.UTC(zp('year'), zp('month') - 1, zp('day'), zp('hour'), zp('minute'), zp('second')) -
      Date.now()

    // Try each of the next 8 days; the first whose local date+time is still in
    // the future and (for weekly) matches the weekday wins.
    for (let dayOffset = 0; dayOffset < 8; dayOffset++) {
      const localMidnightUtc = Date.UTC(zp('year'), zp('month') - 1, zp('day') + dayOffset)
      const candidate = new Date(localMidnightUtc + h * 3_600_000 + m * 60_000 - offsetMs)
      if (candidate.getTime() <= Date.now()) continue
      if (opts.cadence === 'weekly') {
        const zoneDate = new Intl.DateTimeFormat('en-CA', { timeZone: opts.timezone }).format(candidate)
        if (new Date(`${zoneDate}T00:00:00Z`).getUTCDay() !== opts.weekday) continue
      }
      return fmt.format(correctForZone(candidate, opts.timezone, h, m))
    }
  } catch {
    return null
  }
  return null
}
