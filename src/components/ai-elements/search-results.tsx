"use client";

/* eslint-disable @next/next/no-img-element */
import { memo, useState } from "react";
import { cn } from "#/lib/utils.ts";
import type { UnifiedResult } from "./tool-part-utils.ts";

function getFaviconUrl(url: string): string | null {
  try {
    const domain = new URL(url).hostname;
    return `https://www.google.com/s2/favicons?sz=128&domain=${domain}`;
  } catch {
    return null;
  }
}

function getDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export const ResultRow = memo(function ResultRow({
  result,
  icon: FallbackIcon,
}: {
  result: UnifiedResult;
  icon: React.ReactNode;
}) {
  const [imgLoaded, setImgLoaded] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const isUrl = result.url.startsWith("http");
  const faviconUrl = isUrl ? getFaviconUrl(result.url) : null;
  const domain = result.meta ?? (isUrl ? getDomain(result.url) : "");

  const inner = (
    <div className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/20">
      <div className="flex size-4 shrink-0 items-center justify-center overflow-hidden rounded-sm">
        {faviconUrl && !imgFailed ? (
          <img
            alt=""
            className={cn("object-contain", !imgLoaded && "opacity-0")}
            height={16}
            onError={() => setImgFailed(true)}
            onLoad={() => setImgLoaded(true)}
            src={faviconUrl}
            width={16}
          />
        ) : (
          <span className="flex items-center justify-center text-muted-foreground/40">
            {FallbackIcon}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <span
          className={cn(
            "block truncate text-sm text-foreground/90 transition-colors group-hover:text-foreground",
            result.mono && "font-mono"
          )}
        >
          {result.title}
        </span>
        {result.sub && (
          <span
            className={cn(
              "block truncate text-[10px] leading-tight text-muted-foreground/50",
              result.mono && "font-mono"
            )}
          >
            {result.sub}
          </span>
        )}
      </div>

      {domain && (
        <span
          className={cn(
            "ml-3 hidden shrink-0 text-xs text-muted-foreground/50 sm:block",
            result.mono && "font-mono"
          )}
        >
          {domain}
        </span>
      )}
    </div>
  );

  if (!result.url || result.url === "#") return inner;

  return (
    <a
      className="block"
      href={result.url}
      rel="noopener noreferrer"
      target="_blank"
    >
      {inner}
    </a>
  );
});
