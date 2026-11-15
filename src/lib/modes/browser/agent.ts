import { Globe } from 'lucide-react'
import type { ModeConfig } from '../types'

/**
 * Browser — the agent that actually goes to the page.
 *
 * Why this agent exists: `web_search` returns snippets, and a snippet is not a
 * page. Everything downstream of a snippet is inference — "the pricing page
 * probably says X", "the docs likely cover Y". This agent replaces the guess
 * with a real navigation: Obscura (a Rust headless browser, baked into the
 * sandbox image) renders the page, runs its JavaScript, and hands back the DOM
 * text or a screenshot. The screenshot is the artifact nobody can hand-wave
 * away.
 *
 * It is sandbox-backed by construction. Every tool here is a `sandbox_*` tool,
 * so `buildToolsFromNames` opens a per-thread container; if it cannot (guest, or
 * no thread), the tools are dropped and the agent has nothing to stand on. That
 * is the correct failure: a browser agent with no browser should not pretend.
 *
 * Obscura is *installed*, not a tool. The model reaches it through
 * `sandbox_bash`, which keeps this agent to one new skill instead of a new
 * server-side RPC surface. `capabilities.skills` ships the `obscura` skill so
 * the model gets the exact CLI flags rather than guessing them.
 *
 * Model: GLM 4.7 Flash. This agent spends its turns on tool calls and short
 * summaries — the judgement is in *which* pages to open and *what* the DOM
 * says, not in prose. A frontier model here would burn credits for no visible
 * gain, and browsing is the one job where the cheap model is genuinely enough.
 */
export const modeConfig: ModeConfig = {
  id: 'browser',
  name: 'Browser',
  tagline: 'Reads the real page, not a snippet',
  description:
    'Opens the page in a real headless browser, runs its JavaScript, and reports what is actually there — text, tables, and screenshots. For anything a search snippet cannot answer.',
  gradient: 'from-chart-1/25 to-chart-1/5',
  icon: Globe,
  category: 'research',
  model: 'siora-cf-glm-4.7-flash',
  // Sealed: a browser agent that also had the full chat budget would answer
  // from memory instead of opening the page, which is the failure this agent
  // exists to prevent. Sandbox + search + skills, nothing else.
  tools: [
    'sandbox_bash',
    'sandbox_task',
    'sandbox_create_file',
    'sandbox_view',
    'sandbox_present_files',
    'sandbox_search_skill',
    'sandbox_load_skill',
    'web_search',
    'retrieve',
    'datetime',
  ],
  allowMcp: false,
  capabilities: {
    // The CLI reference is the agent. Without it the model invents flags.
    skills: ['obscura'],
    // Browsing is slow: navigate, settle, scroll, capture, then read. Twenty
    // steps is roughly "open four pages properly".
    maxSteps: 20,
  },
  starterPrompt:
    'Open https://news.ycombinator.com and screenshot the front page, then tell me the three stories most worth reading.',
  suggestions: [
    'Screenshot stripe.com/pricing and give me the real fee table',
    'What does this page actually say? https://example.com/post',
    'Check whether my site renders correctly on mobile width',
    'Compare the pricing on these two pages side by side',
    'Pull the table off this page as CSV',
  ],
}
