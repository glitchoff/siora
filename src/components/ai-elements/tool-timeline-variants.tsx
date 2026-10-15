"use client";

/**
 * tool-timeline-variants.tsx — design explorations for the full tool-part group.
 *
 * Four complete shells over the same step list (`ToolTimelineSteps`), so the
 * body rendering is identical and only the framing changes:
 *
 *   card   — the current production look (bordered card + header row)
 *   inline — borderless one-liner, no card chrome, collapses into the prose
 *   rail   — terminal-flavoured: thin progress rail + dense monospace list
 *   pills  — header summarises as per-kind count pills instead of prose
 *
 * Exploratory only. Nothing here is wired into the app yet.
 */

import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "cn";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ListChecks,
  type LucideIcon,
} from "lucide-react";

import {
  ACTION_BY_KIND,
  KIND_ICON,
  Live,
  ToolTimelineSteps,
  WorkingStep,
  pickDominantKind,
} from "./tool-timeline";
import {
  groupTimelineParts,
  isPartDone,
  summarize,
  type TimelineGroup,
  type TimelineKind,
  type TimelinePart,
} from "./tool-timeline-parts";

// ── Shared model ───────────────────────────────────────────────────────────────

function useTimelineModel(parts: any[], isStreaming: boolean) {
  const groups = useMemo(
    () => groupTimelineParts(parts as TimelinePart[]),
    [parts]
  );
  const working = isStreaming || groups.some((g) => g.parts.some((p) => !isPartDone(p)));

  const [userOpen, setUserOpen] = useState(false);
  const wasWorking = useRef(false);
  const setOpen = useCallback((v: boolean) => setUserOpen(v), []);
  useEffect(() => {
    if (working && !wasWorking.current) {
      setUserOpen(true);
      wasWorking.current = true;
    } else if (!working) {
      wasWorking.current = false;
    }
  }, [working]);

  const doneCount = groups.filter((g) => g.parts.every(isPartDone)).length;
  const currentGroup = [...groups].reverse().find((g) =>
    g.parts.some((p) => !isPartDone(p))
  );
  const dominantKind = pickDominantKind(groups);

  return {
    groups,
    working,
    open: userOpen,
    setOpen,
    doneCount,
    total: groups.length,
    currentGroup,
    dominantKind,
    summary: working
      ? `${doneCount}/${groups.length} steps`
      : summarize(groups).join(" · "),
    actionLabel: `${ACTION_BY_KIND[currentGroup?.kind ?? "other"]}…`,
  };
}

type Model = ReturnType<typeof useTimelineModel>;

function GroupIcon({ kind }: { kind: TimelineKind }) {
  const Icon = KIND_ICON[kind] ?? ListChecks;
  return <Icon className="size-4 shrink-0 text-muted-foreground" />;
}

/** Per-kind counts, highest first — used by the `pills` header. */
function kindTally(groups: TimelineGroup[]) {
  const counts = new Map<TimelineKind, number>();
  for (const g of groups) counts.set(g.kind, (counts.get(g.kind) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
}

function EmptyWorking() {
  return (
    <div className="not-prose my-2 mb-3 w-full rounded-2xl border border-border/50 bg-card/30 px-3.5 py-3 shadow-sm">
      <WorkingStep />
    </div>
  );
}

/**
 * Smooth reveal for the collapsed body. `grid-rows` 0fr->1fr animates to the
 * content's natural height without measuring it, so tall step lists don't jump.
 */
function Reveal({
  open,
  children,
  className,
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none",
        open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
      )}
    >
      <div className={cn("min-h-0 overflow-hidden", className)}>{children}</div>
    </div>
  );
}

// ── A · Card (baseline, matches production) ───────────────────────────────────

function VariantCard({ groups, ...m }: Model) {
  const icon = m.working ? <Live /> : <GroupIcon kind={m.dominantKind} />;
  const label = m.working ? m.actionLabel : m.summary;
  return (
    <div className="not-prose mb-3 w-full rounded-2xl border border-border/50 bg-card/30 px-3.5 py-3 shadow-sm">
      <button
        type="button"
        onClick={() => m.setOpen(!m.open)}
        className="flex w-full items-center gap-2 text-left font-medium text-[15px] text-foreground"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {m.working && (
          <span className="shrink-0 text-muted-foreground text-xs tabular-nums">
            {m.summary}
          </span>
        )}
        <ChevronDownIcon
          className={`size-4 shrink-0 transition-transform ${m.open ? "rotate-180" : ""}`}
        />
      </button>
      <Reveal open={m.open} className="mt-3"><ToolTimelineSteps groups={groups} working={m.working} /></Reveal>
    </div>
  );
}

// ── B · Inline (no card, prose-continuous) ─────────────────────────────────────

