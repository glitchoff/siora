import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { CalendarClock, Loader2Icon, Trash2, Pencil, Play, Plus } from 'lucide-react'
import { Button, buttonVariants } from '#/components/ui/button'
import { Switch } from '#/components/ui/switch'
import { cn } from '#/lib/utils'
import { toast } from 'sonner'
import { getModeConfig } from '#/lib/modes/catalog'
import { noindexHead } from '#/lib/head'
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
  head: () => noindexHead('/schedules', 'Schedules - Siora'),
  component: SchedulesPage,
})

function SchedulesPage() {
  const user = useUserStore((s) => s.user)
  const isAnon = !user || user.anon
  const { data, loading, refresh } = useAllSchedules()

  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-8">
      <header className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-medium tracking-tight text-foreground">Schedules</h1>
          <p className="mt-1 text-sm text-secondary-foreground">
            Prompts and agents that run on their own, on a timer.
          </p>
        </div>
        {!isAnon && (
          <Link
            to="/schedules/new"
            search={{ id: undefined }}
            className={cn(buttonVariants({ size: 'sm' }), 'h-11 shrink-0 gap-1.5 px-3 sm:h-8')}
          >
            <Plus className="size-4" aria-hidden />
            New schedule
          </Link>
        )}
      </header>

      {isAnon ? (
        <div className="flex flex-col items-start gap-3 rounded-[10px] bg-muted/30 p-5">
          <p className="text-sm text-muted-foreground">Sign in to view and manage schedules.</p>
          <Button size="sm" onClick={() => useAuthModal.getState().open()}>
            Sign in
          </Button>
        </div>
      ) : loading && !data ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2Icon size={16} className="animate-spin" aria-hidden />
          Loading schedules
        </div>
      ) : (
        <>
          {data && data.cap > 0 && (
            <p className="mb-3 font-mono text-xs tabular-nums text-muted-foreground">
              {data.usedToday}/{data.cap} runs today
            </p>
          )}

          {data?.schedules && data.schedules.length > 0 ? (
            <ul className="divide-y divide-border/60 border-y border-border/60">
              {data.schedules.map((s) => (
                <ScheduleRow key={s.id} schedule={s} onChanged={refresh} />
              ))}
            </ul>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-[10px] bg-muted/30 px-6 py-12 text-center">
              <CalendarClock className="size-5 text-muted-foreground/60" aria-hidden />
              <div>
                <p className="text-sm font-medium text-foreground">No schedules yet</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  A prompt plus a time is enough to start
                </p>
              </div>
              <Link
                to="/schedules/new"
                search={{ id: undefined }}
                className={cn(buttonVariants({ size: 'sm' }), 'h-11 gap-1.5 px-3 sm:h-8')}
              >
                <Plus className="size-4" aria-hidden />
                New schedule
              </Link>
            </div>
          )}

          {data?.runs && data.runs.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-2 text-xs font-medium text-muted-foreground">Recent runs</h2>
              <ul className="divide-y divide-border/60 border-y border-border/60">
                {data.runs.map((r) => (
                  <RunRow key={r.id} run={r} showThreadLink />
                ))}
              </ul>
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

/**
 * The next run as a timetable cell: day above, time below, both mono and
 * tabular so a column of rows reads as a departure board. This is the one
 * place on the page that carries the accent.
 */
function nextRunCell(iso: string) {
  const d = new Date(iso)
  return {
    day: d.toLocaleDateString(undefined, { weekday: 'short' }),
    date: d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }),
    time: d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false }),
  }
}

function ScheduleRow({
  schedule,
  onChanged,
}: {
  schedule: ScheduleRowView
  onChanged: () => void
}) {
  const mode = getModeConfig(schedule.agentId)
  const held = schedule.lastStatus === 'held'
  const next = nextRunCell(schedule.nextRunAt)
  // Per-agent mutator for this schedule's agent (create/edit/delete share it).
  const agent = useAgentSchedules(schedule.agentId)
  const [running, setRunning] = useState(false)
  // A generic schedule has no agent page to edit it from and no agent route to
  // mutate it through, so every action below branches on this.
  const generic = isGenericSchedule(schedule)
  const prompt = genericPrompt(schedule)

  return (
    <li className="flex flex-col gap-3 py-3 md:flex-row md:items-center md:gap-4">
      {/* Timetable cell — the accent lives here and nowhere else. */}
      <div className="flex shrink-0 items-baseline gap-2 md:w-24 md:flex-col md:items-start md:gap-0">
        <span className="font-mono text-xs text-muted-foreground">
          {next.day} {next.date}
        </span>
        <span
          className={cn(
            'font-mono text-sm tabular-nums',
            schedule.enabled && !held ? 'text-primary' : 'text-muted-foreground',
          )}
        >
          {next.time}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {mode?.icon && (
            <mode.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          )}
          <span className="min-w-0 truncate text-sm font-medium text-foreground">
            {scheduleTitle(mode, schedule.agentId)}
          </span>
          {/* One quiet line instead of three pills. */}
          <span className="shrink-0 text-xs text-muted-foreground">
            {schedule.cadence} · {schedule.timezone}
            {held && <span className="text-destructive"> · held</span>}
            {!schedule.enabled && !held && <span> · paused</span>}
          </span>
        </div>
        {prompt && (
          <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground/80">{prompt}</p>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1 md:flex-nowrap">
        <Switch
          checked={schedule.enabled}
          onCheckedChange={async (on) => {
            const res = generic
              ? await updateGenericSchedule(schedule.id, { enabled: on })
              : await agent.update(schedule.id, { enabled: on })
            if (res.ok) onChanged()
            else toast.error(res.error ?? 'Could not update schedule')
          }}
          aria-label={`${schedule.enabled ? 'Pause' : 'Resume'} ${scheduleTitle(mode, schedule.agentId)}`}
        />
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-11 text-muted-foreground hover:text-foreground md:size-8"
          disabled={running}
          onClick={async () => {
            setRunning(true)
            const res = await agent.runNow(schedule.id)
            setRunning(false)
            if (res.ok) toast.success('Run started — refresh in a moment to see it')
            else toast.error(res.error ?? 'Could not run schedule')
          }}
          aria-label="Run now"
        >
          {running ? (
            <Loader2Icon className="size-4 animate-spin" aria-hidden />
          ) : (
            <Play className="size-4" aria-hidden />
          )}
        </Button>
        <Link
          to={generic ? '/schedules/new' : '/agents/$agentId'}
          params={generic ? {} : { agentId: schedule.agentId }}
          search={generic ? { id: schedule.id } : undefined}
          className={cn(
            buttonVariants({ variant: 'ghost', size: 'icon-sm' }),
            'size-11 text-muted-foreground hover:text-foreground md:size-8',
          )}
          aria-label="Edit schedule"
        >
          <Pencil className="size-4" aria-hidden />
        </Link>
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-11 text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:size-8"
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
          aria-label="Delete schedule"
        >
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </div>
    </li>
  )
}
