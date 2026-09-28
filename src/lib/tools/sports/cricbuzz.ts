import { tool } from "ai";
import { z } from "zod";

const HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&#x2F;/g, "/")
    .replace(/&nbsp;/g, " ");
}

function extractJsonObjectAt(html: string, index: number): any {
  const startIdx = html.indexOf('{', index);
  if (startIdx === -1) return null;
  
  let braceCount = 0;
  let endIdx = startIdx;
  for (let i = startIdx; i < html.length; i++) {
    if (html[i] === '{') {
      braceCount++;
    } else if (html[i] === '}') {
      braceCount--;
    }
    if (braceCount === 0) {
      endIdx = i + 1;
      break;
    }
  }
  
  try {
    return JSON.parse(html.slice(startIdx, endIdx));
  } catch (e) {
    return null;
  }
}

function extractParentJsonObjectAt(html: string, index: number): any {
  let braceCount = 0;
  let startIdx = index;
  while (startIdx > 0) {
    if (html[startIdx] === '{') {
      break;
    }
    startIdx--;
  }
  
  let endIdx = startIdx;
  let foundStart = false;
  for (let i = startIdx; i < html.length; i++) {
    if (html[i] === '{') {
      braceCount++;
      foundStart = true;
    } else if (html[i] === '}') {
      braceCount--;
    }
    if (foundStart && braceCount === 0) {
      endIdx = i + 1;
      break;
    }
  }
  
  try {
    return JSON.parse(html.slice(startIdx, endIdx));
  } catch (e) {
    return null;
  }
}

