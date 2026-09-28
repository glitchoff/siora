import type { ReactNode } from "react";
import {
  Globe,
  Link2,
  GraduationCap,
  Terminal,
  Clapperboard,
  Trophy,
  Clock,
  CloudSun,
  FlaskConical,
  BarChart3,
  Brain,
} from "lucide-react";
import { createElement } from "react";
import type { ToolPartData } from "#/lib/ai/tool-registry";
import type { UnifiedResult } from "./search-results";

// ── Low-level helpers ─────────────────────────────────────────────────────────

export function out(part: ToolPartData): Record<string, unknown> | null {
  return typeof part.output === "object" && part.output !== null
    ? (part.output as Record<string, unknown>)
    : null;
}

export function arr<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

export function isLoading(part: ToolPartData): boolean {
  return part.state === "input-available" || part.state === "input-streaming";
}

// ── Part extraction ───────────────────────────────────────────────────────────

export function extractToolPartData(part: any): ToolPartData | null {
  if (!part || typeof part !== "object") return null;
  const type = part.type ?? "";
  const toolName =
    type === "dynamic-tool"
      ? part.toolName
      : type.startsWith("tool-")
        ? type.replace(/^tool-/, "")
        : null;
  if (!toolName) return null;
  return {
    toolName,
    input: part.input ?? part.args ?? {},
    output: part.output,
    state:
      part.state ??
      (part.errorText
        ? "output-error"
        : part.output !== undefined
          ? "output-available"
          : part.input
            ? "input-available"
            : "input-streaming"),
    errorText: part.errorText,
  };
}

// ── Query pills ───────────────────────────────────────────────────────────────

export function getQueryPills(part: ToolPartData): string[] {
  const input = part.input as any;
  const toolName = part.toolName;

  // Tools with a real user-facing query carry it in input; tools whose
  // "pill" would just restate the step label return no pills.
  if (toolName === "crypto_price") {
    const ids = input?.ids;
    if (Array.isArray(ids)) return ids.map(String);
    if (typeof ids === "string") return [ids];
    return [];
  }
  if (toolName === "fear_greed_index") {
    return input?.days ? [`Fear & Greed (${input.days}d)`] : [];
  }
  if (toolName === "crypto_ohlc") {
    return input?.id ? [`${input.id} Chart`] : [];
  }

  if (!input) return [];
  const query =
    input.queries ||
    input.query ||
    input.q ||
    input.keyword ||
    input.url ||
    input.urls ||
    // args may be nested (some providers wrap input under args)
    input.args?.query ||
    input.args?.q;
  if (Array.isArray(query)) return query.filter(Boolean).map(String);
  if (typeof query === "string" && query.trim()) return [query.trim()];

  // Provider-native web search tools may have no input but carry the query in the output
  // (e.g. OpenAI web_search_preview: output.action.query)
  if (toolName === "web_search" || toolName === "duckduckgo_search") {
    const output = part.output as any;
    const actionQuery = output?.action?.query;
    if (typeof actionQuery === "string" && actionQuery.trim()) return [actionQuery.trim()];
    // Last resort: first result title gives context about what was searched
    const firstResult = output?.results?.[0];
    if (firstResult?.title && typeof firstResult.title === "string") return [firstResult.title];
  }

  return [];
}

// ── Unified result extraction ─────────────────────────────────────────────────

