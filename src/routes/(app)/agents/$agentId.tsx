import { createFileRoute, Link, notFound } from '@tanstack/react-router'
import { useState } from 'react'
import { ArrowLeft, CalendarClock, Loader2Icon, Clock, AlertTriangle, CheckCircle2, XCircle, History, Pencil, Trash2 } from 'lucide-react'
import { getModeConfig } from '#/lib/modes/catalog'
import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import { cn } from '#/lib/utils'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '#/components/ui/card'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#/components/ui/select'
import { Switch } from '#/components/ui/switch'
import { Textarea } from '#/components/ui/textarea'
import { toast } from 'sonner'
import { useAgentSchedules, type ScheduleRowView, type ScheduleRunView } from '#/lib/use-schedules'
import { useUserStore } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'

export const Route = createFileRoute('/(app)/agents/$agentId')({
  loader: ({ params }) => {
    const mode = getModeConfig(params.agentId)
    if (!mode) throw notFound()
    return { mode }
  },
  component: AgentDetailPage,
})

function AgentDetailPage() {
  const { mode } = Route.useLoaderData()
  const user = useUserStore((s) => s.user)
  const isAnon = !user || user.anon
  const schedulable = mode.capabilities?.schedule?.schedulable === true
  const actions = mode.capabilities?.schedule?.actions ?? []
  const inputs = mode.capabilities?.inputs ?? []

  const { data, create, update, del } = useAgentSchedules(mode.id)

  // null = not editing; a ScheduleRowView = editing that schedule (pre-filled).
  const [editing, setEditing] = useState<ScheduleRowView | null>(null)

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-8">
      <Link
        to="/agents"
        className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }), '-ml-2 mb-6')}
      >
        <ArrowLeft className="size-4" />
        All agents
      </Link>

      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-4">
          <span
            aria-hidden
            className={`flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${mode.gradient} text-foreground`}
          >
            <mode.icon className="size-6" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{mode.name}</h1>
              {schedulable && (
                <Badge variant="secondary" className="rounded-full">
                  Scheduled
                </Badge>
              )}
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{mode.tagline}</p>
          </div>
        </div>
      </header>

      <p className="text-sm text-muted-foreground leading-relaxed">{mode.description}</p>

      {!schedulable ? (
        <Card className="mt-8">
          <CardContent className="flex items-center gap-3 py-6">
            <Clock className="size-5 text-muted-foreground" aria-hidden />
            <p className="text-sm text-muted-foreground">
              This agent doesn't support scheduled runs yet.
            </p>
          </CardContent>
        </Card>
      ) : isAnon ? (
        <Card className="mt-8">
          <CardContent className="flex flex-col items-start gap-3 py-6">
            <p className="text-sm text-muted-foreground">
              Sign in to set up a scheduled {mode.name} run.
            </p>
            <Button
              size="sm"
              onClick={() => useAuthModal.getState().open()}
            >
              Sign in
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {data && data.cap > 0 && (
            <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
              <CalendarClock className="size-3.5" aria-hidden />
              Daily run allowance: {data.usedToday}/{data.cap} used today
            </div>
          )}

          <div className="mt-4 space-y-4">
            {/* Existing schedule */}
            {data?.schedules && data.schedules.length > 0 ? (
              data.schedules.map((s) => (
                <ScheduleCard
                  key={s.id}
                  schedule={s}
                  onEdit={() => setEditing(s)}
                  onDelete={async () => {
                    if (window.confirm('Delete this schedule and its run history?')) {
                      const res = await del(s.id)
                      if (res.ok) toast.success('Schedule deleted')
                      else toast.error(res.error ?? 'Could not delete schedule')
                    }
                  }}
                  onToggle={(on) => update(s.id, { enabled: on })}
                />
              ))
            ) : (
              editing === null && (
                <Card className="border-dashed">
                  <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
                    <CalendarClock className="size-6 text-muted-foreground/60" aria-hidden />
                    <div>
                      <p className="text-sm font-medium">No schedule yet</p>
                      <p className="mt-1 text-xs text-muted-foreground">
                        Set a recurring run for {mode.name}.
                      </p>
                    </div>
                    <Button size="sm" onClick={() => setEditing({} as ScheduleRowView)}>
                      Create schedule
                    </Button>
                  </CardContent>
                </Card>
              )
            )}

            {editing !== null && (
              <ScheduleEditor
                modeName={mode.name}
                actions={actions}
                inputs={inputs}
                schedule={editing.id ? editing : null}
                defaultTimezone={data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
                onSubmit={async (body) => {
                  const res = editing.id
                    ? await update(editing.id, body)
                    : await create(body)
                  if (res.ok) {
                    toast.success(editing.id ? 'Schedule updated' : 'Schedule created')
                    setEditing(null)
                  } else {
                    toast.error(res.error ?? 'Could not save schedule')
                  }
                }}
                onCancel={() => setEditing(null)}
              />
            )}
          </div>

          {/* Run history */}
          {data?.runs && data.runs.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-3 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                <History className="size-3.5" aria-hidden />
                Recent runs
              </h2>
              <div className="space-y-2">
                {data.runs.map((r) => (
                  <RunRow key={r.id} run={r} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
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
      <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="font-medium capitalize">{schedule.cadence}</p>
            <span className="text-muted-foreground text-sm">{schedule.timeLocal}</span>
            {held && (
              <Badge variant="destructive" className="rounded-full">
                Held
              </Badge>
            )}
            {!schedule.enabled && !held && (
              <Badge variant="outline" className="rounded-full">
                Paused
              </Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Next run: {next} ({schedule.timezone})
          </p>
          {held && (
            <p className="mt-1 text-xs text-destructive">
              This schedule paused itself after a failed run. Toggle it back on to resume.
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span>Active</span>
            <Switch
              checked={schedule.enabled}
              onCheckedChange={onToggle}
              aria-label="Toggle schedule"
            />
          </div>
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <Pencil className="size-3.5" aria-hidden />
            Edit
          </Button>
          <Button variant="ghost" size="sm" onClick={onDelete}>
            <Trash2 className="size-3.5" aria-hidden />
            Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function RunRow({ run }: { run: ScheduleRunView }) {
  const Icon =
    run.status === 'done'
      ? CheckCircle2
      : run.status === 'failed' || run.status === 'error'
        ? XCircle
        : run.status === 'skipped'
          ? AlertTriangle
          : Clock
  const color =
    run.status === 'done'
      ? 'text-emerald-600'
      : run.status === 'failed' || run.status === 'error'
        ? 'text-destructive'
        : 'text-muted-foreground'
  return (
    <Card className="py-0">
      <CardContent className="flex items-center justify-between gap-3 py-3">
        <div className="flex items-center gap-2.5">
          <Icon className={`size-4 ${color}`} aria-hidden />
          <div>
            <p className="text-sm capitalize">{run.status}</p>
            {run.error && <p className="text-xs text-muted-foreground">{run.error}</p>}
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right text-xs text-muted-foreground">
            <p>{new Date(run.scheduledFor).toLocaleString()}</p>
            {run.creditsSpent != null && <p>{run.creditsSpent} credit</p>}
          </div>
          {run.threadId && (
            <Link
              to="/c/$id"
              params={{ id: run.threadId }}
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
            >
              View thread
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function ScheduleEditor({
  modeName,
  actions,
  inputs,
  schedule,
  defaultTimezone,
  onSubmit,
  onCancel,
}: {
  modeName: string
  actions: string[]
  inputs: { key: string; label: string; description?: string; options?: string[]; required?: boolean }[]
  schedule: ScheduleRowView | null
  defaultTimezone: string
  onSubmit: (body: {
    trigger: { cadence: 'daily' | 'weekly'; timeLocal: string; weekday?: number; timezone: string }
    action: { type: string; prompt?: string; params?: Record<string, unknown> }
    inputs?: Record<string, unknown>
    keepHistory?: boolean
  }) => Promise<void>
  onCancel: () => void
}) {
  const [cadence, setCadence] = useState<'daily' | 'weekly'>(schedule?.cadence ?? 'daily')
  const [weekday, setWeekday] = useState(schedule?.weekday ?? 0)
  const [timeLocal, setTimeLocal] = useState(schedule?.timeLocal ?? '08:00')
  const [timezone, setTimezone] = useState(schedule?.timezone ?? defaultTimezone)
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

        <div className="grid grid-cols-2 gap-3">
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