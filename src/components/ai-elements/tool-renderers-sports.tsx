"use client";

import { Trophy } from "lucide-react";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import type { ToolPartData } from "#/lib/ai/tool-registry";
import {
  SearchPanel,
  SearchPanelSkeleton,
  type UnifiedResult,
} from "./search-results";
import { Tool, ToolHeader, ToolContent, ToolOutput } from "./tool";
import { EMERALD_THEME } from "./tool-part-themes";
import { out, arr, isLoading } from "./tool-part-utils";

const TROPHY = <Trophy className="h-3.5 w-3.5" />;

// ── Factory: generic sports SearchPanel renderer ─────────────────────────────

function makeSportsPanelRenderer(
  label: string,
  getUnified: (o: Record<string, unknown>) => UnifiedResult[],
  needsData: (o: Record<string, unknown>) => boolean = (o) => true,
) {
  return ({ part }: { part: ToolPartData }) => {
    const o = out(part);
    if (isLoading(part) && (!o || !needsData(o)))
      return <SearchPanelSkeleton label={label} icon={TROPHY} />;
    if (!o) return null;
    const results = getUnified(o);
    if (!results.length) return null;
    return <SearchPanel label={label} icon={TROPHY} results={results} {...EMERALD_THEME} />;
  };
}

registerToolRenderer(
  "get_sports_scoreboard",
  makeSportsPanelRenderer("Scoreboard", (o) =>
    arr<any>(o.games).map((g: any) => ({
      title: `${g.awayTeam} ${g.awayScore} — ${g.homeTeam} ${g.homeScore}`,
      url: "#",
      meta: g.status,
    })),
  (o) => arr(o.games).length > 0,
  ),
);

registerToolRenderer(
  "get_sports_news",
  makeSportsPanelRenderer("Sports News", (o) =>
    arr<any>(o.articles).map((a: any) => ({
      title: a.headline,
      url: "#",
      sub: a.description,
      meta: a.published ? new Date(a.published).toLocaleDateString() : undefined,
    })),
  (o) => arr(o.articles).length > 0,
  ),
);

registerToolRenderer(
  "get_sports_teams",
  makeSportsPanelRenderer("Teams", (o) =>
    arr<any>(o.teams ?? (o.team ? [o.team] : [])).map((t: any) => ({
      title: t.name,
      url: "#",
      meta: [t.abbrev, t.record].filter(Boolean).join(" · "),
    })),
  ),
);

registerToolRenderer(
  "get_sports_game_summary",
  makeSportsPanelRenderer("Game Summary", (o) => [{
    title: `${o.awayTeam} ${o.awayScore} — ${o.homeTeam} ${o.homeScore}`,
    url: "#",
    meta: o.status as string,
    sub: [o.venue, o.broadcast].filter(Boolean).join(" · "),
  }]),
);

registerToolRenderer(
  "get_sports_rankings",
  makeSportsPanelRenderer("Rankings", (o) =>
    arr<any>(o.rankings).map((r: any) => ({
      title: `#${r.rank} ${r.team}`,
      url: "#",
      meta: [r.record, r.points ? `${r.points} pts` : ""].filter(Boolean).join(" · "),
    })),
  (o) => arr(o.rankings).length > 0,
  ),
);

// ── Cricket — compact SearchPanel rows ───────────────────────────────────────

import { extractUnifiedResults } from "./tool-part-utils";

function makeCricketRenderer(label: string, needsData: (o: Record<string, unknown>) => boolean) {
  return ({ part }: { part: ToolPartData }) => {
    const o = out(part);
    if (isLoading(part) && (!o || !needsData(o)))
      return <SearchPanelSkeleton label={label} icon={TROPHY} />;
    if (!o) return null;
    const results = extractUnifiedResults(part);
    if (!results.length) return null;
    return <SearchPanel label={label} icon={TROPHY} results={results} {...EMERALD_THEME} />;
  };
}

registerToolRenderer(
  "get_cricket_scores",
  makeCricketRenderer("Cricket Scores", (o) => {
    const n = arr(o.liveMatches).length + arr(o.recentMatches).length + arr(o.upcomingMatches).length;
    return n > 0;
  }),
);
registerToolRenderer(
  "get_cricket_match_details",
  makeCricketRenderer("Match Details", (o) => arr(o.innings).length > 0),
);
registerToolRenderer(
  "get_cricket_match_commentary",
  makeCricketRenderer("Commentary", (o) => arr(o.commentary).length > 0),
);
