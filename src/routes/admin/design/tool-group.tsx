import { createFileRoute } from "@tanstack/react-router";

import {
  TOOL_TIMELINE_VARIANTS,
  ToolTimelineVariant,
  type ToolTimelineVariantName,
} from "#/components/ai-elements/tool-timeline-variants";

/**
 * /admin/design/tool-group — admin-only design gallery for the tool-part
 * timeline variants. Lives under `/admin` so it's gated by AdminGate + the
 * admin layout (not publicly reachable). See the sidebar entry + the
 * design-tools shell in `admin/-_components.tsx`.
 */
export const Route = createFileRoute("/admin/design/tool-group")({
  component: ToolGroupDesign,
});

const DONE = "output-available";

const FINISHED = [
  {
    type: "reasoning",
    text: "The user wants the BTC price for the last 7 days. I should pull live market data rather than guess, then compare against the fear & greed index for context.",
  },
  {
    type: "tool-web_search",
    state: DONE,
    input: { queries: ["bitcoin price last 7 days", "btc fear and greed index"] },
    output: {
      results: [
        { title: "Bitcoin price chart", url: "https://coindesk.com/btc", snippet: "BTC traded between 61.2k and 64.8k over the past week." },
        { title: "Crypto fear & greed", url: "https://alternative.me/crypto", snippet: "Index currently sits at 74 — greed." },
      ],
    },
  },
  {
    type: "tool-crypto_price",
    state: DONE,
    input: { symbol: "BTC", days: 7 },
    output: { rows: [{ label: "7d change", value: "+3.4%" }, { label: "7d high", value: "$64,820" }, { label: "7d low", value: "$61,205" }] },
  },
  {
    type: "tool-fear_greed_index",
    state: DONE,
    input: {},
    output: { value: 74 },
  },
  {
    type: "tool-retrieve",
    state: DONE,
    input: { url: "https://coindesk.com/btc" },
    output: { title: "Bitcoin price chart", content: "BTC consolidated above $62k through the week." },
  },
];

const IN_FLIGHT = [
  {
    type: "tool-academic_search",
    state: "input-available",
    input: { query: "transformer attention sparsity 2026" },
    output: undefined,
  },
  {
    type: "tool-sandbox_bash",
    state: "input-available",
    input: { command: "python plot.py --out /tmp/btc.png" },
    output: undefined,
  },
];

const SCENARIOS: { label: string; parts: any[]; isStreaming: boolean }[] = [
  { label: "Finished", parts: FINISHED, isStreaming: false },
  { label: "Working", parts: [...FINISHED.slice(0, 2), ...IN_FLIGHT], isStreaming: true },
];

function ToolGroupDesign() {
  return (
    <div className="mx-auto w-full max-w-3xl px-6 py-10">
      <h1 className="mb-1 font-semibold text-xl">Tool group — design variants</h1>
      <p className="mb-8 text-muted-foreground text-sm">
        Four complete shells over the same step list. Exploratory; admin-only.
      </p>

      {SCENARIOS.map((scenario) => (
        <section className="mb-12" key={scenario.label}>
          <h2 className="mb-4 font-medium text-muted-foreground text-xs tracking-wider uppercase">
            {scenario.label}
          </h2>
          {TOOL_TIMELINE_VARIANTS.map((variant: ToolTimelineVariantName) => (
            <div className="mb-8" key={variant}>
              <p className="mb-1.5 font-mono text-muted-foreground text-xs">
                {variant}
              </p>
              <ToolTimelineVariant
                variant={variant}
                parts={scenario.parts}
                isStreaming={scenario.isStreaming}
              />
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}