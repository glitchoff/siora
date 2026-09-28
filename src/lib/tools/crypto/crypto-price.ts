import { tool } from "ai";
import { z } from "zod";

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

export interface CoinPriceData {
  id: string;
  symbol: string;
  name: string;
  current_price: number;
  price_change_percentage_24h: number;
  market_cap: number;
  total_volume: number;
  high_24h: number;
  low_24h: number;
  image?: string;
}

export const cryptoPriceTool = tool({
  description:
    "Get current prices, 24h changes, market cap, volume, and 24h high/low for one or more coins. Accepts multiple coin IDs in a single call. Always show the 24h change with direction and format large numbers (B/M/K) in answers.",
  inputSchema: z.object({
    ids: z
      .union([z.string(), z.array(z.string())])
      .describe(
        "CoinGecko coin ID(s). Options: 'bitcoin', 'ethereum', 'solana', 'cardano', 'ripple', 'polkadot', 'dogecoin', 'avalanche-2', 'polygon-pos', 'chainlink', 'litecoin', 'uniswap', 'stellar', 'monero', 'tron', 'near', 'aptos', 'sui', 'arbitrum', 'optimism', 'injective-protocol', 'render-token', 'the-graph', 'aave', 'maker', 'compound-governance-token' etc. Use comma-separated string or array for multiple coins.",
      ),
    vsCurrency: z
      .string()
      .optional()
      .default("usd")
      .describe("Target currency (usd, eur, gbp, jpy, inr, etc.)"),
  }),
  execute: async ({ ids, vsCurrency }) => {
    const idList = Array.isArray(ids) ? ids.join(",") : ids;
    try {
      const url = `${COINGECKO_BASE}/simple/price?ids=${encodeURIComponent(idList)}&vs_currencies=${vsCurrency}&include_24hr_change=true&include_market_cap=true&include_24hr_vol=true&include_24hr_high_low=true`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        const text = await res.text();
        return { error: `CoinGecko API error (${res.status}): ${text}` };
      }
      const data: Record<string, any> = await res.json();

      // Fetch metadata (name, symbol, image) for each coin
      const metaUrl = `${COINGECKO_BASE}/coins/markets?ids=${encodeURIComponent(idList)}&vs_currency=${vsCurrency}&order=market_cap_desc&per_page=250&page=1&sparkline=false`;
      const metaRes = await fetch(metaUrl, { headers: HEADERS });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const metaMap: Record<string, any> = {};
      if (metaRes.ok) {
        const metaData: any[] = await metaRes.json();
        for (const m of metaData) {
          metaMap[m.id] = m;
        }
      }

      const results: CoinPriceData[] = Object.entries(data).map(([id, prices]: [string, any]) => {
        const meta = metaMap[id] || {};
        return {
          id,
          symbol: (meta.symbol || id).toUpperCase(),
          name: meta.name || id,
          current_price: prices[vsCurrency] ?? 0,
          price_change_percentage_24h: prices[`${vsCurrency}_24h_change`] ?? 0,
          market_cap: prices[`${vsCurrency}_market_cap`] ?? 0,
          total_volume: prices[`${vsCurrency}_24h_vol`] ?? 0,
          high_24h: prices[`${vsCurrency}_24h_high`] ?? 0,
          low_24h: prices[`${vsCurrency}_24h_low`] ?? 0,
          image: meta.image,
        };
      });

      return { results, vsCurrency };
    } catch (err) {
      return { error: `Failed to fetch prices: ${(err as Error).message}` };
    }
  },
});