function VariantInline({ groups, ...m }: Model) {
  const icon = m.working ? <Live /> : <GroupIcon kind={m.dominantKind} />;
  const label = m.working ? m.actionLabel : m.summary;
  return (
    <div className="not-prose my-1 mb-2 w-full text-sm">
      <button
        type="button"
        onClick={() => m.setOpen(!m.open)}
        className="group/inline flex w-full items-center gap-2 rounded-md py-1 text-left text-muted-foreground transition-colors hover:text-foreground"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate text-[13px]">{label}</span>
        {m.working && (
          <span className="shrink-0 text-xs tabular-nums opacity-70">{m.summary}</span>
        )}
        <ChevronRightIcon
          className={`size-3.5 shrink-0 opacity-60 transition-transform ${m.open ? "rotate-90" : ""}`}
        />
      </button>
      <Reveal open={m.open} className="mt-1 border-border/60 border-l pl-3"><ToolTimelineSteps groups={groups} working={m.working} /></Reveal>
    </div>
  );
}

// ── C · Rail (terminal-flavoured, progress-forward) ───────────────────────────

function VariantRail({ groups, ...m }: Model) {
  const pct = m.total === 0 ? 0 : Math.round((m.doneCount / m.total) * 100);
  const icon = m.working ? <Live /> : <GroupIcon kind={m.dominantKind} />;
  const label = m.working ? m.actionLabel : m.summary;
  return (
    <div className="not-prose mb-3 w-full overflow-hidden rounded-xl border border-border/60 bg-muted/20 font-mono">
      <div className="h-0.5 w-full bg-border/60">
        <div
          className={`h-full transition-[width] duration-300 ${m.working ? "bg-primary" : "bg-border"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <button
        type="button"
        onClick={() => m.setOpen(!m.open)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12px] text-muted-foreground"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="shrink-0 tabular-nums opacity-70">
          {m.doneCount}/{m.total}
        </span>
        <ChevronDownIcon
          className={`size-3.5 shrink-0 transition-transform ${m.open ? "rotate-180" : ""}`}
        />
      </button>
      <Reveal open={m.open} className="border-border/60 border-t px-3 py-2"><ToolTimelineSteps groups={groups} working={m.working} /></Reveal>
    </div>
  );
}

// ── D · Pills (kind-count header) ──────────────────────────────────────────────

function KindPill({ kind, count }: { kind: TimelineKind; count: number }) {
  const Icon: LucideIcon = KIND_ICON[kind] ?? ListChecks;
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border/60 bg-muted/30 px-2 py-0.5 text-[11px] text-muted-foreground">
      <Icon className="size-3" />
      {count}
    </span>
  );
}

function VariantPills({ groups, ...m }: Model) {
  const icon = m.working ? <Live /> : <GroupIcon kind={m.dominantKind} />;
  const label = m.working ? m.actionLabel : m.summary;
  return (
    <div className="not-prose mb-3 w-full rounded-2xl border border-border/50 bg-card/20 px-3 py-2.5">
      <button
        type="button"
        onClick={() => m.setOpen(!m.open)}
        className="flex w-full items-center gap-2 text-left"
      >
        {icon}
        <span className="min-w-0 flex-1 truncate text-[14px] text-foreground">{label}</span>
        <span className="flex shrink-0 items-center gap-1">
          {kindTally(groups).map(([kind, count]) => (
            <KindPill key={kind} kind={kind} count={count} />
          ))}
        </span>
        <ChevronDownIcon
          className={`size-4 shrink-0 text-muted-foreground transition-transform ${m.open ? "rotate-180" : ""}`}
        />
      </button>
      <Reveal open={m.open} className="mt-2.5"><ToolTimelineSteps groups={groups} working={m.working} /></Reveal>
    </div>
  );
}

// ── Entry ──────────────────────────────────────────────────────────────────────

const VARIANTS = {
  card: VariantCard,
  inline: VariantInline,
  rail: VariantRail,
  pills: VariantPills,
} as const;

export type ToolTimelineVariantName = keyof typeof VARIANTS;

export const TOOL_TIMELINE_VARIANTS = Object.keys(VARIANTS) as ToolTimelineVariantName[];

export const ToolTimelineVariant = memo(function ToolTimelineVariant({
  variant = "card",
  parts,
  isStreaming = false,
}: {
  variant?: ToolTimelineVariantName;
  parts: any[];
  isStreaming?: boolean;
}) {
  const model = useTimelineModel(parts, isStreaming);
  const Shell = VARIANTS[variant] ?? VariantCard;

  if (model.groups.length === 0) {
    if (!isStreaming) return null;
    return <EmptyWorking />;
  }
  return <Shell {...model} />;
});
