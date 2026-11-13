"use client";

import { Clapperboard, BookOpen } from "lucide-react";
import { cn } from "#/lib/utils";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import type { ToolPartData } from "#/lib/ai/tool-registry";
import {
  SearchPanel,
  SearchPanelSkeleton,
  type UnifiedResult,
} from "./search-results";
import { Tool, ToolHeader, ToolContent, ToolOutput } from "./tool";
import { ACCENTS } from "./tool-part-themes";
import { out, arr, isLoading } from "./tool-part-utils";

/**
 * Stand-in for next/image, which this stack doesn't have.
 *
 * `fill` is honoured rather than ignored — the poster containers are
 * `relative h-40 overflow-hidden`, so without absolute positioning the image
 * renders at its intrinsic size and overflows instead of covering. `unoptimized`
 * is accepted and dropped: a plain <img> is never optimized anyway.
 */
function Image({
  src,
  alt,
  className,
  fill,
  loading,
}: {
  src: string;
  alt: string;
  className?: string;
  fill?: boolean;
  unoptimized?: boolean;
  loading?: "lazy" | "eager";
}) {
  return (
    <img
      src={src}
      alt={alt}
      className={cn(fill && "absolute inset-0 h-full w-full", className)}
      loading={loading}
    />
  );
}

// ── Anime card types ──────────────────────────────────────────────────────────

interface AnimeCardData {
  mal_id: number;
  title: string;
  title_english?: string;
  type?: string;
  episodes?: number | null;
  score?: number;
  year?: number;
  rank?: number;
  genres?: string[];
  image?: string;
  coverImage?: string;
  url?: string;
}

// ── Shared components ─────────────────────────────────────────────────────────

