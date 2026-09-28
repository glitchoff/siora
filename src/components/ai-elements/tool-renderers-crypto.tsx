"use client";

import { TrendingUp, BarChart3, Brain } from "lucide-react";
import { registerToolRenderer } from "#/lib/ai/tool-registry";
import {
  SearchPanel,
  SearchPanelSkeleton,
  type UnifiedResult,
} from "./search-results";
import { Tool, ToolHeader, ToolContent, ToolOutput } from "./tool";
import { ACCENTS } from "./tool-part-themes";
import { out, arr, isLoading } from "./tool-part-utils";
import {
  ChangeBadge,
  PriceHistoryChart,
  FearGreedChart,
} from "./crypto-chart";

const TRENDING_UP = <TrendingUp className="h-3.5 w-3.5" />;
const BAR_CHART = <BarChart3 className="h-3.5 w-3.5" />;
const BRAIN = <Brain className="h-3.5 w-3.5" />;

// ── Price tool ────────────────────────────────────────────────────

registerToolRenderer("crypto_price", ({ part }) => {
  const o = out(part);
  const results = arr<any>(o?.results);
  if (isLoading(part) && !results.length)
    return <SearchPanelSkeleton label="Crypto Price" icon={BAR_CHART} />;
  if (o?.error) {
    return (
      <Tool>
        <ToolHeader type="tool-output" state="output-error" title="Crypto Price" />
        <ToolContent>
          <ToolOutput output={o} errorText={o.error as string} />
        </ToolContent>
      </Tool>
    );
  }
  if (!results.length) return null;

  return (
    <div className="not-prose my-3 w-full rounded-xl border border-lagoon/20 overflow-hidden bg-card/20">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border/20">
        <span className="text-lagoon">{BAR_CHART}</span>
        <span className="text-sm font-medium text-foreground/80">Crypto Price</span>
      </div>
      <div className="divide-y divide-border/10">
        {results.map((coin: any, i: number) => (
          <div key={coin.id ?? i} className="px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {coin.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={coin.image} alt={coin.name} className="size-5 rounded-full" />
                )}
                <div>
                  <span className="text-sm font-semibold text-foreground/90">{coin.name}</span>
                  <span className="text-[10px] text-muted-foreground/50 ml-1.5 font-mono uppercase">
                    {coin.symbol}
                  </span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-foreground/90">
                  $
                  {coin.current_price?.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 6,
                  })}
                </div>
                {coin.price_change_percentage_24h != null && (
                  <ChangeBadge value={coin.price_change_percentage_24h} />
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-[10px] text-muted-foreground/50">
              {coin.market_cap != null && <span>MCap: ${(coin.market_cap / 1e9).toFixed(2)}B</span>}
              {coin.total_volume != null && (
                <span>Vol: ${(coin.total_volume / 1e9).toFixed(2)}B</span>
              )}
              {coin.high_24h != null && <span>H: ${coin.high_24h.toLocaleString()}</span>}
              {coin.low_24h != null && <span>L: ${coin.low_24h.toLocaleString()}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});

// ── Trending tool ─────────────────────────────────────────────────

registerToolRenderer("crypto_trending", ({ part }) => {
  const o = out(part);
  const results = arr<any>(o?.results);
  if (isLoading(part) && !results.length)
    return <SearchPanelSkeleton label="Trending Coins" icon={TRENDING_UP} />;
  if (o?.error) {
    return (
      <Tool>
        <ToolHeader type="tool-output" state="output-error" title="Trending Coins" />
        <ToolContent>
          <ToolOutput output={o} errorText={o.error as string} />
        </ToolContent>
      </Tool>
    );
  }
  if (!results.length) return null;

  const unified: UnifiedResult[] = results.map((c: any, i: number) => ({
    title: `#${i + 1} ${c.name} (${c.symbol})`,
    url: "#",
    meta: c.market_cap_rank ? `Rank #${c.market_cap_rank}` : undefined,
    sub: c.price
      ? `$${c.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`
      : undefined,
  }));

  return (
    <SearchPanel label="Trending Coins" icon={TRENDING_UP} results={unified} {...ACCENTS.lagoon} />
  );
});

// ── Market Data tool ──────────────────────────────────────────────

registerToolRenderer("crypto_market_data", ({ part }) => {
  const o = out(part);
  if (isLoading(part)) return <SearchPanelSkeleton label="Market Data" icon={BAR_CHART} />;
  if (o?.error) {
    return (
      <Tool>
        <ToolHeader type="tool-output" state="output-error" title="Market Data" />
        <ToolContent>
          <ToolOutput output={o} errorText={o.error as string} />
        </ToolContent>
      </Tool>
    );
  }
  if (!o) return null;

  const totalMcap = o.total_market_cap as Record<string, number> | undefined;
  const totalVol = o.total_volume as Record<string, number> | undefined;
  const mcapPct = o.market_cap_percentage as Record<string, number> | undefined;
  const mcapChange = o.market_cap_change_percentage_24h_usd as number | undefined;

  return (
    <div className="not-prose my-3 w-full rounded-xl border border-lagoon/20 overflow-hidden bg-card/20">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border/20">
        <span className="text-lagoon">{BAR_CHART}</span>
        <span className="text-sm font-medium text-foreground/80">Global Market Data</span>
      </div>
      <div className="grid grid-cols-2 gap-px bg-border/10">
        {[
          {
            label: "Total Market Cap",
            value: totalMcap?.usd ? `$${(totalMcap.usd / 1e12).toFixed(2)}T` : "—",
            change: mcapChange,
          },
          {
            label: "24h Volume",
            value: totalVol?.usd ? `$${(totalVol.usd / 1e9).toFixed(2)}B` : "—",
          },
          {
            label: "BTC Dominance",
            value: mcapPct?.btc ? `${mcapPct.btc.toFixed(1)}%` : "—",
          },
          {
            label: "ETH Dominance",
            value: mcapPct?.eth ? `${mcapPct.eth.toFixed(1)}%` : "—",
          },
          {
            label: "Active Cryptos",
            value: o.active_cryptocurrencies?.toLocaleString() ?? "—",
          },
          {
            label: "Markets",
            value: o.markets?.toLocaleString() ?? "—",
          },
        ].map(item => (
          <div key={item.label} className="px-4 py-2.5 bg-card/10">
            <span className="text-[10px] text-muted-foreground/50 uppercase tracking-wider">
              {item.label}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-bold text-foreground/90">{item.value}</span>
              {"change" in item && item.change != null && <ChangeBadge value={item.change!} />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
});

// ── Fear & Greed Index tool ───────────────────────────────────────

registerToolRenderer("fear_greed_index", ({ part }) => {
  const o = out(part);
  if (isLoading(part)) return <SearchPanelSkeleton label="Fear & Greed" icon={BRAIN} />;
  if (o?.error) {
    return (
      <Tool>
        <ToolHeader type="tool-output" state="output-error" title="Fear & Greed" />
        <ToolContent>
          <ToolOutput output={o} errorText={o.error as string} />
        </ToolContent>
      </Tool>
    );
  }
  if (!o) return null;

  const current = o.current as Record<string, any> | null;
  const results = arr<any>(o?.results);

  // Get label class
  const getLabelClass = (classification?: string) => {
    switch (classification?.toLowerCase()) {
      case "extreme fear":
        return "text-destructive";
      case "fear":
        return "text-warning";
      case "neutral":
        return "text-warning";
      case "greed":
        return "text-success";
      case "extreme greed":
        return "text-success";
      default:
        return "text-muted-foreground";
    }
  };

  return (
    <div className="not-prose my-3 w-full rounded-xl border border-lagoon/20 overflow-hidden bg-card/20">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-border/20">
        <span className="text-lagoon">{BRAIN}</span>
        <span className="text-sm font-medium text-foreground/80">Fear & Greed Index</span>
      </div>
      {current && (
        <div className="px-4 py-3 flex items-center gap-3 border-b border-border/10">
          <div className="flex items-center justify-center size-12 rounded-full bg-lagoon/10 border border-lagoon/20">
            <span className="text-lg font-black text-foreground/90">{current.value}</span>
          </div>
          <div>
            <span
              className={`text-sm font-bold ${getLabelClass(current.value_classification as string)}`}
            >
              {current.value_classification as string}
            </span>
            <span className="text-[10px] text-muted-foreground/50 block">Current sentiment</span>
          </div>
        </div>
      )}
      {results.length > 1 && (
        <div className="px-4 py-3">
          <span className="text-[10px] text-muted-foreground/50 uppercase tracking-wider block mb-2">
            History ({results.length} days)
          </span>
          <FearGreedChart
            data={results.map((r: any) => ({
              date: r.date,
              value: parseInt(r.value),
            }))}
          />
        </div>
      )}
    </div>
  );
});

// ── OHLC tool ─────────────────────────────────────────────────────

registerToolRenderer("crypto_ohlc", ({ part }) => {
  const o = out(part);
  const results = arr<any>(o?.results);
  if (isLoading(part) && !results.length)
    return <SearchPanelSkeleton label="Price Chart" icon={BAR_CHART} />;
  if (o?.error) {
    return (
      <Tool>
        <ToolHeader type="tool-output" state="output-error" title="Price Chart" />
        <ToolContent>
          <ToolOutput output={o} errorText={o.error as string} />
        </ToolContent>
      </Tool>
    );
  }
  if (!results.length) return null;
  if (!o) return null;

  const coinName = (o.coin_id as string) ?? "Coin";
  const latest = o.latest as Record<string, any> | null;

  const chartData = results.map((r: any) => ({
    date: r.date,
    close: r.close,
  }));

  return (
    <div className="not-prose my-3 w-full rounded-xl border border-lagoon/20 overflow-hidden bg-card/20">
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border/20 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-lagoon shrink-0">{BAR_CHART}</span>
          <span className="text-sm font-medium text-foreground/80 truncate">
            {coinName.charAt(0).toUpperCase() + coinName.slice(1)} Price Chart
          </span>
        </div>
        {latest && (
          <span className="text-xs font-semibold text-foreground/70 shrink-0">
            ${latest.close?.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </span>
        )}
      </div>
      <div className="px-4 py-3">
        <PriceHistoryChart data={chartData} coinName={coinName} />
      </div>
    </div>
  );
});