export const getCricketScoresTool = tool({
  description:
    "Get real-time cricket scores, match updates, statuses, and card details for live, recent, and upcoming cricket matches (including international, IPL, domestic leagues).",
  inputSchema: z.object({}),
  execute: async () => {
    try {
      const url = "https://www.cricbuzz.com/cricket-match/live-scores";
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        return { error: `Failed to fetch cricket scores: ${res.status} ${res.statusText}` };
      }
      const html = await res.text();

      // 1. Parse active live match card(s) from HTML (primary source for active scores)
      const cardStart = 'class="w-full bg-cbWhite flex flex-col p-3 gap-1"';
      const cardBlocks = html.split(cardStart).slice(1);
      const liveMatches: any[] = [];

      for (const block of cardBlocks) {
        const infoMatch = block.match(
          /<span class="text-xs text-cbTxtSec dark:text-cbTxtSec w-4\/5[^>]*>([^<]+)<\/span>/
        );
        let info = infoMatch ? infoMatch[1].trim() : "Unknown Match";
        info = decodeHtmlEntities(info);

        const teamRegex =
          /<span class="[^"]*(?:hidden wb:block|block wb:hidden)[^"]*"[^>]*>([^<]+)<\/span>/g;
        const teams: string[] = [];
        let tMatch;
        while ((tMatch = teamRegex.exec(block)) !== null) {
          teams.push(tMatch[1].trim());
        }

        const team1Name = teams[0] || "";
        const team1Short = teams[1] || "";
        const team2Name = teams[2] || "";
        const team2Short = teams[3] || "";

        const team1Display = team1Name
          ? `${team1Name}${team1Short ? ` (${team1Short})` : ""}`
          : "Team 1";
        const team2Display = team2Name
          ? `${team2Name}${team2Short ? ` (${team2Short})` : ""}`
          : "Team 2";

        const scoreRegex = /<span class="font-medium wb:font-semibold[^>]*>([^<]+)<\/span>/g;
        const scores: string[] = [];
        let sMatch;
        while ((sMatch = scoreRegex.exec(block)) !== null) {
          scores.push(sMatch[1].trim());
        }

        const team1Score = decodeHtmlEntities(scores[0] || "Yet to bat");
        const team2Score = decodeHtmlEntities(scores[1] || "Yet to bat");

        const statusMatch =
          block.match(/<span class="text-cbLive[^>]*>([^<]+)<\/span>/) ||
          block.match(
            /<span class="[^"]*(?:text-cbLive|text-cbComplete|dark:text-cbLiveDark)[^"]*"[^>]*>([^<]+)<\/span>/
          );
        let status = statusMatch ? statusMatch[1].trim() : "Scheduled / Preview";
        status = decodeHtmlEntities(status);

        const urlMatch = block.match(/href="(\/live-cricket-scores\/[^"]+)"/);
        const matchUrl = urlMatch ? `https://www.cricbuzz.com${urlMatch[1]}` : undefined;

        // Try to extract matchId from URL
        let matchId: number | undefined;
        if (urlMatch) {
          const idMatch = urlMatch[1].match(/\/live-cricket-scores\/(\d+)\//);
          if (idMatch) matchId = parseInt(idMatch[1]);
        }

        liveMatches.push({
          matchId,
          matchInfo: info,
          team1: team1Display,
          team1Score,
          team2: team2Display,
          team2Score,
          status,
          state: "Live",
          ...(matchUrl ? { url: matchUrl } : {}),
        });
      }

      // 2. Parse Next.js hydration payload for all matches (Complete, Preview, upcoming)
      const cleanedHtml = html.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
      const parsedMatches: any[] = [];
      let pos = 0;
      while (true) {
        const idx = cleanedHtml.indexOf('"matchId":', pos);
        if (idx === -1) break;
        
        let braceCount = 0;
        let endIdx = idx;
        let foundStart = false;
        let startIdx = idx;
        while (startIdx > 0) {
          if (cleanedHtml[startIdx] === '{') {
            break;
          }
          startIdx--;
        }
        
        let i = startIdx;
        for (; i < cleanedHtml.length; i++) {
          if (cleanedHtml[i] === '{') {
            braceCount++;
            foundStart = true;
          } else if (cleanedHtml[i] === '}') {
            braceCount--;
          }
          if (foundStart && braceCount === 0) {
            endIdx = i + 1;
            break;
          }
        }
        
        const objStr = cleanedHtml.slice(startIdx, endIdx);
        try {
          const parsed = JSON.parse(objStr);
          if (parsed.matchId && parsed.team1 && parsed.team2) {
            parsedMatches.push(parsed);
          }
        } catch (e) {}
        
        pos = idx + 10;
      }

      // De-duplicate and filter
      const seenIds = new Set(liveMatches.map(m => m.matchId).filter(Boolean));
      const otherMatches: any[] = [];
      
      for (const pm of parsedMatches) {
        if (seenIds.has(pm.matchId)) continue;
        seenIds.add(pm.matchId);
        
        otherMatches.push({
          matchId: pm.matchId,
          matchInfo: `${pm.matchDesc} • ${pm.seriesName}`,
          team1: `${pm.team1.teamName} (${pm.team1.teamSName})`,
          team2: `${pm.team2.teamName} (${pm.team2.teamSName})`,
          status: pm.status,
          state: pm.state,
          url: `https://www.cricbuzz.com/live-cricket-scores/${pm.matchId}`,
        });
      }

      // Separate into Live, Recent (Complete), and Upcoming (Preview)
      const recent = otherMatches.filter(m => m.state === "Complete").slice(0, 8);
      const upcoming = otherMatches.filter(m => m.state === "Preview").slice(0, 8);
      
      return {
        liveMatches,
        recentMatches: recent,
        upcomingMatches: upcoming
      };
    } catch (err: any) {
      return { error: err.message || "Failed to parse cricket scores" };
    }
  },
});

