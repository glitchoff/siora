"use client";

/**
 * Renderers for the scheduling tools: `manage_schedule` (agent-scoped and the
 * generic chat schedules) plus the shared shape it returns.
 *
 * Direction: a desk calendar. A written appointment, a time, a next date.
 * Quiet chrome — the only thing that earns weight is the next-run line, because
 * that answers the question the user actually has: when does this happen again.
 * Times are mono + tabular so a column of schedules lines up.
 */

import { CalendarClock, CalendarCheck, CalendarX, ListChecks } from "lucide-react";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import type { ToolPartData } from "#/lib/ai/tool-registry";
import { out, arr, isLoading } from "./tool-part-utils";

type Row = Record<string, unknown>;

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function str(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** "08:00" → "8:00 AM". Falls back to the raw string if it is not HH:MM. */
function clock(hhmm: string): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm);
  if (!m) return hhmm;
  const h = Number(m[1]);
  const suffix = h < 12 ? "AM" : "PM";
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m[2]} ${suffix}`;
}

/** A trigger as a sentence: "Every weekday at 8:00 AM". */
function describeTrigger(trigger: Row | null | undefined): string {
  if (!trigger) return "";
  const cadence = str(trigger.cadence);
  const time = clock(str(trigger.timeLocal));
  if (cadence === "weekly") {
    const wd = Number(trigger.weekday ?? 0);
    return `Every ${WEEKDAYS[wd] ?? "week"} at ${time}`;
  }
  return `Every day at ${time}`;
}

/** Next run, relative where it helps. Absolute time always shown. */
function describeNext(nextRunAt: unknown): string {
  if (!nextRunAt) return "";
  const d = new Date(String(nextRunAt));
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const days = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() -
      new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) /
      86_400_000,
  );
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  if (days === 0) return `Next: today, ${time}`;
  if (days === 1) return `Next: tomorrow, ${time}`;
  if (days > 1 && days < 7)
    return `Next: ${WEEKDAYS[d.getDay()]}, ${time}`;
  return `Next: ${d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

function Shell({
  icon,
  label,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5 pl-1 py-1">
      <span className="mt-0.5 shrink-0 text-muted-foreground">{icon}</span>
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm leading-5 text-foreground">{label}</p>
        {children}
      </div>
    </div>
  );
}

function ScheduleLine({ schedule }: { schedule: Row }) {
  const trigger = (schedule.trigger ?? schedule) as Row;
  const action = schedule.action as Row | undefined;
  const prompt = str(action?.prompt);
  const summary = describeTrigger(trigger);
  const next = describeNext(schedule.nextRunAt);
  const enabled = schedule.enabled !== false;

  return (
    <div className="space-y-0.5">
      <p className="text-sm leading-5 text-foreground">
        {summary || "Scheduled run"}
      </p>
      {prompt && (
        <p className="truncate text-xs leading-4 text-muted-foreground">
          {prompt}
        </p>
      )}
      {next && enabled && (
        <p className="text-xs leading-4 text-muted-foreground/70 tabular-nums">
          {next}
        </p>
      )}
      {!enabled && (
        <p className="text-xs leading-4 text-muted-foreground/70">Paused</p>
      )}
    </div>
  );
}

const ICON = <CalendarClock className="size-4" strokeWidth={1.75} />;

// ── list ─────────────────────────────────────────────────────────────────────

registerToolRenderer("manage_schedule", ({ part }: { part: ToolPartData }) => {
  const input = (part.input ?? {}) as Row;
  const op = str(input.operation) || "list";
  const o = out(part);

  if (isLoading(part)) {
    const pending =
      op === "create"
        ? "Setting up schedule"
        : op === "cancel"
          ? "Pausing schedule"
          : op === "delete"
            ? "Deleting schedule"
            : op === "update"
              ? "Updating schedule"
              : "Checking schedules";
    return (
      <Shell
        icon={<CalendarClock className="size-4 animate-pulse" strokeWidth={1.75} />}
        label={pending}
      />
    );
  }

  if (!o || o.ok === false) {
    return (
      <Shell
        icon={<CalendarX className="size-4" strokeWidth={1.75} />}
        label={str(o?.error) || "Schedule action failed"}
      />
    );
  }

  if (op === "list") {
    const schedules = arr<Row>(o.schedules);
    if (schedules.length === 0) {
      return <Shell icon={ICON} label="No schedules yet" />;
    }
    return (
      <div className="pl-1 py-1 space-y-2">
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <ListChecks className="size-3.5" strokeWidth={1.75} />
          {schedules.length === 1 ? "1 schedule" : `${schedules.length} schedules`}
        </p>
        <div className="space-y-2 border-l pl-3 ml-1.5">
          {schedules.map((s, i) => (
            <ScheduleLine key={str(s.id) || i} schedule={s} />
          ))}
        </div>
      </div>
    );
  }

  const schedule = (o.schedule ?? null) as Row | null;
  if (op === "delete") {
    return (
      <Shell
        icon={<CalendarX className="size-4" strokeWidth={1.75} />}
        label="Schedule deleted"
      />
    );
  }

  if (op === "cancel") {
    return (
      <Shell
        icon={<CalendarX className="size-4" strokeWidth={1.75} />}
        label="Schedule paused"
      >
        {schedule && <ScheduleLine schedule={schedule} />}
      </Shell>
    );
  }

  return (
    <Shell
      icon={<CalendarCheck className="size-4" strokeWidth={1.75} />}
      label={op === "update" ? "Schedule updated" : "Schedule created"}
    >
      {schedule && <ScheduleLine schedule={schedule} />}
    </Shell>
  );
});
