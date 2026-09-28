"use client";

import { registerToolRenderer } from "#/lib/ai/tool-registry";
import { out, isLoading } from "./tool-part-utils";

registerToolRenderer("datetime", ({ part }) => {
  const o = out(part);
  if (isLoading(part)) return null; // fast tool, skip skeleton
  if (!o) return null;

  const raw = (o.datetime as string) || (o.date as string) || (o.time as string);
  const timezone = (o.timezone as string) || undefined;

  let display = raw;
  if (raw) {
    try {
      const d = new Date(raw);
      if (!isNaN(d.getTime())) {
        display = new Intl.DateTimeFormat("en-US", {
          weekday: "short",
          year: "numeric",
          month: "short",
          day: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
          timeZone: timezone,
          timeZoneName: "short",
        }).format(d);
      }
    } catch {
      // keep raw if parsing fails
    }
  }

  if (!display) return null;

  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground/60 pl-1">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="10" />
        <polyline points="12 6 12 12 16 14" />
      </svg>
      {display}
    </span>
  );
});
