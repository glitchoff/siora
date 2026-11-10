/**
 * One row of a schedule's run history.
 *
 * Lives here rather than in a route because `/schedules` and
 * `/agents/$agentId` both render it and had already drifted apart (only one
 * showed the "View thread" link). The two copies also used a raw
 * `text-emerald-600` for success while the rest of the app uses the semantic
 * `text-success` token (TICKET-068).
 *
 * Rendered as a plain `<li>`: both callers list runs inside a divided list, so
 * a card here was a box inside a box.
 */
import { Link } from '@tanstack/react-router'
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react'
import { buttonVariants } from '#/components/ui/button'
import { cn } from '#/lib/utils'
import type { ScheduleRunView } from '#/lib/use-schedules'

/** How a ledger status is presented. `queued`/`running` share the clock. */
function presentation(status: string) {
  switch (status) {
    case 'done':
      return { Icon: CheckCircle2, className: 'text-success', label: 'Done' }
    case 'failed':
    case 'error':
      return { Icon: XCircle, className: 'text-destructive', label: 'Failed' }
    case 'skipped':
      return { Icon: AlertTriangle, className: 'text-muted-foreground', label: 'Skipped' }
    default:
      // queued | running | anything unknown
      return { Icon: Clock, className: 'text-muted-foreground', label: 'Queued' }
  }
}

export function RunRow({
  run,
  showThreadLink = false,
}: {
  run: ScheduleRunView
  /** `/agents/$agentId` already lists the thread inline; `/schedules` does not. */
  showThreadLink?: boolean
}) {
  const { Icon, className, label } = presentation(run.status)
  const when = new Date(run.scheduledFor)
  return (
    <li className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <Icon className={cn('size-4 shrink-0', className)} aria-hidden />
        <div className="min-w-0">
          <p className="text-sm text-foreground">{label}</p>
          {run.error && (
            <p className="text-xs break-words text-muted-foreground">{run.error}</p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 sm:shrink-0 sm:justify-end">
        <p className="font-mono text-xs tabular-nums text-muted-foreground">
          {when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}{' '}
          {when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}
          {run.creditsSpent != null && (
            <span className="ml-2">
              {run.creditsSpent} {run.creditsSpent === '1' ? 'credit' : 'credits'}
            </span>
          )}
        </p>
        {showThreadLink && run.threadId && (
          <Link
            to="/c/$id"
            params={{ id: run.threadId }}
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'sm' }),
              'h-11 px-2 text-xs sm:h-7',
            )}
          >
            View thread
          </Link>
        )}
      </div>
    </li>
  )
}
