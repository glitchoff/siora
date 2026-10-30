import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { CalendarClock, Loader2Icon, Trash2, Pencil, Play, Plus } from 'lucide-react'
import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { Switch } from '#/components/ui/switch'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '#/components/ui/dialog'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#/components/ui/select'
import { Textarea } from '#/components/ui/textarea'
import { publicModels } from '#/lib/ai/model'
import { accessPlanFromBilling, canAccess } from '#/lib/ai/pricing'
import { cn } from '#/lib/utils'
import { toast } from 'sonner'
import { getModeConfig } from '#/lib/modes/catalog'
import {
  useAllSchedules,
  useAgentSchedules,
  createGenericSchedule,
  type ScheduleRowView,
} from '#/lib/use-schedules'
import { RunRow } from '#/components/schedules/run-row'
import { useBilling, useUserStore } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'

export const Route = createFileRoute('/(app)/schedules')({
  component: SchedulesPage,
})

function SchedulesPage() {
  const user = useUserStore((s) => s.user)
  const isAnon = !user || user.anon
  const { data, loading, refresh } = useAllSchedules()
  const [createOpen, setCreateOpen] = useState(false)

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10">
      <header className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight">Schedules</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Recurring runs across your agents, plus any prompt you want to run on its own.
          </p>
        </div>
        {!isAnon && (
          <Button className="h-11 shrink-0 gap-1.5 sm:h-9" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" aria-hidden />
            New schedule
          </Button>
        )}
      </header>

      {!isAnon && (
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="max-h-[85vh] w-[calc(100vw-2rem)] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>New schedule</DialogTitle>
              <DialogDescription>
                A prompt that runs on a recurring schedule. It runs as Siora with your
                sources — no agent needed.
              </DialogDescription>
            </DialogHeader>
            <GenericScheduleForm
              defaultTimezone={data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone}
              onCreated={() => {
                setCreateOpen(false)
                refresh()
              }}
            />
          </DialogContent>
        </Dialog>
      )}

      {isAnon ? (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 py-6">
            <p className="text-sm text-muted-foreground">Sign in to view and manage schedules.</p>
            <Button size="sm" onClick={() => useAuthModal.getState().open()}>
              Sign in
            </Button>
          </CardContent>
        </Card>
      ) : loading && !data ? (
        <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
          <Loader2Icon size={16} className="animate-spin" aria-hidden />
          Loading schedules…
        </div>
      ) : (
        <>
          {data && data.cap > 0 && (
            <div className="mb-4 flex items-center gap-2 text-xs text-muted-foreground">
              <CalendarClock className="size-3.5" aria-hidden />
              Daily run allowance: {data.usedToday}/{data.cap} used today
            </div>
          )}

          {data?.schedules && data.schedules.length > 0 ? (
            <div className="space-y-3">
              {data.schedules.map((s) => (
                <ScheduleRowCard
                  key={s.id}
                  schedule={s}
                  onChanged={refresh}
                />
              ))}
            </div>
          ) : (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                <CalendarClock className="size-6 text-muted-foreground/60" aria-hidden />
                <div>
                  <p className="text-sm font-medium">No schedules yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Set up a recurring run from an agent's page.
                  </p>
                </div>
                <Link
                  to="/agents"
                  className="inline-flex items-center gap-2 rounded-md bg-foreground px-3 py-1.5 text-sm font-medium text-background"
                >
                  Browse agents
                </Link>
              </CardContent>
            </Card>
          )}

          {data?.runs && data.runs.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                Recent runs
              </h2>
              <div className="space-y-2">
                {data.runs.map((r) => (
                  <RunRow key={r.id} run={r} showThreadLink />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}

/** A generic schedule is titled by its prompt; an agent one by its agent. */
function scheduleTitle(
  schedule: ScheduleRowView,
  mode: ReturnType<typeof getModeConfig>,
): string {
  const generic = (schedule.action as { generic?: boolean } | null)?.generic === true
  if (generic) {
    const prompt = (schedule.action as { prompt?: string } | null)?.prompt?.trim() ?? ''
    const firstLine = prompt.split('\n')[0] ?? ''
    if (firstLine) return firstLine
    return 'Scheduled prompt'
  }
  return mode?.name ?? schedule.agentId
}

function ScheduleRowCard({
  schedule,
  onChanged,
}: {
  schedule: ScheduleRowView
  onChanged: () => void
}) {
  const mode = getModeConfig(schedule.agentId)
  const held = schedule.lastStatus === 'held'
  const next = new Date(schedule.nextRunAt).toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
  // Per-agent mutator for this schedule's agent (create/edit/delete share it).
  const agent = useAgentSchedules(schedule.agentId)
  const [running, setRunning] = useState(false)

  return (
    <Card className={held ? 'border-destructive/50' : undefined}>
      {/* Mobile: header stacked, actions on their own full-width row. Desktop:
          header left, actions right. The old version let the four-control
          action row overflow a 390px card and the badge row run off the edge. */}
      <CardContent className="flex flex-col gap-3 py-4 md:flex-row md:flex-wrap md:items-center md:justify-between">
        <div className="min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span
              aria-hidden
              className={`flex size-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br ${mode?.gradient ?? ''} text-foreground`}
            >
              {mode?.icon ? <mode.icon className="size-4" /> : null}
            </span>
            <p className="min-w-0 truncate font-semibold">{scheduleTitle(schedule, mode)}</p>
            <Badge variant="secondary" className="shrink-0 rounded-full capitalize">
              {schedule.cadence}
            </Badge>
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
        </div>
        <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
          <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span>Active</span>
            <Switch
              checked={schedule.enabled}
              onCheckedChange={async (on) => {
                const res = await agent.update(schedule.id, { enabled: on })
                if (res.ok) onChanged()
                else toast.error(res.error ?? 'Could not update schedule')
              }}
              aria-label="Toggle schedule"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-11 flex-1 gap-1.5 sm:flex-none md:h-8"
            disabled={running}
            onClick={async () => {
              setRunning(true)
              const res = await agent.runNow(schedule.id)
              setRunning(false)
              if (res.ok) toast.success('Run started — refresh in a moment to see it')
              else toast.error(res.error ?? 'Could not run schedule')
            }}
          >
            {running ? (
              <Loader2Icon className="size-3.5 animate-spin" aria-hidden />
            ) : (
              <Play className="size-3.5" aria-hidden />
            )}
            Run now
          </Button>
          <Link
            to="/agents/$agentId"
            params={{ agentId: schedule.agentId }}
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'sm' }),
              'inline-flex h-11 flex-1 items-center justify-center gap-1.5 sm:flex-none md:h-8',
            )}
          >
            <Pencil className="size-3.5" aria-hidden />
            Edit
          </Link>
          {/* Separated from Edit: Delete is destructive and unrecoverable, so
              it must not sit one mis-tap away from the safe action. The divider
              is a desktop affordance — on mobile Delete gets its own row. */}
          <span aria-hidden className="mx-1 hidden h-5 w-px bg-border/60 md:block" />
          <Button
            variant="ghost"
            size="sm"
            className="h-11 w-full text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto md:h-8"
            onClick={async () => {
              if (window.confirm('Delete this schedule and its run history?')) {
                const res = await agent.del(schedule.id)
                if (res.ok) {
                  toast.success('Schedule deleted')
                  onChanged()
                } else toast.error(res.error ?? 'Could not delete schedule')
              }
            }}
          >
            <Trash2 className="size-3.5" aria-hidden />
            Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

/**
 * Agent-less schedule form: a prompt, a cadence, a time and a model.
 *
 * This is the generic front door the `/schedules` page was missing — before it,
 * the only way to schedule anything was to find an agent that declared itself
 * schedulable, which meant one prompt per agent and nothing else.
 */
function GenericScheduleForm({
  defaultTimezone,
  onCreated,
}: {
  defaultTimezone: string
  onCreated: () => void
}) {
  const billing = useBilling()
  // Same rule the server applies: subscription OR positive balance.
  const accessPlan = accessPlanFromBilling(billing)
  const usableModels = publicModels.filter((m) => canAccess(m.tier, accessPlan))

  const [prompt, setPrompt] = useState('')
  const [cadence, setCadence] = useState<'daily' | 'weekly'>('daily')
  const [weekday, setWeekday] = useState(1)
  const [timeLocal, setTimeLocal] = useState('08:00')
  const [timezone, setTimezone] = useState(defaultTimezone)
  const [model, setModel] = useState(usableModels[0]?.value ?? '')
  const [keepHistory, setKeepHistory] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  async function submit() {
    if (!prompt.trim()) {
      toast.error('Write the prompt this schedule should run.')
      return
    }
    setSubmitting(true)
    const res = await createGenericSchedule({
      trigger: { cadence, timeLocal, weekday: cadence === 'weekly' ? weekday : undefined, timezone },
      prompt,
      model,
      keepHistory,
    })
    setSubmitting(false)
    if (res.ok) {
      toast.success('Schedule created')
      onCreated()
    } else {
      toast.error(res.error ?? 'Could not create schedule')
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <Label htmlFor="generic-prompt">Prompt</Label>
        <p className="mt-0.5 text-xs text-muted-foreground">
          What should run each time. It has no memory of the conversation, so be specific.
        </p>
        <Textarea
          id="generic-prompt"
          className="mt-1"
          rows={4}
          placeholder="e.g. Summarise the AI news from the last 24 hours and list the three items that matter most."
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
        />
      </div>

      <div>
        <Label htmlFor="generic-model">Model</Label>
        <Select value={model} onValueChange={(v) => setModel(v ?? '')}>
          <SelectTrigger id="generic-model" className="mt-1 w-full">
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
          <Input
            type="time"
            className="mt-1"
            value={timeLocal}
            onChange={(e) => setTimeLocal(e.target.value)}
          />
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
              {['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map(
                (d, i) => (
                  <SelectItem key={d} value={String(i)}>
                    {d}
                  </SelectItem>
                ),
              )}
            </SelectContent>
          </Select>
        </div>
      )}

      <div>
        <Label>Timezone</Label>
        <Input className="mt-1" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
      </div>

      <div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
        <div>
          <p className="text-sm font-medium">Keep run history</p>
          <p className="text-xs text-muted-foreground">
            Reuse one thread across runs so each run can build on the last.
          </p>
        </div>
        <Switch checked={keepHistory} onCheckedChange={setKeepHistory} aria-label="Keep run history" />
      </div>

      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button variant="ghost" className="h-11 sm:h-9" onClick={onCreated}>
          Cancel
        </Button>
        <Button className="h-11 sm:h-9" onClick={submit} disabled={submitting}>
          {submitting ? <Loader2Icon size={14} className="animate-spin" aria-hidden /> : null}
          Create schedule
        </Button>
      </div>
    </div>
  )
}
