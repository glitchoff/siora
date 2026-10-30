import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { CalendarClock, Loader2Icon, Trash2, Pencil, Play, Plus } from 'lucide-react'
import { Badge } from '#/components/ui/badge'
import { Button, buttonVariants } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { Switch } from '#/components/ui/switch'
import { cn } from '#/lib/utils'
import { toast } from 'sonner'
import { getModeConfig } from '#/lib/modes/catalog'
import {
  useAllSchedules,
  useAgentSchedules,
  deleteGenericSchedule,
  isGenericSchedule,
  updateGenericSchedule,
  type ScheduleRowView,
} from '#/lib/use-schedules'
import { RunRow } from '#/components/schedules/run-row'
import { useUserStore } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'

export const Route = createFileRoute('/(app)/schedules/')({
  component: SchedulesPage,
})

function SchedulesPage() {
  const user = useUserStore((s) => s.user)
  const isAnon = !user || user.anon
  const { data, loading, refresh } = useAllSchedules()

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
          <Link
            to="/schedules/new"
            search={{ id: undefined }}
            className={cn(buttonVariants(), 'h-11 shrink-0 gap-1.5 sm:h-9')}
          >
            <Plus className="size-4" aria-hidden />
            New schedule
          </Link>
        )}
      </header>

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

/**
 * The row's title is always the agent that runs it — Siora for a generic
 * schedule. The prompt belongs beside it as a subtitle, not as a replacement:
 * a row titled only by its prompt loses the fact that Siora is what runs it.
 */
function scheduleTitle(mode: ReturnType<typeof getModeConfig>, agentId: string): string {
  return mode?.name ?? agentId
}

/** The prompt of a generic schedule, or null for an agent-bound one. */
function genericPrompt(schedule: ScheduleRowView): string | null {
  const action = schedule.action as { generic?: boolean; prompt?: string } | null
  if (action?.generic !== true) return null
  return action.prompt?.trim() || null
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
  // A generic schedule has no agent page to edit it from and no agent route to
  // mutate it through, so every action below branches on this.
  const generic = isGenericSchedule(schedule)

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
            <p className="min-w-0 truncate font-semibold">{scheduleTitle(mode, schedule.agentId)}</p>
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
          {genericPrompt(schedule) && (
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground/80">
              “{genericPrompt(schedule)}”
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
          <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span>Active</span>
            <Switch
              checked={schedule.enabled}
              onCheckedChange={async (on) => {
                const res = generic
                  ? await updateGenericSchedule(schedule.id, { enabled: on })
                  : await agent.update(schedule.id, { enabled: on })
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
            to={generic ? '/schedules/new' : '/agents/$agentId'}
            params={generic ? {} : { agentId: schedule.agentId }}
            search={generic ? { id: schedule.id } : undefined}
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
                const res = generic
                  ? await deleteGenericSchedule(schedule.id)
                  : await agent.del(schedule.id)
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
