/**
 * Turning raw tool output into a flat, displayable result list.
 *
 * The timeline doesn't care which tool produced a step — it only needs rows of
 * { title, url, meta, sub }. Anything unrecognised falls through to a compact
 * JSON preview so an unexpected tool still shows *something* useful.
 */

export interface UnifiedResult {
  /** Display title */
  title: string;
  /** URL to link to (may be a constructed URL for code results) */
  url: string;
  /** Right-hand meta label: domain, repo, source name, etc. */
  meta?: string;
  /** Secondary line below title */
  sub?: string;
  /** Monospace styling for meta/sub (code results) */
  mono?: boolean;
}

export function out(part: { output: unknown }): Record<string, unknown> | null {
  return isRecord(part.output) ? part.output : null;
}

export function arr<T>(val: unknown): T[] {
  return Array.isArray(val) ? (val as T[]) : [];
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null;
}

type Part = {
  toolName: string;
  input: Record<string, unknown>;
  output: unknown;
};

/** The user-facing query for a step, if it has a real one. */
export function getQueryPills(part: Part): string[] {
  const input = part.input;

  if (part.toolName === "crypto_price") {
    const ids = input.ids;
    if (Array.isArray(ids)) return ids.map(String);
    if (typeof ids === "string") return [ids];
    return [];
  }
  if (part.toolName === "fear_greed_index") {
    return input.days ? [`Fear & Greed (${input.days}d)`] : [];
  }
  if (part.toolName === "crypto_ohlc") {
    return input.id ? [`${input.id} Chart`] : [];
  }

  if (!input) return [];
  const query =
    input.queries ??
    input.query ??
    input.q ??
    input.keyword ??
    input.url ??
    input.urls ??
    (input.args as Record<string, unknown> | undefined)?.query ??
    (input.args as Record<string, unknown> | undefined)?.q;
  if (Array.isArray(query)) return query.filter(Boolean).map(String);
  if (typeof query === "string" && query.trim()) return [query.trim()];

  // Provider-native web search tools may carry the query in the output.
  if (part.toolName === "web_search" || part.toolName === "duckduckgo_search") {
    const output = part.output;
    if (isRecord(output)) {
      const action = output.action;
      if (isRecord(action) && typeof action.query === "string" && action.query.trim())
        return [action.query.trim()];
      const first = arr<Record<string, unknown>>(output.results)[0];
      if (first && typeof first.title === "string") return [first.title];
    }
  }

  return [];
}

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Flatten a tool's output into displayable rows. */
export function extractUnifiedResults(part: Part): UnifiedResult[] {
  const o = out(part);
  if (!o) return [];
  const toolName = part.toolName;

  if (toolName === "web_search" || toolName === "duckduckgo_search") {
    return arr<Record<string, unknown>>(o.results).map((r) => ({
      title: (r.title as string) || "Web Search Result",
      url: (r.url as string) || "#",
      sub: (r.snippet as string) || (r.content as string)?.substring(0, 100),
    }));
  }

  if (toolName === "retrieve" || toolName === "basic_retrieve") {
    return arr<Record<string, unknown>>(o.results)
      .filter((r) => r.content || r.url)
      .map((r) => ({
        title: (r.url as string) ? hostname(r.url as string) : "Retrieved Page",
        url: (r.url as string) || "#",
        sub:
          (r.content as string)?.substring(0, 120) ||
          (r.error as string) ||
          "Retrieved content",
      }));
  }

  if (toolName === "academic_search") {
    return arr<Record<string, unknown>>(o.results).map((r) => {
      const authors = arr<unknown>(r.authors);
      const authorLine =
        authors.length > 0
          ? authors.slice(0, 3).join(", ") + (authors.length > 3 ? " et al." : "")
          : "";
      return {
        title: (r.title as string) || "Academic Paper",
        url: (r.url as string) || "#",
        meta: [r.source, r.year].filter(Boolean).join(" · "),
        sub: authorLine || (r.abstract as string)?.substring(0, 100),
      };
    });
  }

  if (toolName === "read_paper_abstract") {
    return arr<Record<string, unknown>>(o.results)
      .filter((r) => r.found)
      .map((r) => ({
        title: (r.title as string) || (r.paperId as string) || "Paper",
        url: (r.url as string) || "#",
        meta: [r.source, r.year].filter(Boolean).join(" · ") || undefined,
        sub: (r.abstract as string)?.substring(0, 120),
      }));
  }

  if (toolName === "read_arxiv_paper") {
    const arxivId = (part.input as { arxivId?: string }).arxivId;
    const section = (part.input as { section?: string }).section;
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
    return arr<Record<string, unknown>>(o.results).map((r) => ({
      title: (r.path as string) || "File",
      url: `https://github.com/${r.repo}/blob/${r.branch || "main"}/${r.path}`,
      meta: r.repo as string,
      sub: r.snippet as string,
      mono: true,
    }));
  }

  // ── Sandbox ────────────────────────────────────────────────────────────────
  if (toolName === "sandbox_bash") {
    const output = (o.output as string | undefined) ?? "";
    const error = (o.error as string | undefined) ?? "";
    const exitCode = o.exitCode as number | undefined;
    const cmd = (part.input as { command?: string }).command;
    const failed = exitCode !== undefined && exitCode !== 0;
    const preview = (output || error)
      .split("\n")
      .slice(0, 3)
      .join(" ↵ ")
      .substring(0, 120);
    return [
      {
        title: cmd ? (cmd.length > 60 ? `${cmd.slice(0, 57)}…` : cmd) : "bash",
        url: "#",
        meta: exitCode !== undefined ? (failed ? `exit ${exitCode}` : "✓ ok") : undefined,
        sub: preview || undefined,
        mono: true,
      },
    ];
  }
  if (toolName === "sandbox_create_file") {
    return [
      {
        title: (part.input as { path?: string }).path ?? "file",
        url: "#",
        meta: "created",
        mono: true,
      },
    ];
  }
  if (toolName === "sandbox_str_replace") {
    return [
      {
        title: (part.input as { path?: string }).path ?? "file",
        url: "#",
        meta: "edited",
        mono: true,
      },
    ];
  }
  if (toolName === "sandbox_view") {
    const content = (o.content as string | undefined) ?? "";
    return [
      {
        title: (part.input as { path?: string }).path ?? "view",
        url: "#",
        meta: content ? `${content.split("\n").length} lines` : undefined,
        mono: true,
      },
    ];
  }

  // ── Crypto ─────────────────────────────────────────────────────────────────
  if (toolName === "crypto_price") {
    return arr<Record<string, unknown>>(o.results).map((coin) => {
      const change = coin.price_change_percentage_24h as number | null;
      return {
        title: `${coin.name} (${coin.symbol})`,
        url: "#",
        meta:
          change != null
            ? `${change >= 0 ? "↑" : "↓"} ${Math.abs(change).toFixed(2)}%`
            : undefined,
        sub:
          coin.current_price != null
            ? `$${Number(coin.current_price).toLocaleString(undefined, {
                minimumFractionDigits: 2,
              })}`
            : undefined,
      };
    });
  }

  if (toolName === "crypto_trending") {
    return arr<Record<string, unknown>>(o.results).map((c, i) => ({
      title: `#${i + 1} ${c.name} (${c.symbol})`,
      url: "#",
      meta: c.market_cap_rank ? `Rank #${c.market_cap_rank}` : undefined,
      sub: c.price
        ? `$${Number(c.price).toLocaleString(undefined, { minimumFractionDigits: 2 })}`
        : undefined,
    }));
  }

  if (toolName === "crypto_market_data") {
    const totalMcap = o.total_market_cap as Record<string, number> | undefined;
    const pct = o.market_cap_percentage as
      | Record<string, number>
      | undefined;
    return [
      {
        title: "Global Crypto Market",
        url: "#",
        meta: totalMcap?.usd ? `$${(totalMcap.usd / 1e12).toFixed(2)}T` : undefined,
        sub:
          pct?.btc != null && pct?.eth != null
            ? `BTC: ${pct.btc.toFixed(1)}% · ETH: ${pct.eth.toFixed(1)}%`
            : undefined,
      },
    ];
  }

  if (toolName === "crypto_ohlc") {
    const latest = isRecord(o.latest) ? o.latest : null;
    return [
      {
        title: `${o.coin_id} Price History`,
        url: "#",
        meta:
          latest?.close != null
            ? `$${Number(latest.close).toLocaleString(undefined, {
                minimumFractionDigits: 2,
              })}`
            : undefined,
        sub: `${arr<unknown>(o.results).length} data points`,
      },
    ];
  }

  // ── Date & time ────────────────────────────────────────────────────────────
  if (toolName === "datetime") {
    const raw =
      (o.datetime as string) || (o.date as string) || (o.time as string) || "";
    const timezone = (o.timezone as string) || undefined;
    let display = raw;
    if (raw) {
      try {
        const d = new Date(raw);
        if (!Number.isNaN(d.getTime())) {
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

  return [
    {
      title: `Result from ${toolName}`,
      url: "#",
      sub: JSON.stringify(o).substring(0, 100),
    },
  ];
}
