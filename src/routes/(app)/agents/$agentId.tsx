import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { useState } from 'react'
import {
  ArrowLeft, ArrowUpRight, CalendarClock, Loader2Icon, History, Pencil, Trash2, Play,
} from 'lucide-react'
import { getModeConfig } from '#/lib/modes/catalog'
import { MODE_CATEGORY_LABEL } from '#/lib/modes/types'
import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import { cn } from '#/lib/utils'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '#/components/ui/card'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#/components/ui/select'
import { Switch } from '#/components/ui/switch'
import { Textarea } from '#/components/ui/textarea'
import { toast } from 'sonner'
import { useAgentSchedules, type ScheduleRowView } from '#/lib/use-schedules'
import { RunRow } from '#/components/schedules/run-row'
import { useBilling, useIsSubscriber, useUserStore } from '#/lib/use-user'
import { accessPlanFromBilling, canAccess } from '#/lib/ai/pricing'
import { publicModels, getPublicModelBySlug } from '#/lib/ai/model'
import { useChatStore } from '#/lib/stores/chat'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { goTo, goToThread } from '#/lib/router'
import { site } from '#/lib/seo'

export const Route = createFileRoute('/(app)/agents/$agentId')({
  // Return ONLY serializable fields. The full ModeConfig carries `icon` (a
  // React forward_ref component) and `buildInstructions`/`resolveTools`
  // functions, which Seroval can't serialize — returning it here made
  // prerender 500 on every `/agents/<id>` page (`SerovalUnsupportedTypeError:
  // Symbol(react.forward_ref)`). The component re-resolves the config itself.
  loader: ({ params }) => {
    const mode = getModeConfig(params.agentId)
    if (!mode) throw notFound()
    return {
      id: mode.id,
      name: mode.name,
      tagline: mode.tagline,
      description: mode.description,
    }
  },
  // Per-agent SSG/SEO head — the pre-rendered HTML carries this page's own
  // title + description instead of the generic site defaults.
  head: ({ loaderData }) => {
    const name = loaderData?.name ?? 'Agent'
    const tagline = loaderData?.tagline ?? ''
    const desc = loaderData?.description ?? ''
    return {
      meta: [
        { title: `${name} - ${tagline} | ${site.name}` },
        { name: 'description', content: desc },
        { property: 'og:title', content: `${name} - ${tagline}` },
        { property: 'og:description', content: desc },
        { property: 'og:type', content: 'profile' },
        { name: 'twitter:title', content: `${name} - ${tagline}` },
        { name: 'twitter:description', content: desc },
      ],
    }
  },
  component: AgentDetailPage,
})

