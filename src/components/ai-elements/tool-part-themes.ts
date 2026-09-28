/**
 * Global accent theme map for the chat tool layer.
 *
 * One entry per Ink colour token, each expanding to the trio SearchPanel
 * needs: `accent` (icon + heading text), `borderAccent` (card edge) and
 * `pillAccent` (query pills).
 *
 * This is the single source of truth. The port from siora-chat inlined the
 * same literal triple in roughly a dozen places, under names (`INDIGO_THEME`,
 * `FUCHSIA_THEME`, `VIOLET_THEME`, `AMBER_THEME`, `EMERALD_THEME`) that no
 * longer describe anything: Ink is an indigo/slate palette, so brand collapsed
 * onto `--lagoon`, and `--info` / `--success` / `--warning` are now real
 * tokens in styles.css. Change a colour here and every panel follows.
 *
 * Classes are written out as literals on purpose — Tailwind scans source text,
 * so a `text-${token}` template literal would compile and then render nothing.
 */

export type AccentTheme = {
  /** Icon and heading text. */
  accent: string;
  /** Card / panel border. */
  borderAccent: string;
  /** Query pill background and border. */
  pillAccent: string;
};

export const ACCENTS: Record<string, AccentTheme> = {
  /** The brand hue. Also the default for anything unclassified. */
  lagoon: {
    accent: "text-lagoon",
    borderAccent: "border-lagoon/20",
    pillAccent: "bg-lagoon/10 border-lagoon/20 text-lagoon/80",
  },
  /** Retrieval and search results. */
  info: {
    accent: "text-info",
    borderAccent: "border-info/20",
    pillAccent: "bg-info/10 border-info/20 text-info/80",
  },
  /** Completed work, positive deltas, sports. */
  success: {
    accent: "text-success",
    borderAccent: "border-success/20",
    pillAccent: "bg-success/10 border-success/20 text-success/80",
  },
  /** Needs attention: approvals, denials, low scores, code search. */
  warning: {
    accent: "text-warning",
    borderAccent: "border-warning/20",
    pillAccent: "bg-warning/10 border-warning/20 text-warning/80",
  },
  /** Failures. Paired with the shadcn `destructive` token. */
  destructive: {
    accent: "text-destructive",
    borderAccent: "border-destructive/20",
    pillAccent: "bg-destructive/10 border-destructive/20 text-destructive/80",
  },
  /** Deliberately unhighlighted: date/time and other chrome. */
  muted: {
    accent: "text-muted-foreground",
    borderAccent: "border-border/20",
    pillAccent: "bg-muted/10 border-border/20 text-muted-foreground/60",
  },
};
