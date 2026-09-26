/**
 * Loading placeholder shown while a thread's messages are fetched.
 */
import { Skeleton } from "#/components/ui/skeleton";

export function ChatSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 space-y-8 animate-pulse">
      <UserSkeleton width="w-40" />
      <AssistantSkeleton lines={["w-full", "w-[92%]", "w-[85%]", "w-[60%]"]} titleWidth="w-28" />
      <UserSkeleton width="w-56" />
      <AssistantSkeleton lines={["w-full", "w-[75%]"]} titleWidth="w-20" />
    </div>
  );
}

/** Collapsed user-bubble placeholder aligned to the right edge. */
function UserSkeleton({ width }: { width: string }) {
  return (
    <div className="group flex w-full max-w-[95%] flex-col gap-2 ml-auto justify-end items-end">
      <div className="flex w-fit min-w-0 max-w-full flex-col gap-2 overflow-hidden rounded-lg bg-secondary px-4 py-3">
        <Skeleton className={`h-4 ${width} bg-muted-foreground/10`} />
      </div>
    </div>
  );
}

/** Multi-line assistant-bubble placeholder. */
function AssistantSkeleton({
  lines,
  titleWidth,
}: {
  lines: string[];
  titleWidth: string;
}) {
  return (
    <div className="group flex w-full max-w-[95%] flex-col gap-2">
      <div className="flex w-fit min-w-0 max-w-full flex-col gap-2 overflow-hidden text-sm">
        <Skeleton className={`h-4 ${titleWidth} bg-muted-foreground/10 rounded-md`} />
        <div className="space-y-2 pt-1 w-[40rem] max-w-full">
          {lines.map((width, i) => (
            <Skeleton key={i} className={`h-4 ${width} bg-muted-foreground/10 rounded-md`} />
          ))}
        </div>
      </div>
    </div>
  );
}