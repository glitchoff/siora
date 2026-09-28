"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "#/lib/utils";

export function ToolDebugPart({ part, index }: { part: any; index?: number }) {
  const [open, setOpen] = useState(true);
  if (!part) return null;

  return (
    <div className="p-3 my-2 rounded-lg border border-destructive/30 bg-destructive/10 text-xs text-destructive whitespace-pre-wrap">
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 mb-2 text-left"
      >
        <span className="font-bold flex-1">
          🐞 Debug Tool Part {index != null ? `[${index}]` : ""}
          {part.type ? ` (${part.type})` : ""}
          {part.toolName ? ` — ${part.toolName}` : ""}
        </span>
        <ChevronDown className={cn("h-3 w-3 shrink-0 transition-transform", !open && "-rotate-90")} />
      </button>
      {open && (
        <pre className="text-[11px] overflow-x-auto">
          {JSON.stringify(part, null, 2)}
        </pre>
      )}
    </div>
  );
}
