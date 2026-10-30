/**
 * One row of a schedule's run history.
 *
 * Lives here rather than in a route because `/schedules` and
 * `/agents/$agentId` both render it and had already drifted apart (only one
 * showed the "View thread" link). The two copies also used a raw
 * `text-emerald-600` for success while the rest of the app uses the semantic
 * `text-success` token (TICKET-068).
 */
import { Link } from '@tanstack/react-router'
import { AlertTriangle, CheckCircle2, Clock, XCircle } from 'lucide-react'
import { Card, CardContent } from '#/components/ui/card'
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
  return (
    <Card className="py-0">
      <CardContent className="flex items-center justify-between gap-3 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Icon className={cn('size-4 shrink-0', className)} aria-hidden />
          <div className="min-w-0">
            <p className="text-sm">{label}</p>
            {run.error && <p className="text-xs break-words text-muted-foreground">{run.error}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <div className="text-right text-xs text-muted-foreground">
            <p>{new Date(run.scheduledFor).toLocaleString()}</p>
            {run.creditsSpent != null && (
              <p>
                {run.creditsSpent} {run.creditsSpent === '1' ? 'credit' : 'credits'}
              </p>
            )}
          </div>
          {showThreadLink && run.threadId && (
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