export function AnimeCardGrid({
  items,
  disableScroll = false,
}: {
  items: AnimeCardData[];
  disableScroll?: boolean;
}) {
  if (!items.length) return null;
  return (
    <div
      className={cn(
        "gap-2",
        // A catalogue is read, not scrolled through a peephole: wrap the cards
        // into whole rows so nothing is clipped mid-poster. The `@container`
        // query on the parent decides how many fit; no fixed widths.
        disableScroll
          ? "grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))]"
          : "thin-scrollbar flex overflow-x-auto pb-1 [&>a]:w-32 [&>a]:shrink-0",
      )}
    >
      {items.map((a, index) => (
        <a
          key={a.mal_id ?? `anime-${index}`}
          href={a.url || (a.mal_id ? `https://myanimelist.net/anime/${a.mal_id}` : "#")}
          target="_blank"
          rel="noopener noreferrer"
          className="group flex min-w-0 flex-col overflow-hidden rounded-lg border border-border/30 bg-card/20 shadow-xs transition-colors hover:bg-card/40"
        >
          <div className="relative h-40 overflow-hidden bg-muted/20">
            {(() => {
              const poster = a.image || a.coverImage;
              return poster ? (
                <Image
                  src={poster}
                  alt={a.title}
                  fill
                  className="object-cover transition-transform duration-300 group-hover:scale-105"
                  unoptimized
                  loading="lazy"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-muted-foreground/20">
                  <Clapperboard className="h-7 w-7" />
                </div>
              );
            })()}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/70 to-transparent" />
            {a.score != null && a.score > 0 && (
              <div className="pointer-events-none absolute bottom-1 left-1.5 flex items-center gap-0.5 font-semibold text-[10px] text-warning leading-none">
                <span>&#9733;</span>
                {a.score.toFixed(1)}
              </div>
            )}
            {a.rank != null && a.rank > 0 && (
              <div className="pointer-events-none absolute top-1 left-1.5 rounded-sm bg-black/60 px-1 py-0.5 font-bold text-[9px] text-info leading-none">
                #{a.rank}
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 p-1.5">
            <span className="line-clamp-2 font-semibold text-[11px] text-foreground/85 leading-tight transition-colors group-hover:text-foreground">
              {a.title_english || a.title}
            </span>
            <div className="mt-auto flex items-center gap-1 pt-0.5 text-[9px] text-muted-foreground/50">
              {a.type && <span>{a.type}</span>}
              {a.episodes != null && <span>{a.episodes} eps</span>}
              {a.year && (
                <>
                  <span className="text-muted-foreground/20">·</span>
                  <span>{a.year}</span>
                </>
              )}
            </div>
          </div>
        </a>
      ))}
    </div>
  );
}

export function AnimeDetailCard({ a }: {
  a: AnimeCardData & { synopsis?: string; themes?: string[]; status?: string; trailer?: string; studios?: string[]; popularity?: number; title_japanese?: string };
}) {
  if (!a) return null;
  return (
    <a
      href={a.url || `https://myanimelist.net/anime/${a.mal_id}`}
      target="_blank"
      rel="noopener noreferrer"
      className="flex gap-3 p-2.5 rounded-lg border border-border/30 bg-card/10 hover:bg-card/20 transition-colors group"
    >
      <div className="relative w-20 shrink-0 rounded-md overflow-hidden bg-muted/20" style={{ aspectRatio: "2/3" }}>
        {(() => {
          const poster = a.image || a.coverImage;
          return poster ? (
            <Image src={poster} alt={a.title} fill className="object-cover group-hover:scale-105 transition-transform duration-300" unoptimized loading="lazy" />
          ) : (
            <div className="flex items-center justify-center h-full text-muted-foreground/20">
              <Clapperboard className="h-6 w-6" />
            </div>
          );
        })()}
        {a.rank != null && a.rank > 0 && (
          <div className="absolute top-1 left-1 px-1 py-0.5 rounded-sm bg-black/60 text-[9px] font-bold text-white/80 leading-none">
            #{a.rank}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-1 min-w-0 flex-1 py-0.5">
        <div>
          <p className="text-sm font-semibold text-foreground/90 leading-tight group-hover:text-foreground transition-colors line-clamp-2">
            {a.title_english || a.title}
          </p>
          {a.title_english && a.title !== a.title_english && (
            <p className="text-[10px] text-muted-foreground/40 mt-0.5 truncate">{a.title}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground/60">
          {a.type && <span className="font-medium">{a.type}</span>}
          {a.episodes != null && <span>{a.episodes} eps</span>}
          {a.status && <span className="truncate">{a.status}</span>}
          {a.score != null && a.score > 0 && <span className="font-semibold text-warning/80">★ {a.score.toFixed(1)}</span>}
          {a.year && <span>{a.year}</span>}
        </div>
        {a.studios?.length ? (
          <p className="text-[10px] text-muted-foreground/40 truncate">{a.studios.join(", ")}</p>
        ) : null}
        {a.genres?.length ? (
          <div className="flex flex-wrap gap-1 mt-0.5">
            {a.genres.slice(0, 4).map((g) => (
              <span key={g} className="px-1.5 py-px rounded-full bg-muted/30 text-[9px] text-muted-foreground/50 border border-border/20">{g}</span>
            ))}
          </div>
        ) : null}
        {a.synopsis && (
          <p className="text-[10px] text-muted-foreground/55 leading-relaxed mt-0.5 line-clamp-3">{a.synopsis}</p>
        )}
      </div>
    </a>
  );
}

function AnimeError({ label, error }: { label: string; error: string }) {
  return (
    <Tool>
      <ToolHeader type="tool-output" state="output-error" title={label} />
      <ToolContent>
        <ToolOutput output={{ error }} errorText={error} />
      </ToolContent>
    </Tool>
  );
}

// ── Factory: anime/manga list renderer ───────────────────────────────────────

function makeAnimeListRenderer(label: string, icon: React.ReactNode) {
  return ({ part }: { part: ToolPartData }) => {
    const o = out(part);
    const results = arr<any>(o?.results ?? []);
    if (isLoading(part) && !results.length)
      return <SearchPanelSkeleton label={label} icon={icon} />;
    if (o?.error) return <AnimeError label={label} error={o.error as string} />;
    if (!results.length) return null;
    return <AnimeCardGrid items={results as AnimeCardData[]} />;
  };
}

// ── TMDB ──────────────────────────────────────────────────────────────────────

registerToolRenderer("movie_tv_search", ({ part }) => {
  const o = out(part);
  const r = o?.result as Record<string, unknown> | null;
  if (isLoading(part))
    return <SearchPanelSkeleton label="Movie / TV" icon={<Clapperboard className="h-3.5 w-3.5" />} />;
  if (!r) return null;
  const query = (part.input as any)?.query as string | undefined;
  const unified: UnifiedResult[] = [{
    title: r.title as string,
    url: `https://www.themoviedb.org/${r.type}/${r.id}`,
    meta: [r.year, r.rating ? `⭐ ${(r.rating as number).toFixed(1)}` : ""].filter(Boolean).join(" · "),
    sub: r.overview as string,
  }];
  return (
    <SearchPanel
      label="Movie / TV"
      icon={<Clapperboard className="h-3.5 w-3.5" />}
      queries={query ? [query] : []}
      results={unified}
      {...ACCENTS.lagoon}
    />
  );
});

function tmdbListRenderer(label: string, titleKey: "title" | "name") {
  return ({ part }: { part: ToolPartData }) => {
    const o = out(part);
    const results = arr<any>(o?.results);
    if (isLoading(part) && !results.length)
      return <SearchPanelSkeleton label={label} icon={<Clapperboard className="h-3.5 w-3.5" />} />;
    if (!results.length) return null;
    const unified: UnifiedResult[] = results.map((m: any) => ({
      title: m[titleKey] || m.title || m.name,
      url: `https://www.themoviedb.org/movie/${m.id}`,
      meta: [m.year, m.rating ? `⭐ ${(m.rating as number).toFixed(1)}` : ""].filter(Boolean).join(" · "),
      sub: m.overview,
    }));
    return (
      <SearchPanel
        label={label}
        icon={<Clapperboard className="h-3.5 w-3.5" />}
        results={unified}
        {...ACCENTS.lagoon}
      />
    );
  };
}

registerToolRenderer("trending_movies", tmdbListRenderer("Trending Movies", "title"));
registerToolRenderer("trending_tv", tmdbListRenderer("Trending TV", "name"));

// ── Anime ─────────────────────────────────────────────────────────────────────

const CLAPPERBOARD = <Clapperboard className="h-3.5 w-3.5" />;
const BOOKOPEN = <BookOpen className="h-3.5 w-3.5" />;

registerToolRenderer("search_anime", makeAnimeListRenderer("Anime Search", CLAPPERBOARD));
registerToolRenderer("get_seasonal_anime", makeAnimeListRenderer("Seasonal Anime", CLAPPERBOARD));
registerToolRenderer("get_top_anime", makeAnimeListRenderer("Top Anime", CLAPPERBOARD));

registerToolRenderer("get_anime_details", ({ part }) => {
  const o = out(part);
  if (isLoading(part))
    return <SearchPanelSkeleton label="Anime Details" icon={CLAPPERBOARD} />;
  if (!o) return null;
  if (o?.error) return <AnimeError label="Anime Details" error={o.error as string} />;
  return <AnimeDetailCard a={o as any} />;
});

// ── Manga ─────────────────────────────────────────────────────────────────────

registerToolRenderer("search_manga", makeAnimeListRenderer("Manga Search", BOOKOPEN));
registerToolRenderer("get_top_manga", makeAnimeListRenderer("Top Manga", BOOKOPEN));

registerToolRenderer("get_manga_details", ({ part }) => {
  const o = out(part);
  if (isLoading(part))
    return <SearchPanelSkeleton label="Manga Details" icon={BOOKOPEN} />;
  if (!o) return null;
  if (o?.error) return <AnimeError label="Manga Details" error={o.error as string} />;
  return <AnimeDetailCard a={o as any} />;
});