export function extractUnifiedResults(part: ToolPartData): UnifiedResult[] {
  const o = out(part);
  if (!o) return [];
  const toolName = part.toolName;

  if (toolName === "web_search" || toolName === "duckduckgo_search") {
    return arr<any>(o.results).map(r => ({
      title: r.title || "Web Search Result",
      url: r.url || "#",
      sub: r.snippet || r.content?.substring(0, 100),
    }));
  }

  if (toolName === "retrieve" || toolName === "basic_retrieve") {
    return arr<any>(o.results)
      .filter(r => r.content || r.url)
      .map(r => ({
        title: (() => {
          try {
            return new URL(r.url).hostname.replace(/^www\./, "");
          } catch {
            return r.url || "Retrieved Page";
          }
        })(),
        url: r.url || "#",
        sub: r.content?.substring(0, 120) || r.error || "Retrieved content",
      }));
  }

  if (toolName === "academic_search") {
    return arr<any>(o.results).map(r => {
      const authorLine = Array.isArray(r.authors)
        ? r.authors.slice(0, 3).join(", ") + (r.authors.length > 3 ? " et al." : "")
        : "";
      return {
        title: r.title || "Academic Paper",
        url: r.url || "#",
        meta: [r.source, r.year].filter(Boolean).join(" · "),
        sub: authorLine || r.abstract?.substring(0, 100),
      };
    });
  }

  if (toolName === "read_paper_abstract") {
    return arr<any>(o.results)
      .filter((r: any) => r.found)
      .map((r: any) => ({
        title: (r.title as string) || r.paperId || "Paper",
        url: (r.url as string) || "#",
        meta: [r.source, r.year].filter(Boolean).join(" · ") || undefined,
        sub: (r.abstract as string)?.substring(0, 120),
      }));
  }

  if (toolName === "read_arxiv_paper") {
    const arxivId = (part.input as any)?.arxivId as string | undefined;
    const section = (part.input as any)?.section as string | undefined;
    const paperUrl = `https://arxiv.org/abs/${arxivId}`;
    if (!section && o.sections) {
      return [
        {
          title: `arXiv:${arxivId}`,
          url: paperUrl,
          sub: (o.abstract as string)?.substring(0, 120),
        },
      ];
    }
    return [
      {
        title: (o.section as string) || section || `arXiv:${arxivId}`,
        url: paperUrl,
        meta: `arXiv:${arxivId}`,
        sub: (o.content as string)?.substring(0, 120),
      },
    ];
  }

  if (toolName === "grep_search") {
    return arr<any>(o.results).map(r => ({
      title: r.path || "File",
      url: `https://github.com/${r.repo}/blob/${r.branch || "main"}/${r.path}`,
      meta: r.repo,
      sub: r.snippet,
      mono: true,
    }));
  }

  if (toolName === "movie_tv_search") {
    const r = o.result as Record<string, unknown> | null;
    if (!r) return [];
    return [
      {
        title: r.title as string,
        url: `https://www.themoviedb.org/${r.type}/${r.id}`,
        meta: [r.year, r.rating ? `⭐ ${(r.rating as number).toFixed(1)}` : ""]
          .filter(Boolean)
          .join(" · "),
        sub: r.overview as string,
      },
    ];
  }

  if (toolName === "trending_movies" || toolName === "trending_tv") {
    const titleKey = toolName === "trending_movies" ? "title" : "name";
    return arr<any>(o.results).map((m: any) => ({
      title: m[titleKey] || m.title || m.name || "Media Title",
      url: `https://www.themoviedb.org/movie/${m.id}`,
      meta: [m.year, m.rating ? `⭐ ${(m.rating as number).toFixed(1)}` : ""]
        .filter(Boolean)
        .join(" · "),
      sub: m.overview,
    }));
  }

  if (
    toolName === "search_anime" ||
    toolName === "get_seasonal_anime" ||
    toolName === "get_top_anime" ||
    toolName === "search_manga" ||
    toolName === "get_top_manga"
  ) {
    const results = arr<any>(o.results ?? o.data ?? []);
    const prefix = toolName.includes("manga") ? "Manga" : "Anime";
    return results.map((a: any) => ({
      title: a.title || a.title_english || prefix,
      url: a.url || `https://myanimelist.net/${prefix.toLowerCase()}/${a.mal_id}`,
      meta: [a.year || a.aired?.prop?.from?.year, a.score ? `${a.score}` : ""]
        .filter(Boolean)
        .join(" · "),
    }));
  }

  if (toolName === "get_anime_details" || toolName === "get_manga_details") {
    const a = (o.data ?? o) as Record<string, unknown> | null;
    if (!a) return [];
    const prefix = toolName.includes("manga") ? "manga" : "anime";
    return [
      {
        title: (a.title as string) || `${prefix} Details`,
        url: (a.url as string) || `https://myanimelist.net/${prefix}/${a.mal_id}`,
        meta: [a.year, a.score ? `${a.score}` : ""].filter(Boolean).join(" · "),
      },
    ];
  }

  if (toolName === "get_sports_scoreboard") {
    return arr<any>(o.games).map((g: any) => ({
      title: `${g.awayTeam} ${g.awayScore} — ${g.homeTeam} ${g.homeScore}`,
      url: "#",
      meta: g.status,
    }));
  }

  if (toolName === "get_sports_news") {
    return arr<any>(o.articles).map((a: any) => ({
      title: a.headline,
      url: "#",
      sub: a.description,
      meta: a.published ? new Date(a.published).toLocaleDateString() : undefined,
    }));
  }

  if (toolName === "get_sports_teams") {
    return arr<any>(o.teams ?? (o.team ? [o.team] : [])).map((t: any) => ({
      title: t.name,
      url: "#",
      meta: [t.abbrev, t.record].filter(Boolean).join(" · "),
    }));
  }

  if (toolName === "get_sports_game_summary") {
    return [
      {
        title: `${o.awayTeam} ${o.awayScore} — ${o.homeTeam} ${o.homeScore}`,
        url: "#",
        meta: o.status as string,
        sub: [o.venue, o.broadcast].filter(Boolean).join(" · "),
      },
    ];
  }

  if (toolName === "get_sports_rankings") {
    return arr<any>(o.rankings).map((r: any) => ({
      title: `#${r.rank} ${r.team}`,
      url: "#",
      meta: [r.record, r.points ? `${r.points} pts` : ""].filter(Boolean).join(" · "),
    }));
  }

  if (toolName === "get_cricket_scores") {
    const all = [
      ...arr<any>(o.liveMatches),
      ...arr<any>(o.recentMatches),
      ...arr<any>(o.upcomingMatches),
    ];
    return all.map((m: any) => ({
      title: `${m.team1} ${m.team1Score} vs ${m.team2} ${m.team2Score}`,
      url: m.url || "#",
      sub: [m.matchInfo, m.status].filter(Boolean).join(" · "),
    }));
  }

  if (toolName === "get_cricket_match_details") {
    const md = o.matchDetails as Record<string, unknown> | undefined;
    return arr<any>(o.innings).map((inn: any) => ({
      title: `${inn.battingTeam} — ${inn.score}`,
      url: "#",
      meta: inn.bowlingTeam ? `vs ${inn.bowlingTeam}` : undefined,
      sub: inn.batsmen?.[0]
        ? `${inn.batsmen[0].name} ${inn.batsmen[0].runs ?? ""}${inn.batsmen[0].balls ? ` (${inn.batsmen[0].balls})` : ""}`
        : (md?.status as string | undefined),
    }));
  }

  if (toolName === "get_cricket_match_commentary") {
    return arr<any>(o.commentary).map((c: any) => ({
      title: c.ballMetric ? `Over ${c.ballMetric}` : (c.teamName || "Commentary"),
      url: "#",
      meta: c.overSummary?.currentScore,
      sub: c.text,
    }));
  }

  // Crypto tools
  if (toolName === "crypto_price") {
    return arr<any>(o.results).map((coin: any) => ({
      title: `${coin.name} (${coin.symbol})`,
      url: "#",
      meta:
        coin.price_change_percentage_24h != null
          ? `${coin.price_change_percentage_24h >= 0 ? "\u2191" : "\u2193"} ${Math.abs(coin.price_change_percentage_24h).toFixed(2)}%`
          : undefined,
      sub:
        coin.current_price != null
          ? `$${coin.current_price.toLocaleString(undefined, { minimumFractionDigits: 2 })}`
          : undefined,
    }));
  }

  if (toolName === "crypto_trending") {
    return arr<any>(o.results).map((c: any, i: number) => ({
      title: `#${i + 1} ${c.name} (${c.symbol})`,
      url: "#",
      meta: c.market_cap_rank ? `Rank #${c.market_cap_rank}` : undefined,
      sub: c.price
        ? `$${c.price.toLocaleString(undefined, { minimumFractionDigits: 2 })}`
        : undefined,
    }));
  }

  if (toolName === "crypto_market_data") {
    const totalMcap = o.total_market_cap as Record<string, number> | undefined;
    return [
      {
        title: "Global Crypto Market",
        url: "#",
        meta: totalMcap?.usd ? `$${(totalMcap.usd / 1e12).toFixed(2)}T` : undefined,
        sub: `BTC: ${(o.market_cap_percentage as any)?.btc?.toFixed(1)}% \u00b7 ETH: ${(o.market_cap_percentage as any)?.eth?.toFixed(1)}%`,
      },
    ];
  }

  if (toolName === "fear_greed_index") {
    const current = o.current as Record<string, any> | null;
    if (!current) return [];
    return [
      {
        title: `Fear & Greed: ${current.value}/100 \u2014 ${current.value_classification}`,
        url: "#",
        meta: `${(o.results as any[])?.length ?? 0} days`,
      },
    ];
  }

  if (toolName === "crypto_ohlc") {
    const latest = o.latest as Record<string, any> | null;
    return [
      {
        title: `${o.coin_id} Price History`,
        url: "#",
        meta:
          latest?.close != null
            ? `$${latest.close.toLocaleString(undefined, { minimumFractionDigits: 2 })}`
            : undefined,
        sub: `${(o.results as any[])?.length ?? 0} data points`,
      },
    ];
  }

  // Datetime
  if (toolName === "datetime") {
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
        // keep raw
      }
    }
    return display ? [{ title: display, url: "#" }] : [];
  }

  // Sandbox tools
  if (toolName === "sandbox_bash") {
    const output = (o.output as string | undefined) ?? "";
    const error = (o.error as string | undefined) ?? "";
    const exitCode = o.exitCode as number | undefined;
    const cmd = (part.input as any)?.command as string | undefined;
    const failed = exitCode !== undefined && exitCode !== 0;
    const preview = (output || error).split("\n").slice(0, 3).join(" ↵ ").substring(0, 120);
    return [
      {
        title: cmd ? (cmd.length > 60 ? cmd.slice(0, 57) + "…" : cmd) : "bash",
        url: "#",
        meta: exitCode !== undefined ? (failed ? `exit ${exitCode}` : "✓ ok") : undefined,
        sub: preview || undefined,
        mono: true,
      },
    ];
  }
  if (toolName === "sandbox_create_file") {
    return [{ title: (part.input as any)?.path ?? "file", url: "#", meta: "created", mono: true }];
  }
  if (toolName === "sandbox_str_replace") {
    return [{ title: (part.input as any)?.path ?? "file", url: "#", meta: "edited", mono: true }];
  }
  if (toolName === "sandbox_view") {
    const content = (o.content as string | undefined) ?? "";
    return [
      {
        title: (part.input as any)?.path ?? "view",
        url: "#",
        meta: content ? `${content.split("\n").length} lines` : undefined,
        mono: true,
      },
    ];
  }

  return [{ title: `Result from ${toolName}`, url: "#", sub: JSON.stringify(o).substring(0, 100) }];
}