export const getCricketMatchDetailsTool = tool({
  description: "Get detailed scorecard, player statistics (runs, wickets, overs, economy), and status for a specific cricket match by its match ID.",
  inputSchema: z.object({
    matchId: z.number().describe("The Cricbuzz match ID (e.g., 160640)"),
  }),
  execute: async ({ matchId }) => {
    try {
      const url = `https://www.cricbuzz.com/live-cricket-scorecard/${matchId}/`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        return { error: `Failed to fetch scorecard details: ${res.status} ${res.statusText}` };
      }
      const html = await res.text();
      const cleanedHtml = html.replace(/\\"/g, '"').replace(/\\\\/g, '\\');

      // 1. Get Match Metadata
      const matchMetaKey = `"matchId":${matchId},`;
      const metadataIdx = cleanedHtml.indexOf(matchMetaKey);
      const metadata = metadataIdx !== -1 ? extractParentJsonObjectAt(cleanedHtml, metadataIdx) : null;

      // 2. Get Match Score (overall totals)
      const scoreIdx = cleanedHtml.indexOf('"matchScore":');
      const matchScore = scoreIdx !== -1 ? extractJsonObjectAt(cleanedHtml, scoreIdx) : null;

      // 3. Extract Innings Batsmen Blocks
      const batsmenBlocks: any[] = [];
      let pos = 0;
      while (true) {
        const idx = cleanedHtml.indexOf('"batsmenData":', pos);
        if (idx === -1) break;
        const block = extractParentJsonObjectAt(cleanedHtml, idx);
        if (block) batsmenBlocks.push(block);
        pos = idx + 10;
      }

      // 4. Extract Innings Bowler Blocks
      const bowlersBlocks: any[] = [];
      pos = 0;
      while (true) {
        const idx = cleanedHtml.indexOf('"bowlersData":', pos);
        if (idx === -1) break;
        const block = extractParentJsonObjectAt(cleanedHtml, idx);
        if (block) bowlersBlocks.push(block);
        pos = idx + 10;
      }

      // 5. Build clean, structured, and truncated output
      const inningsList: any[] = [];
      
      const team1Name = metadata?.team1?.name || metadata?.team1?.teamName || "Team 1";
      const team2Name = metadata?.team2?.name || metadata?.team2?.teamName || "Team 2";

      // Match scorecard blocks by innings
      const totalInningsCount = Math.max(batsmenBlocks.length, bowlersBlocks.length);
      for (let i = 0; i < totalInningsCount; i++) {
        const batBlock = batsmenBlocks[i];
        const bowlBlock = bowlersBlocks[i];
        
        const batTeam = batBlock?.batTeamName || (i === 0 ? team1Name : team2Name);
        const bowlTeam = bowlBlock?.bowlTeamName || (i === 0 ? team2Name : team1Name);

        // Fetch score totals from matchScore if available by matching inningsId
        let scoreInfo = "N/A";
        const inningsId = i + 1;
        if (matchScore) {
          outerLoop: for (const teamKey of ["team1Score", "team2Score"]) {
            const teamScore = matchScore[teamKey];
            if (!teamScore) continue;
            for (const inngsKey of ["inngs1", "inngs2"]) {
              const inngs = teamScore[inngsKey];
              if (inngs && inngs.inningsId === inningsId) {
                const runs = inngs.runs;
                const wickets = inngs.wickets ?? 10;
                const overs = inngs.overs;
                const isDeclared = inngs.isDeclared ? " d" : "";
                const isFollowOn = inngs.isFollowOn ? " (f/o)" : "";
                scoreInfo = `${runs}/${wickets} in ${overs} overs${isDeclared}${isFollowOn}`;
                break outerLoop;
              }
            }
          }
        }

        // Format and truncate batsmen (only return players who actually batted / faced balls)
        const batsmen: any[] = [];
        if (batBlock?.batsmenData) {
          for (const key in batBlock.batsmenData) {
            const b = batBlock.batsmenData[key];
            if (b.runs > 0 || b.balls > 0) {
              batsmen.push({
                name: b.batName,
                runs: b.runs,
                balls: b.balls,
                fours: b.fours,
                sixes: b.sixes,
                strikeRate: b.strikeRate,
                status: b.outDesc || "Batting",
              });
            }
          }
        }

        // Format and truncate bowlers (only return bowlers who bowled)
        const bowlers: any[] = [];
        if (bowlBlock?.bowlersData) {
          for (const key in bowlBlock.bowlersData) {
            const b = bowlBlock.bowlersData[key];
            if (b.overs > 0) {
              bowlers.push({
                name: b.bowlName,
                overs: b.overs,
                maidens: b.maidens,
                runs: b.runs,
                wickets: b.wickets,
                economy: b.economy,
              });
            }
          }
        }

        inningsList.push({
          inningsNum: i + 1,
          battingTeam: batTeam,
          bowlingTeam: bowlTeam,
          score: scoreInfo || "N/A",
          batsmen: batsmen.slice(0, 6), // Limit to top 6 batsmen to avoid token bloat
          bowlers: bowlers.slice(0, 5),  // Limit to top 5 bowlers to avoid token bloat
        });
      }

      return {
        matchDetails: {
          matchId,
          seriesName: metadata?.seriesName,
          matchDesc: metadata?.matchDesc,
          status: metadata?.status,
          state: metadata?.state,
          venue: metadata?.venueInfo ? `${metadata.venueInfo.ground}, ${metadata.venueInfo.city}` : undefined,
        },
        innings: inningsList,
      };
    } catch (err: any) {
      return { error: err.message || "Failed to parse match scorecard details" };
    }
  },
});

