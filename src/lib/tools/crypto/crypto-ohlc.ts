import { tool } from "ai";
import { z } from "zod";

const COINGECKO_BASE = "https://api.coingecko.com/api/v3";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

export interface OHLCDataPoint {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  date: string;
}

export const cryptoOHLCTool = tool({
  description:
    "Get OHLC (Open-High-Low-Close) price history for a cryptocurrency. Ideal for generating price charts and technical analysis. Uses CoinGecko free API (no key needed).",
  inputSchema: z.object({
    id: z
      .string()
      .describe(
        "CoinGecko coin ID (e.g. 'bitcoin', 'ethereum', 'solana', 'cardano', 'ripple')",
      ),
    vsCurrency: z
      .string()
      .optional()
      .default("usd")
      .describe("Target currency"),
    days: z
      .number()
      .optional()
      .default(7)
      .describe(
        "Number of days of data. 1 = hourly data, 7/14/30 = daily data, 90+ = weekly data. Max 365.",
      ),
  }),
  execute: async ({ id, vsCurrency, days }) => {
    try {
      const d = Math.min(Math.max(1, days), 365);
      const url = `${COINGECKO_BASE}/coins/${encodeURIComponent(id)}/ohlc?vs_currency=${vsCurrency}&days=${d}`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        const text = await res.text();
        return { error: `CoinGecko API error (${res.status}): ${text}` };
      }
      const data: number[][] = await res.json();

      const results: OHLCDataPoint[] = (data ?? []).map(
        ([timestamp, open, high, low, close]: number[]) => ({
          timestamp,
          open,
          high,
          low,
          close,
          date: new Date(timestamp).toISOString(),
        }),
      );

      return {
        coin_id: id,
        vs_currency: vsCurrency,
        days: d,
        results,
        latest: results.length > 0 ? results[results.length - 1] : null,
      };
    } catch (err) {
      return {
        error: `Failed to fetch OHLC data: ${(err as Error).message}`,
      };
    }
  },
});