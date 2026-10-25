/**
 * Loading placeholder shown while a thread's messages are fetched.
 *
 * Mirrors the real transcript: bubbles right/left aligned, the same max width
 * and gutters as `MessageItem`, so the content does not jump sideways when the
 * real messages land. The widths taper down the column and the last block fades
 * out, which reads as "history continuing" rather than "four identical rows".
 *
 * `animate-pulse` on the wrapper is one opacity animation for the whole tree
 * instead of one per bar, and it is suppressed by the global reduced-motion
 * guard in `styles.css`.
 */
import { Skeleton } from "#/components/ui/skeleton";

export function ChatSkeleton() {
  return (
    <div
      className="mx-auto w-full max-w-3xl animate-pulse px-2 pt-3 md:px-4"
      role="status"
      aria-label="Loading conversation"
    >
      <UserSkeleton width="w-40" />
      <AssistantSkeleton lines={["w-full", "w-[92%]", "w-[85%]", "w-[58%]"]} titleWidth="w-28" />
      <UserSkeleton width="w-56" />
      <AssistantSkeleton
        lines={["w-full", "w-[78%]"]}
        titleWidth="w-20"
        className="opacity-60"
      />
    </div>
  );
}

/** Collapsed user-bubble placeholder aligned to the right edge. */
function UserSkeleton({ width }: { width: string }) {
  return (
    <div className="group mb-3 flex w-full max-w-[95%] flex-col items-end gap-2 md:ml-auto">
      <div className="flex w-fit max-w-full min-w-0 flex-col gap-2 overflow-hidden rounded-xl bg-secondary px-4 py-3">
        <Skeleton className={`h-4 ${width} bg-muted-foreground/10`} />
      </div>
    </div>
  );
}

/** Multi-line assistant-bubble placeholder. */
function AssistantSkeleton({
  lines,
  titleWidth,
  className,
}: {
  lines: string[];
  titleWidth: string;
  className?: string;
}) {
  return (
    <div className={`group mb-8 flex w-full max-w-[95%] flex-col gap-2 ${className ?? ""}`}>
      <div className="flex w-fit max-w-full min-w-0 flex-col gap-2 overflow-hidden text-sm">
        <Skeleton className={`h-4 ${titleWidth} rounded-md bg-muted-foreground/10`} />
        <div className="w-full max-w-full space-y-2 pt-1">
          {lines.map((width, i) => (
            <Skeleton key={i} className={`h-4 ${width} rounded-md bg-muted-foreground/10`} />
          ))}
        </div>
      </div>
    </div>
  );
}
