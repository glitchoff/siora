import { tool } from "ai";
import { z } from "zod";

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

export const cryptoMarketDataTool = tool({
  description:
    "Get global cryptocurrency market data: total market cap, 24h volume, BTC dominance, ETH dominance, market cap change, and number of cryptocurrencies.",
  inputSchema: z.object({}),
  execute: async () => {
    try {
      const url = `${COINGECKO_BASE}/global`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        const text = await res.text();
        return { error: `CoinGecko API error (${res.status}): ${text}` };
      }
      const data: any = await res.json();
      const d = data.data;

      return {
        total_market_cap: d.total_market_cap,
        total_volume: d.total_volume,
        market_cap_percentage: d.market_cap_percentage,
        market_cap_change_percentage_24h_usd:
          d.market_cap_change_percentage_24h_usd,
        btc_dominance: d.market_cap_percentage?.btc,
        eth_dominance: d.market_cap_percentage?.eth,
        active_cryptocurrencies: d.active_cryptocurrencies,
        total_cryptocurrencies:
          (d.active_cryptocurrencies ?? 0) + (d.upcoming_icos ?? 0),
        markets: d.markets,
        updated_at: d.updated_at,
      };
    } catch (err) {
      return {
        error: `Failed to fetch global market data: ${(err as Error).message}`,
      };
    }
  },
});