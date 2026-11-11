import type { ModeConfig } from '../types'
import { Megaphone } from 'lucide-react'

/**
 * Built in-house for Siora, not adapted from an upstream collection.
 *
 * The job it does is the one this project actually did by hand: a launch to
 * nobody, then the discovery that at a few hundred followers posting is
 * practice and replies are distribution. The agent encodes the second half —
 * find posts where you can add something true, draft one reply, no link — and
 * refuses the first (post more threads to the same small audience).
 *
 * What it cannot do, and says so in the prompt: it has no X account, no API
 * key and no post access. It searches the public web and reads public pages.
 * The user copies the reply out and posts it. There is no OAuth, so any claim
 * to "publish" would be a lie.
 */
export const modeConfig: ModeConfig = {
  id: 'distribute',
  name: 'Distribute',
  tagline: 'Get seen by people who have never heard of you',
  description:
    'Finds real conversations where you can add something true, drafts one reply per post, and tells you plainly when posting is not reaching anyone. No links, no pitching.',
  gradient: 'from-chart-1/25 to-chart-1/5',
  icon: Megaphone,
  category: 'productivity',
  model: 'siora-cf-deepseek-v4.1-flash-1017',
  // Sealed. The sandbox is for keeping the reply log between runs — a scheduled
  // distribution run that forgets which accounts it already replied to will
  // spam the same three people every morning.
  tools: [
    'web_search',
    'retrieve',
    'datetime',
    'sandbox_bash',
    'sandbox_create_file',
    'sandbox_str_replace',
    'sandbox_view',
    'sandbox_search_skill',
    'sandbox_load_skill',
  ],
  allowMcp: false,
  capabilities: {
    /**
     * The one connector this agent must have.
     *
     * A sealed agent (`allowMcp: false`) normally gets no MCP at all, but a
     * *required* connection is allowed through anyway — see `modeAllowsConnector`
     * in `resolve.ts`. That is deliberate: the agent's whole job is reading X,
     * and without this it can only search the public web for conversations it
     * cannot actually open.
     *
     * teapawt (nitter.cf) is free and needs no account: `get_profile` and
     * `get_post` work anonymously, `search_posts` is rate-limited per IP. It is
     * a read-only frontend, so the agent still cannot post — see the prompt.
     */
    connections: ['nitter'],
    // The anti-slop skill is the difference between a reply and an ad.
    skills: ['antislop-copywriting', 'unslop'],
    inputs: [
      {
        key: 'product',
        label: 'What you are building',
        description:
          'One line. What it is and who it is for. The agent uses this to judge whether a conversation is actually yours to join.',
        kind: 'text',
        required: true,
      },
      {
        key: 'audience',
        label: 'Who you want to reach',
        description:
          'Describe the people, not the accounts: "devs shipping agents", "PMs learning Claude Code". Used to pick accounts worth watching.',
        kind: 'textarea',
        required: true,
      },
      {
        key: 'accounts',
        label: 'Accounts to watch',
        description:
          'Comma-separated handles whose followers are your people. Leave empty and the agent proposes a list instead.',
        kind: 'textarea',
      },
      {
        key: 'voice',
        label: 'How you write',
        description:
          'Two or three lines of your own writing, or a description of the register: lowercase, dry, no exclamation marks.',
        kind: 'textarea',
      },
    ],
    schedule: {
      schedulable: true,
      persona: {
        summary: 'a list of reply targets found today, with one draft each',
        sections: ['Reply targets', 'Drafts', 'What to skip'],
      },
    },
    maxSteps: 24,
  },
  starterPrompt:
    'Find two conversations from the last day where I can add something true, and draft one reply each. No links.',
  suggestions: [
    'Who should I reply to today?',
    'I have 40 followers. What actually works?',
    'Draft replies for people posting about AI agents',
    'Review my last post and tell me why nobody engaged',
  ],
}
