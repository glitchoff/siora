"use client";

import { Brain, Trash2, UserRound } from "lucide-react";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import { out, isLoading } from "./tool-part-utils";

registerToolRenderer("add_memory", ({ part }) => {
  const o = out(part);

  if (isLoading(part)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground/60 pl-1">
        <Brain className="size-3.5 shrink-0 animate-pulse" />
        Remembering…
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground/60 pl-1">
      <UserRound className="size-3.5 shrink-0" />
      {typeof o?.note === "string" ? o.note : "Memory will be saved."}
    </span>
  );
});

registerToolRenderer("delete_memory", ({ part }) => {
  const o = out(part);

  if (isLoading(part)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground/60 pl-1">
        <Trash2 className="size-3.5 shrink-0 animate-pulse" />
        Forgetting…
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground/60 pl-1">
      <Trash2 className="size-3.5 shrink-0" />
      {typeof o?.note === "string" ? o.note : "Memory will be updated."}
    </span>
  );
});