// ── Group label + icon ────────────────────────────────────────────────────────

type Theme = {
  label: string;
  icon: ReactNode;
  accent: string;
  borderAccent: string;
  pillAccent: string;
};

export function getGroupLabelAndIcon(parts: ToolPartData[]): Theme {
  const names = new Set(parts.map(p => p.toolName));

  if (names.size === 1 && names.has("datetime")) {
    return {
      label: "Date & Time",
      icon: createElement(Clock, { className: "h-3.5 w-3.5" }),
      accent: "text-muted-foreground",
      borderAccent: "border-border/20",
      pillAccent: "bg-muted/10 border-border/20 text-muted-foreground/60",
    };
  }
  if (Array.from(names).every(n => n === "weather")) {
    return {
      label: "Weather",
      icon: createElement(CloudSun, { className: "h-3.5 w-3.5" }),
      accent: "text-info",
      borderAccent: "border-info/20",
      pillAccent: "bg-info/10 border-info/20 text-info/80",
    };
  }
  if (Array.from(names).every(n => n === "web_search" || n === "duckduckgo_search")) {
    return {
      label: "Web Search",
      icon: createElement(Globe, { className: "h-3.5 w-3.5" }),
      accent: "text-info",
      borderAccent: "border-info/20",
      pillAccent: "bg-info/10 border-info/20 text-info/80",
    };
  }
  if (
    Array.from(names).every(
      n => n === "retrieve" || n === "basic_retrieve" || n === "read_paper_abstract",
    )
  ) {
    return {
      label: "Retrieved Pages",
      icon: createElement(Link2, { className: "h-3.5 w-3.5" }),
      accent: "text-info",
      borderAccent: "border-info/20",
      pillAccent: "bg-info/10 border-info/20 text-info/80",
    };
  }
  if (Array.from(names).every(n => n === "academic_search")) {
    return {
      label: "Academic Search",
      icon: createElement(GraduationCap, { className: "h-3.5 w-3.5" }),
      accent: "text-brand",
      borderAccent: "border-brand/20",
      pillAccent: "bg-brand/10 border-brand/20 text-brand/80",
    };
  }
  if (Array.from(names).every(n => n === "grep_search")) {
    return {
      label: "Code Search",
      icon: createElement(Terminal, { className: "h-3.5 w-3.5" }),
      accent: "text-warning",
      borderAccent: "border-warning/20",
      pillAccent: "bg-warning/10 border-warning/20 text-warning/80",
    };
  }
  const ENTERTAINMENT = new Set([
    "movie_tv_search",
    "trending_movies",
    "trending_tv",
    "search_anime",
    "get_seasonal_anime",
    "get_top_anime",
    "get_anime_details",
    "search_manga",
    "get_manga_details",
    "get_top_manga",
  ]);
  if (Array.from(names).every(n => ENTERTAINMENT.has(n))) {
    return {
      label: "Entertainment & Media",
      icon: createElement(Clapperboard, { className: "h-3.5 w-3.5" }),
      accent: "text-brand",
      borderAccent: "border-brand/20",
      pillAccent: "bg-brand/10 border-brand/20 text-brand/80",
    };
  }
  const SPORTS = new Set([
    "get_sports_scoreboard",
    "get_sports_news",
    "get_sports_teams",
    "get_sports_game_summary",
    "get_sports_rankings",
    "get_cricket_scores",
    "get_cricket_match_details",
    "get_cricket_match_commentary",
  ]);
  if (Array.from(names).every(n => SPORTS.has(n))) {
    return {
      label: "Sports Update",
      icon: createElement(Trophy, { className: "h-3.5 w-3.5" }),
      accent: "text-success",
      borderAccent: "border-success/20",
      pillAccent: "bg-success/10 border-success/20 text-success/80",
    };
  }
  const CRYPTO = new Set([
    "crypto_price",
    "crypto_trending",
    "crypto_market_data",
    "fear_greed_index",
    "crypto_ohlc",
  ]);
  if (Array.from(names).every(n => CRYPTO.has(n))) {
    return {
      label: "Crypto & Prediction",
      icon: createElement(BarChart3, { className: "h-3.5 w-3.5" }),
      accent: "text-brand",
      borderAccent: "border-brand/20",
      pillAccent: "bg-brand/10 border-brand/20 text-brand/80",
    };
  }
  const MEMORY = new Set(["add_memory", "delete_memory"]);
  if (Array.from(names).every(n => MEMORY.has(n))) {
    return {
      label: "Memory",
      icon: createElement(Brain, { className: "h-3.5 w-3.5" }),
      accent: "text-destructive",
      borderAccent: "border-destructive/20",
      pillAccent: "bg-destructive/10 border-destructive/20 text-destructive/80",
    };
  }
  const SANDBOX = new Set([
    "sandbox_bash",
    "sandbox_create_file",
    "sandbox_str_replace",
    "sandbox_view",
  ]);
  if (Array.from(names).every(n => SANDBOX.has(n))) {
    return {
      label: "Code Sandbox",
      icon: createElement(FlaskConical, { className: "h-3.5 w-3.5" }),
      accent: "text-warning",
      borderAccent: "border-warning/20",
      pillAccent: "bg-warning/10 border-warning/20 text-warning/80",
    };
  }
  return {
    label: "Search & Research",
    icon: createElement(Globe, { className: "h-3.5 w-3.5" }),
    accent: "text-info",
    borderAccent: "border-info/20",
    pillAccent: "bg-info/10 border-info/20 text-info/80",
  };
}
