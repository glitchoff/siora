import type { ModeConfig } from '../types'
import { Rocket } from 'lucide-react'

/**
 * Specific to this platform; no upstream agent.
 *
 * `vercel deploy --temporary` deploys with **no account and no credentials**,
 * builds locally, and returns a live production URL plus a claim link
 * (https://vercel.com/docs/deployments/deploy-without-logging-in). That makes
 * this the only agent in the roster whose output is a *running thing* rather
 * than a file or a paragraph, and it needs no connector to do it.
 *
 * The skills are ordered deliberately. `prototype` is loaded first — the job
 * starts as "explore this idea", and a throwaway that ships beats a polished
 * thing that never goes live. The two design skills are for the second pass,
 * after the user has actually looked at v1.
 *
 * Vercel is the first target. Cloudflare and Netlify share the same shape and
 * become adapters behind this agent, not separate agents.
 */
export const modeConfig: ModeConfig = {
  id: 'prototype-deployer',
  name: 'Prototype Deployer',
  tagline: 'Idea to live URL',
  description:
    'Takes an idea to a live URL: prototypes the project, deploys it to Cloudflare, and hands back the link, no account needed. Claim the deployment within 60 minutes to keep it on your own Cloudflare account.',
  gradient: 'from-chart-5/25 to-chart-5/5',
  icon: Rocket,
  category: 'code',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  tools: [
    'sandbox_bash',
    'sandbox_setup',
    'sandbox_task',
    'sandbox_create_file',
    'sandbox_str_replace',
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
    setup: {
      // Installed at runtime, in this thread's container, before the first tool
      // call — NOT baked into the image. `wrangler` and `vercel` serve only this
      // agent, and carrying them in the image cost every other sandbox a large
      // dependency tree on pull and cold start.
      //
      // `wrangler` is pinned, not `latest`: `deploy --temporary` needs
      // >= 4.102.0. Older builds drop the flag entirely (it is hidden from
      // `--help`), and the agent then reports that deployment is impossible.
      //
      // `vercel` stays because it is the documented fallback, even though its
      // `--temporary` path refuses datacenter egress from this container.
      npm: ['wrangler@4.102.0', 'vercel@latest'],
      skills: ['prototype', 'frontend-design', 'design-taste-frontend'],
    },
    maxSteps: 30,
    // `prototype` first: it is the intent. The design skills are the second
    // pass, after the user has seen something live.
    skills: ['prototype', 'frontend-design', 'design-taste-frontend'],
  },
  starterPrompt:
    'Prototype a landing page for a small coffee roastery and put it online so I can look at it.',
  suggestions: [
    'Prototype my app idea and deploy it so I can click around',
    'Build a one-page dashboard for this CSV and put it online',
    'Ship a waitlist page for my product',
    'Take this HTML and deploy it as it is',
  ],
}
