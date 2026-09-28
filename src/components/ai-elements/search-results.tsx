"use client";

/* eslint-disable @next/next/no-img-element */
import React, { useState, memo, useEffect, useRef } from "react";
import {
  Globe,
  ChevronDown,
  GraduationCap,
  Terminal,
  FileCode,
  BookOpen,
  Link2,
  Loader2,
} from "lucide-react";
import { cn } from "#/lib/utils";

// ── Shared result shape ───────────────────────────────────────────────────────

export interface UnifiedResult {
  /** Display title */
  title: string;
  /** URL to link to (may be a constructed GitHub URL for code results) */
  url: string;
  /** Right-hand meta label: domain, repo, source name, etc. */
  meta?: string;
  /** Secondary line below title */
  sub?: string;
  /** Monospace styling for meta/sub (code results) */
  mono?: boolean;
}

export interface SearchPanelProps {
  /** Heading shown in the collapsible trigger */
  label: string;
  /** Icon element rendered beside the label */
  icon: React.ReactNode;
  /** Optional query pills shown below the header */
  queries?: string[];
  /** Results list */
  results: UnifiedResult[];
  /** Accent class for query pills & icon color, e.g. "text-brand" */
  accent?: string;
  /** Border accent class, e.g. "border-brand/20" */
  borderAccent?: string;
  /** Pill bg accent, e.g. "bg-brand/10 border-brand/20 text-brand/80" */
  pillAccent?: string;
  /** Whether search or retrieve is actively loading */
  isLoading?: boolean;
}

// ── Favicon helper ────────────────────────────────────────────────────────────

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