export const getCricketMatchCommentaryTool = tool({
  description: "Get recent live ball-by-ball cricket commentary, key milestones, and over-by-over summary details for a specific match by its match ID.",
  inputSchema: z.object({
    matchId: z.number().describe("The Cricbuzz match ID (e.g., 160640)"),
    limit: z
      .number()
      .optional()
      .default(10)
      .describe("Maximum number of commentary events to return (default 10, max 20)"),
  }),
  execute: async ({ matchId, limit = 10 }) => {
    try {
      const cap = Math.min(20, Math.max(1, limit));
      const url = `https://www.cricbuzz.com/cricket-commentary/${matchId}/`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        return { error: `Failed to fetch commentary details: ${res.status} ${res.statusText}` };
      }
      const html = await res.text();
      const cleanedHtml = html.replace(/\\"/g, '"').replace(/\\\\/g, '\\');

      const idx = cleanedHtml.indexOf('"matchCommentary":');
      if (idx === -1) {
        return { error: "No commentary data found for this match." };
      }

      const commentaryObj = extractJsonObjectAt(cleanedHtml, idx);
      if (!commentaryObj) {
        return { error: "Failed to parse commentary details." };
      }

      const items = Object.values(commentaryObj).filter(
        (item: any) =>
          typeof item === "object" &&
          item !== null &&
          typeof item.commText === "string" &&
          item.commText.trim() !== "" &&
          !/^\$[0-9a-f]+$/i.test(item.commText)
      ) as any[];
      // Sort descending by timestamp (newest first)
      items.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

      const commentaryList: any[] = [];
      const slicedItems = items.slice(0, cap);

      for (const item of slicedItems) {
        const cleanText = (item.commText || "")
          .replace(/<\/?b>/g, "**")
          .replace(/&nbsp;/g, " ");

        const formattedItem: any = {
          ballMetric: item.ballMetric === "$undefined" ? undefined : item.ballMetric,
          teamName: item.teamName === "$undefined" ? undefined : item.teamName,
          text: cleanText,
        };

        if (item.overSeparator) {
          const sep = item.overSeparator;
          formattedItem.overSummary = {
            overNumber: sep.overNumber,
            runsInOver: sep.overRuns,
            summary: sep.overSummary,
            currentScore: sep.batTeamObj ? `${sep.batTeamObj.teamScore} (${sep.batTeamObj.teamName})` : undefined,
            bowler: sep.bowlerObj ? `${sep.bowlerObj.playerName} (${sep.bowlerObj.playerScore})` : undefined,
            striker: sep.batStrikerObj ? `${sep.batStrikerObj.playerName} (${sep.batStrikerObj.playerScore})` : undefined,
            nonStriker: sep.batNonStrikerObj ? `${sep.batNonStrikerObj.playerName} (${sep.batNonStrikerObj.playerScore})` : undefined,
          };
        }

        commentaryList.push(formattedItem);
      }

      return {
        matchId,
        commentary: commentaryList,
      };
    } catch (err: any) {
      return { error: err.message || "Failed to parse match commentary details" };
    }
  },
});