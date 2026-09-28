import { tool } from "ai";
import { z } from "zod";

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

export interface TrendingCoin {
  id: string;
  name: string;
  symbol: string;
  market_cap_rank: number;
  price_btc: number;
  score: number;
  image?: string;
  price?: number;
  price_change_percentage_24h?: number;
}

export const cryptoTrendingTool = tool({
  description:
    "Get the top 7 trending cryptocurrencies on CoinGecko (updated every ~30 minutes). Returns coins with name, symbol, market cap rank, and price data.",
  inputSchema: z.object({
    vsCurrency: z
      .string()
      .optional()
      .default("usd")
      .describe("Target currency for price data"),
  }),
  execute: async ({ vsCurrency }) => {
    try {
      const url = `${COINGECKO_BASE}/search/trending`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        const text = await res.text();
        return { error: `CoinGecko API error (${res.status}): ${text}` };
      }
      const data: any = await res.json();
      const coins: any[] = data.coins ?? [];

      const results: TrendingCoin[] = coins.slice(0, 7).map((c: any) => ({
        id: c.item.id,
        name: c.item.name,
        symbol: c.item.symbol,
        market_cap_rank: c.item.market_cap_rank ?? 999,
        price_btc: c.item.price_btc ?? 0,
        score: c.item.score ?? 0,
        image: c.item.large ?? c.item.thumb,
      }));

      // Fetch current prices for trending coins
      if (results.length > 0) {
        const ids = results.map((r) => r.id).join(",");
        try {
          const priceUrl = `${COINGECKO_BASE}/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=${vsCurrency}&include_24hr_change=true`;
          const priceRes = await fetch(priceUrl, { headers: HEADERS });
          if (priceRes.ok) {
            const priceData: Record<string, any> = await priceRes.json();
            for (const r of results) {
              const p = priceData[r.id];
              if (p) {
                r.price = p[vsCurrency] ?? undefined;
                r.price_change_percentage_24h =
                  p[`${vsCurrency}_24h_change`] ?? undefined;
              }
            }
          }
        } catch {
          // Price enrichment is optional
        }
      }

      return { results, vsCurrency };
    } catch (err) {
      return { error: `Failed to fetch trending: ${(err as Error).message}` };
    }
  },
});