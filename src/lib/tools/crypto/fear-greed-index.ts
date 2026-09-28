import { tool } from "ai";
import { z } from "zod";

const ALTERNATIVE_BASE = "https://api.alternative.me/fng";

const HEADERS = {
  accept: "application/json",
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
};

export interface FearGreedDataPoint {
  value: string;
  value_classification: string;
  timestamp: string;
  date: string;
}

export const fearGreedIndexTool = tool({
  description:
    "Get the Crypto Fear & Greed Index from alternative.me (free, no API key needed). Shows current sentiment (0-100: 0=Extreme Fear, 100=Extreme Greed) and optional historical data for charting. Use this for market sentiment analysis and predictions.",
  inputSchema: z.object({
    days: z
      .number()
      .optional()
      .default(1)
      .describe(
        "Number of days of historical data. 1 = today only, 7 = week, 30 = month, 90 = quarter, 365 = year. Max 365.",
      ),
  }),
  execute: async ({ days }) => {
    try {
      const limit = Math.min(Math.max(1, days), 365);
      const url = `${ALTERNATIVE_BASE}?limit=${limit}&format=json&date_format=us`;
      const res = await fetch(url, { headers: HEADERS });
      if (!res.ok) {
        const text = await res.text();
        return { error: `Fear & Greed API error (${res.status}): ${text}` };
      }
      const data: any = await res.json();
      const results: FearGreedDataPoint[] = (data.data ?? []).map(
        (d: any) => ({
          value: d.value,
          value_classification: d.value_classification,
          timestamp: d.timestamp,
          date: d.timestamp
            ? new Date(parseInt(d.timestamp) * 1000).toISOString()
            : "",
        }),
      );

      const current = results[0] ?? null;

      return {
        current,
        results,
        limit,
      };
    } catch (err) {
      return {
        error: `Failed to fetch Fear & Greed Index: ${(err as Error).message}`,
      };
    }
  },
});