function AgentDetailPage() {
  const { agentId } = Route.useParams()
  // Re-resolve the full config on the client (loader only carries serializable
  // strings) — `getModeConfig` is pure data, safe in the client bundle.
  const mode = getModeConfig(agentId)
  // Every hook must run before this early return — bailing out first made the
  // hook order conditional on whether the agent exists (useHookAtTopLevel).
  const user = useUserStore((s) => s.user)
  const setSelectedMode = useChatStore((s) => s.setSelectedMode)
  // Scheduled runs are an infra feature: subscription only, not credit-gated.
  const isSubscriber = useIsSubscriber()
  const isAnon = !user || user.anon
  const schedulable = mode?.capabilities?.schedule?.schedulable === true
  const actions = mode?.capabilities?.schedule?.actions ?? []
  const inputs = mode?.capabilities?.inputs ?? []

  const { data, create, update, del } = useAgentSchedules(agentId)

  // null = schedule dialog closed; a ScheduleRowView = editing that schedule.
  const [editing, setEditing] = useState<ScheduleRowView | null>(null)
  // The dialog stays closed for anon users; the "Schedule" button offers sign-in.
  const [scheduleOpen, setScheduleOpen] = useState(false)

  if (!mode) return null

  const startChat = () => {
    setSelectedMode(mode.id)
    goTo('/c/new')
  }

  /** Open a new chat with the prompt pre-filled and auto-sent. */
  const tryPrompt = (prompt: string) => {
    setSelectedMode(mode.id)
    const id = crypto.randomUUID()
    const title = prompt.length > 50 ? prompt.slice(0, 47) + '...' : prompt
    goToThread({ threadId: id, title, pendingMessage: { text: prompt } })
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8">
      <Link
        to="/agents"
        className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-2 mb-6')}
      >
        <ArrowLeft className="size-4" />
        All agents
      </Link>

      {/* Hero */}
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <span
            aria-hidden
            className={`flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br sm:size-14 ${mode.gradient} text-foreground`}
          >
            <mode.icon className="size-6 sm:size-7" />
          </span>
          {/* min-w-0 + wrap: "Chess Reviewer" plus a category and a Scheduled
              badge needs ~344px, and the text column is only ~216px at 320px. */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h1 className="text-xl font-semibold tracking-tight break-words sm:text-2xl">
                {mode.name}
              </h1>
              <Badge variant="secondary" className="shrink-0 rounded-full">
                {MODE_CATEGORY_LABEL[mode.category]}
              </Badge>
              {schedulable && (
                <Badge variant="outline" className="shrink-0 rounded-full">
                  <CalendarClock className="mr-1 size-3" aria-hidden />
                  Scheduled
                </Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{mode.tagline}</p>
          </div>
        </div>
      </header>

      {/* Description — the SEO body copy. */}
      <p className="text-sm leading-relaxed text-muted-foreground">{mode.description}</p>

      {/* Try this prompt — each chip opens a new chat with the prompt pre-filled
          and auto-sent, so one click demonstrates the agent. */}
      {mode.suggestions.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Try this prompt
          </p>
          <div className="flex flex-wrap gap-2">
            {mode.suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => tryPrompt(s)}
                className="tap-44 group flex h-11 items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-3 text-xs text-muted-foreground transition-colors hover:border-[var(--lagoon)]/60 hover:text-foreground md:h-8"
              >
                <span className="truncate">{s}</span>
                <ArrowUpRight className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" aria-hidden />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Primary actions */}
      {/* Full-width primary on mobile: "Chat as Chess Reviewer" plus Schedule
          is ~300px of content in a 288px column at 320px. */}
      <div className="mt-7 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
        <Button onClick={startChat} className="w-full gap-1.5 sm:w-auto">
          <Play className="size-4" aria-hidden />
          <span className="truncate">Chat as {mode.name}</span>
        </Button>

        {schedulable && (
          <Button
            variant="outline"
            onClick={() => {
              // One gate, one path. The button is never disabled: a disabled
              // control explains nothing, and "sign in" and "subscribe" need
              // different destinations. The server enforces the same rule
              // (hasSubscription), so this is only the friendly surface.
              if (isAnon) {
                useAuthModal.getState().open()
              } else if (!isSubscriber) {
                goTo('/pricing')
              } else {
                setEditing(null)
                setScheduleOpen(true)
              }
            }}
            className="h-11 w-full gap-1.5 sm:h-9 sm:w-auto"
          >
            <CalendarClock className="size-4" aria-hidden />
            Schedule
            {!isAnon && !isSubscriber && (
              <span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                Pro
              </span>
            )}
          </Button>
        )}
      </div>

      {/* Schedule management — schedulable + signed-in only. Rendered as a
          companion block beneath the hero; editing happens in the Dialog. */}
      {schedulable && !isAnon && (
        <ScheduleBlock
          mode={mode}
          data={data}
          onOpenCreate={() => {
            setEditing(null)
            setScheduleOpen(true)
          }}
          onOpenEdit={(s) => {
            setEditing(s)
            setScheduleOpen(true)
          }}
          onDelete={async (s) => {
            if (window.confirm('Delete this schedule and its run history?')) {
              const res = await del(s.id)
              if (res.ok) toast.success('Schedule deleted')
              else toast.error(res.error ?? 'Could not delete schedule')
            }
          }}
          onToggle={(s, on) => update(s.id, { enabled: on })}
        />
      )}

      {/* Schedule editor dialog */}
      {schedulable && !isAnon && (
        <Dialog open={scheduleOpen} onOpenChange={(open) => setScheduleOpen(open)}>
          <DialogContent showCloseButton={false} className="max-h-[85vh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>{editing ? 'Edit schedule' : 'New schedule'}</DialogTitle>
              <DialogDescription>
                {editing ? 'Update the recurring run for' : 'Set a recurring run for'} {mode.name}.
              </DialogDescription>
            </DialogHeader>
            <ScheduleEditor
              modeName={mode.name}
              defaultModel={mode.model}
              actions={actions}
              inputs={inputs}
              schedule={editing?.id ? editing : null}
              defaultTimezone={data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
              onSubmit={async (body) => {
                const res = editing?.id
                  ? await update(editing.id, body)
                  : await create(body)
                if (res.ok) {
                  toast.success(editing?.id ? 'Schedule updated' : 'Schedule created')
                  setScheduleOpen(false)
                  setEditing(null)
                } else {
                  toast.error(res.error ?? 'Could not save schedule')
                }
              }}
              onCancel={() => setScheduleOpen(false)}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}

/** The schedule summary block on a schedulable agent's page. */
function ScheduleBlock({
  mode,
  data,
  onOpenCreate,
  onOpenEdit,
  onDelete,
  onToggle,
}: {
  mode: NonNullable<ReturnType<typeof getModeConfig>>
  data: ReturnType<typeof useAgentSchedules>['data']
  onOpenCreate: () => void
  onOpenEdit: (s: ScheduleRowView) => void
  onDelete: (s: ScheduleRowView) => void
  onToggle: (s: ScheduleRowView, on: boolean) => void
}) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
          <CalendarClock className="size-3.5" aria-hidden />
          Schedules
        </h2>
        {data && data.cap > 0 && (
          <span className="text-xs text-muted-foreground">
            {data.usedToday}/{data.cap} used today
          </span>
        )}
      </div>

      {data?.schedules && data.schedules.length > 0 ? (
        <div className="space-y-2">
          {data.schedules.map((s) => (
            <ScheduleCard
              key={s.id}
              schedule={s}
              onEdit={() => onOpenEdit(s)}
              onDelete={() => onDelete(s)}
              onToggle={(on) => onToggle(s, on)}
            />
          ))}
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
            <CalendarClock className="size-6 text-muted-foreground/60" aria-hidden />
            <div>
              <p className="text-sm font-medium">No schedule yet</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Set a recurring run for {mode.name}.
              </p>
            </div>
            <Button size="sm" onClick={onOpenCreate}>
              Create schedule
            </Button>
          </CardContent>
        </Card>
      )}

      {data?.runs && data.runs.length > 0 && (
        <section className="mt-6">
          <h3 className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
            <History className="size-3.5" aria-hidden />
            Recent runs
          </h3>
          <div className="space-y-2">
            {data.runs.map((r) => (
              <RunRow key={r.id} run={r} />
            ))}
          </div>
        </section>
      )}
    </section>
  )
}

function ScheduleCard({
  schedule,
  onEdit,
  onDelete,
  onToggle,
}: {
  schedule: ScheduleRowView
  onEdit: () => void
  onDelete: () => void
  onToggle: (on: boolean) => void
}) {
  const held = schedule.lastStatus === 'held'
  const next = new Date(schedule.nextRunAt).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  return (
    <Card className={held ? 'border-destructive/50' : undefined}>
      {/* Mobile: header stacked, actions on their own row. Desktop: side by
          side. A plain `flex` here overflowed a 320px card — the four controls
          need ~278px inside ~240px of card content. */}
      <CardContent className="flex flex-col gap-3 py-4 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <p className="font-medium capitalize">{schedule.cadence}</p>
            <span className="shrink-0 text-muted-foreground text-sm">{schedule.timeLocal}</span>
            {held && (
              <Badge variant="destructive" className="shrink-0 rounded-full">
                Held
              </Badge>
            )}
            {!schedule.enabled && !held && (
              <Badge variant="outline" className="shrink-0 rounded-full">
                Paused
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Next run: {next} ({schedule.timezone})
          </p>
          <p className="mt-0.5 text-xs break-words text-muted-foreground">
            Model: {schedule.model ? getPublicModelBySlug(schedule.model)?.label ?? schedule.model : 'agent default'}
          </p>
          {held && (
            <p className="mt-1 text-xs text-destructive">
              This schedule paused itself after a failed run. Toggle it back on to resume.
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
          <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span>Active</span>
            <Switch
              checked={schedule.enabled}
              onCheckedChange={onToggle}
              aria-label="Toggle schedule"
            />
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-11 flex-1 gap-1.5 sm:flex-none md:h-8"
            onClick={onEdit}
          >
            <Pencil className="size-3.5" aria-hidden />
            Edit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-11 flex-1 gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive sm:flex-none md:h-8"
            onClick={onDelete}
          >
            <Trash2 className="size-3.5" aria-hidden />
            Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function ScheduleEditor({
  modeName,
  defaultModel,
  actions,
  inputs,
  schedule,
  defaultTimezone,
  onSubmit,
  onCancel,
}: {
  modeName: string
  /** The agent's own model — the default when the schedule has none yet. */
  defaultModel?: string
  actions: string[]
  inputs: { key: string; label: string; description?: string; options?: string[]; required?: boolean }[]
  schedule: ScheduleRowView | null
  defaultTimezone: string
  onSubmit: (body: {
    trigger: { cadence: 'daily' | 'weekly'; timeLocal: string; weekday?: number; timezone: string }
    action: { type: string; prompt?: string; params?: Record<string, unknown> }
    model: string
    inputs?: Record<string, unknown>
    keepHistory?: boolean
  }) => Promise<void>
  onCancel: () => void
}) {
  const billing = useBilling()
  // Mirrors the server's model-access rule (subscription OR positive balance),
  // so the list only offers models the run will actually be allowed to use.
  const accessPlan = accessPlanFromBilling(billing)
  const usableModels = publicModels.filter((m) => canAccess(m.tier, accessPlan))

  const [cadence, setCadence] = useState<'daily' | 'weekly'>(schedule?.cadence ?? 'daily')
  const [weekday, setWeekday] = useState(schedule?.weekday ?? 0)
  const [timeLocal, setTimeLocal] = useState(schedule?.timeLocal ?? '08:00')
  const [timezone, setTimezone] = useState(schedule?.timezone ?? defaultTimezone)
  // A scheduled run has no user at run time to pick a model (ask.md A-6), so
  // the model is chosen here and stored on the schedule. Falls back to the
  // agent's own model, then to the first model the user can actually access.
  // An existing schedule can hold a model the user has since lost access to
  // (cancelled + spent the balance), so it is only adopted if still usable —
  // otherwise the picker would render blank and silently save it back.
  const [model, setModel] = useState(() => {
    const stored = schedule?.model
    if (stored && usableModels.some((m) => m.value === stored)) return stored
    return defaultModel ?? usableModels[0]?.value ?? ''
  })
  const [actionType, setActionType] = useState(schedule?.action?.type ?? actions[0] ?? 'prompt')
  const [prompt, setPrompt] = useState(schedule?.action?.prompt ?? '')
  const [keepHistory, setKeepHistory] = useState(schedule?.keepHistory ?? false)
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() =>
    schedule?.inputs ? Object.fromEntries(Object.entries(schedule.inputs).map(([k, v]) => [k, String(v)])) : {},
  )
  const [submitting, setSubmitting] = useState(false)

  const actionLabel = (a: string) => a.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

  async function handleSubmit() {
    // Require every input marked `required` to have a value before submitting.
    const missing = inputs.filter((i) => i.required && !(fieldValues[i.key] ?? '').trim())
    if (missing.length > 0) {
      toast.error(`Please fill in: ${missing.map((m) => m.label).join(', ')}`)
      return
    }
    setSubmitting(true)
    try {
      await onSubmit({
        trigger: { cadence, timeLocal, weekday: cadence === 'weekly' ? weekday : undefined, timezone },
        action:
          actionType === 'prompt'
            ? { type: 'prompt', prompt: prompt || `Run ${modeName}` }
            : { type: actionType },
        // Always sent: the run resolves this model, never the chat default.
        model,
        // Always include select-with-options inputs, defaulting to their first
        // option when untouched — so a schedule created before an input spec
        // existed still stores a deterministic value (e.g. platform).
        inputs:
          inputs.length > 0
            ? Object.fromEntries(
                inputs.map((i) => [
                  i.key,
                  (fieldValues[i.key] ?? '').trim() || (i.options?.[0] ?? ''),
                ]),
              )
            : undefined,
        keepHistory,
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{schedule ? 'Edit schedule' : 'New schedule'}</CardTitle>
        <CardDescription>
          {schedule ? 'Update the recurring run for' : 'Set a recurring run for'} {modeName}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {inputs.length > 0 && (
          <div className="space-y-3">
            <Label>Setup inputs</Label>
            {inputs.map((i) => (
              <div key={i.key}>
                <Label htmlFor={`input-${i.key}`} className="text-xs text-muted-foreground">
                  {i.label}
                  {i.required ? ' *' : ''}
                </Label>
                {i.options && i.options.length > 0 ? (
                  <Select
                    value={fieldValues[i.key] ?? i.options[0]}
                    onValueChange={(v) => setFieldValues((prev) => ({ ...prev, [i.key]: v ?? '' }))}
                  >
                    <SelectTrigger id={`input-${i.key}`} className="mt-1 w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {i.options.map((o) => (
                        <SelectItem key={o} value={o}>
                          {o}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    id={`input-${i.key}`}
                    className="mt-1"
                    placeholder={i.description}
                    value={fieldValues[i.key] ?? ''}
                    onChange={(e) => setFieldValues((v) => ({ ...v, [i.key]: e.target.value }))}
                  />
                )}
              </div>
            ))}
          </div>
        )}

        <div>
          <Label htmlFor="schedule-model">Model</Label>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Used for every run. Scheduled runs always cost 1 credit plus the model's usage.
          </p>
          <Select value={model} onValueChange={(v) => setModel(v ?? '')}>
            <SelectTrigger id="schedule-model" className="mt-1 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {usableModels.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {m.label}
                  {m.tier === 'pro' ? ' · Pro' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <Label>Frequency</Label>
            <Select value={cadence} onValueChange={(v) => setCadence(v as 'daily' | 'weekly')}>
              <SelectTrigger className="mt-1 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="weekly">Weekly</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label>Time</Label>
            <Input type="time" className="mt-1" value={timeLocal} onChange={(e) => setTimeLocal(e.target.value)} />
          </div>
        </div>

        {cadence === 'weekly' && (
          <div>
            <Label>Day of week</Label>
            <Select value={String(weekday)} onValueChange={(v) => setWeekday(Number(v))}>
              <SelectTrigger className="mt-1 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => (
                  <SelectItem key={d} value={String(i)}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div>
          <Label>Timezone</Label>
          <Input className="mt-1" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
        </div>

        <div className="space-y-3">
          <Label>What to run</Label>
          {actions.length > 0 && (
            <Select value={actionType} onValueChange={(v) => setActionType(v ?? 'prompt')}>
              <SelectTrigger className="mt-1 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {actions.map((a) => (
                  <SelectItem key={a} value={a}>
                    {actionLabel(a)}
                  </SelectItem>
                ))}
                <SelectItem value="prompt">Custom prompt</SelectItem>
              </SelectContent>
            </Select>
          )}
          {actionType === 'prompt' && (
            <Textarea placeholder="e.g. Review my last game and give one thing to focus on…" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
          )}
        </div>

        <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
          <div>
            <p className="text-sm font-medium">Keep run history</p>
            <p className="text-xs text-muted-foreground">
              Reuse one thread across runs so {modeName} remembers past reviews and your replies.
            </p>
          </div>
          <Switch checked={keepHistory} onCheckedChange={setKeepHistory} aria-label="Keep run history" />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSubmit} disabled={submitting}>
            {submitting ? <Loader2Icon size={14} className="animate-spin" aria-hidden /> : null}
            {schedule ? 'Save changes' : 'Create schedule'}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}