// ── Single Row ────────────────────────────────────────────────────────────────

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
    <div className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/20 transition-colors group">
      {/* Icon / Favicon */}
      <div className="w-4 h-4 shrink-0 flex items-center justify-center rounded-sm overflow-hidden">
        {faviconUrl && !imgFailed ? (
          <img
            src={faviconUrl}
            alt=""
            width={16}
            height={16}
            className={cn("object-contain", !imgLoaded && "opacity-0")}
            onLoad={() => setImgLoaded(true)}
            onError={() => setImgFailed(true)}
          />
        ) : (
          <span className="text-muted-foreground/40 flex items-center justify-center">
            {FallbackIcon}
          </span>
        )}
      </div>

      {/* Title + sub */}
      <div className="flex-1 min-w-0">
        <span
          className={cn(
            "text-sm text-foreground/90 truncate group-hover:text-foreground transition-colors block",
            result.mono && "font-mono"
          )}
        >
          {result.title}
        </span>
        {result.sub && (
          <span
            className={cn(
              "text-[10px] text-muted-foreground/50 truncate block leading-tight",
              result.mono && "font-mono"
            )}
          >
            {result.sub}
          </span>
        )}
      </div>

      {/* Right-side meta */}
      {domain && (
        <span
          className={cn(
            "shrink-0 text-xs text-muted-foreground/50 ml-3 hidden sm:block",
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
    <a href={result.url} target="_blank" rel="noopener noreferrer" className="block">
      {inner}
    </a>
  );
});

// ── Loading skeleton ──────────────────────────────────────────────────────────

export function SearchPanelSkeleton({
  label = "Searching…",
  icon,
}: {
  label?: string;
  icon?: React.ReactNode;
}) {
  return (
    <div className="not-prose my-3 w-full rounded-xl border border-border/50 overflow-hidden bg-card/20">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border/20">
        <span className="text-muted-foreground/40">
          {icon ?? <Globe className="h-3.5 w-3.5" />}
        </span>
        <span className="text-sm font-medium text-muted-foreground/40">{label}</span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground/20 ml-auto" />
      </div>
      {/* pill skeletons */}
      <div className="flex gap-1.5 px-4 py-2 border-b border-border/10">
        {[80, 120, 60].map((w, i) => (
          <div
            key={i}
            className="h-5 rounded-full bg-muted/30 animate-pulse"
            style={{ width: w, animationDelay: `${i * 80}ms` }}
          />
        ))}
      </div>
      {/* row skeletons */}
      {[...Array(4)].map((_, i) => (
        <div
          key={i}
          className="flex items-center gap-3 px-4 py-2.5 border-b border-border/10 last:border-0"
        >
          <div
            className="w-4 h-4 rounded-sm bg-muted/40 animate-pulse shrink-0"
            style={{ animationDelay: `${i * 60}ms` }}
          />
          <div
            className="h-3.5 bg-muted/25 rounded animate-pulse flex-1"
            style={{ animationDelay: `${i * 60 + 30}ms` }}
          />
          <div
            className="h-3 w-20 bg-muted/15 rounded animate-pulse shrink-0 hidden sm:block"
            style={{ animationDelay: `${i * 60 + 50}ms` }}
          />
        </div>
      ))}
    </div>
  );
}

// ── Main unified panel ────────────────────────────────────────────────────────

export function SearchPanel({
  label,
  icon,
  queries = [],
  results,
  accent = "text-muted-foreground",
  borderAccent = "border-border/50",
  pillAccent = "bg-muted/40 border-border/30 text-muted-foreground",
  isLoading = false,
}: SearchPanelProps) {
  const [isOpen, setIsOpen] = useState(isLoading);

  const prevIsLoadingRef = useRef(isLoading);
  useEffect(() => {
    if (isLoading !== prevIsLoadingRef.current) {
      if (isLoading) {
        setIsOpen(true);
      } else {
        setIsOpen(false);
      }
      prevIsLoadingRef.current = isLoading;
    }
  }, [isLoading]);

  if ((!results || results.length === 0) && !isLoading) return null;

  if ((!results || results.length === 0) && isLoading) {
    return <SearchPanelSkeleton label={label} icon={icon} />;
  }

  return (
    <div className={cn("not-prose my-3 w-full rounded-xl border overflow-hidden bg-card/20", borderAccent)}>
      {/* ── Header ── */}
      <button
        onClick={() => setIsOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-muted/20 transition-colors"
      >
        <span className={cn("shrink-0", accent)}>{icon}</span>
        <span className="text-sm font-medium text-foreground/80 flex-1 text-left">{label}</span>
        {isLoading && (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground/60 mr-1 shrink-0" />
        )}
        <ChevronDown
          className={cn(
            "h-3.5 w-3.5 text-muted-foreground/60 transition-transform duration-200",
            !isOpen && "-rotate-90"
          )}
        />
      </button>

      {isOpen && (
        <>
          {/* ── Query pills ── */}
          {queries.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-4 py-2 border-t border-border/20 bg-muted/5">
              {queries.map((q, i) => (
                <span
                  key={i}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px]",
                    pillAccent
                  )}
                >
                  <span className={cn("shrink-0 opacity-60", accent)}>{icon}</span>
                  {q}
                </span>
              ))}
            </div>
          )}

          {/* ── Results ── */}
          <div className="divide-y divide-border/20 border-t border-border/20">
            {results.map((r, i) => (
              <ResultRow key={i} result={r} icon={icon} />
            ))}
            {isLoading && (
              <div className="flex items-center gap-3 px-4 py-2.5 bg-muted/5 animate-pulse">
                <div className="w-4 h-4 rounded-sm bg-muted/40 shrink-0" />
                <div className="h-3.5 bg-muted/25 rounded flex-1 animate-pulse" />
                <div className="h-3 w-20 bg-muted/15 rounded shrink-0 hidden sm:block animate-pulse" />
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ── Convenience wrappers kept for backwards compat ────────────────────────────

/** Web / DuckDuckGo search results */
export function SearchResults({
  results,
  source,
  query,
  isLoading,
}: {
  results: Array<{ title: string; url: string; snippet?: string; content?: string; author?: string }>;
  source?: string;
  query?: string | string[];
  isLoading?: boolean;
}) {
  const icon = <Globe className="h-3.5 w-3.5" />;
  const label = source || "Web Search";
  const queries = Array.isArray(query) ? query.filter(Boolean) as string[] : query ? [query] : [];

  if (isLoading) return <SearchPanelSkeleton label={label} icon={icon} />;
  if (!results?.length) return null;

  const unified: UnifiedResult[] = results.map((r) => ({
    title: r.title,
    url: r.url,
    sub: r.snippet || r.content?.substring(0, 100),
  }));

  return (
    <SearchPanel
      label={label}
      icon={icon}
      queries={queries}
      results={unified}
    />
  );
}

/** Academic paper results */
export function AcademicResults({
  results,
  total,
  source,
  query,
  isLoading,
}: {
  results: Array<{ title: string; url: string; authors: string[]; abstract?: string; year?: number; source: string }>;
  total?: number;
  source?: string;
  query?: string;
  isLoading?: boolean;
}) {
  const icon = <GraduationCap className="h-3.5 w-3.5" />;
  const label = source || "Academic Search";

  if (isLoading) return <SearchPanelSkeleton label={label} icon={icon} />;
  if (!results?.length) return null;

  const unified: UnifiedResult[] = results.map((r) => {
    const authorLine = r.authors.slice(0, 3).join(", ") + (r.authors.length > 3 ? " et al." : "");
    return {
      title: r.title,
      url: r.url,
      meta: [r.source, r.year].filter(Boolean).join(" · "),
      sub: authorLine || r.abstract?.substring(0, 100),
    };
  });

  return (
    <SearchPanel
      label={label}
      icon={icon}
      queries={query ? [query] : []}
      results={unified}
      accent="text-brand"
      borderAccent="border-brand/20"
      pillAccent="bg-brand/10 border-brand/20 text-brand/80"
    />
  );
}

/** Code search results (grep.app) */
export function CodeSearchResults({
  results,
  total,
  query,
  isLoading,
}: {
  results: Array<{ repo: string; path: string; branch?: string; snippet?: string; matches?: number }>;
  total?: number;
  query?: string;
  isLoading?: boolean;
}) {
  const icon = <Terminal className="h-3.5 w-3.5" />;
  const label = "Code Search";

  if (isLoading) return <SearchPanelSkeleton label={label} icon={icon} />;
  if (!results?.length) return null;

  const unified: UnifiedResult[] = results.map((r) => ({
    title: r.path,
    url: `https://github.com/${r.repo}/blob/${r.branch || "main"}/${r.path}`,
    meta: r.repo,
    sub: r.snippet,
    mono: true,
  }));

  return (
    <SearchPanel
      label={label}
      icon={icon}
      queries={query ? [query] : []}
      results={unified}
      accent="text-warning"
      borderAccent="border-warning/20"
      pillAccent="bg-warning/10 border-warning/20 text-warning/80"
    />
  );
}

/** URL Retrieve results */
export function RetrieveResults({
  results,
  urls,
  isLoading,
}: {
  results: Array<{ url: string; content: string | null; error: string | null }>;
  urls?: string[];
  isLoading?: boolean;
}) {
  const icon = <Link2 className="h-3.5 w-3.5" />;
  const label = "Retrieved";

  if (isLoading) return <SearchPanelSkeleton label={label} icon={icon} />;
  if (!results?.length) return null;

  const unified: UnifiedResult[] = results
    .filter((r) => r.content)
    .map((r) => ({
      title: (() => { try { return new URL(r.url).hostname.replace(/^www\./, ""); } catch { return r.url; } })(),
      url: r.url,
      sub: r.content?.substring(0, 120),
    }));

  if (!unified.length) return null;

  return (
    <SearchPanel
      label={label}
      icon={icon}
      results={unified}
      accent="text-info"
      borderAccent="border-info/20"
      pillAccent="bg-info/10 border-info/20 text-info/80"
    />
  );
}
