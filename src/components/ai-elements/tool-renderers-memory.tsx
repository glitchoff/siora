"use client";

import { Brain, Trash2, UserRound } from "lucide-react";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import { out, isLoading } from "./tool-part-utils";

registerToolRenderer("add_memory", ({ part }) => {
  const o = out(part);
  const input = (part.input ?? {}) as Record<string, unknown>;
  const subject = String(input.content ?? "").trim();

  if (isLoading(part)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground/60 pl-1">
        <Brain className="size-3.5 shrink-0 animate-pulse" />
        Remembering…
      </span>
    );
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 pl-1 text-xs text-muted-foreground/60">
      <UserRound className="size-3.5 shrink-0" />
      <span className="shrink-0">Remembered</span>
      {subject && <span className="truncate text-muted-foreground/80">{subject}</span>}
      {!subject && typeof o?.note === "string" && <span>{o.note}</span>}
    </span>
  );
});

registerToolRenderer("delete_memory", ({ part }) => {
  const o = out(part);
  const input = (part.input ?? {}) as Record<string, unknown>;
  const subject = String(input.topic ?? "").trim();

  if (isLoading(part)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground/60 pl-1">
        <Trash2 className="size-3.5 shrink-0 animate-pulse" />
        Forgetting…
      </span>
    );
  }

  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 pl-1 text-xs text-muted-foreground/60">
      <Trash2 className="size-3.5 shrink-0" />
      <span className="shrink-0">Forgotten</span>
      {subject && <span className="truncate text-muted-foreground/80">{subject}</span>}
      {!subject && typeof o?.note === "string" && <span>{o.note}</span>}
    </span>
  );
});