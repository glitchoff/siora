'use client'

import { useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { ArrowUpRight } from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import { useMcpStore } from '#/lib/mcp/store'
import { CATALOG, faviconUrl, type CatalogItem } from '#/lib/mcp/catalogue'
import { useUserStore } from '#/lib/use-user'

/** How many icons in the teaser stack. */
const TEASER_ICONS = 4
/** How many apps the dialog argues for. */
const RECOMMEND_COUNT = 3

/**
 * "Connect your tools" — a prompt for accounts with nothing connected yet.
 *
 * Replaces an earlier strip that listed already-connected apps as a stack of
 * icons. That answered a question nobody on the front door was asking: if you
 * have apps wired up you already know, and if you have none the strip rendered
 * nothing at all. The useful moment is the empty one, so this only appears when
 * nothing is connected and it opens a dialog that makes a case for *specific*
 * apps rather than pointing at a catalogue.
 *
 * The recommendation is derived from what the account actually does — agents
 * they run, tools they call, providers they pay for — so the reason line is about
 * them, not about the app. With no history at all it falls back to the featured
 * set and says so plainly instead of pretending to know.
 */
export function ConnectApps() {
  const user = useUserStore((s) => s.user)
  const servers = useMcpStore((s) => s.servers)
  const featureUsage = useUserStore((s) => s.featureUsage)
  const enabledAgents = useUserStore((s) => s.enabledAgents)
  const byokModels = useUserStore((s) => s.byokModels)
  const [open, setOpen] = useState(false)

  const connectedCount = servers.filter(
    (s) => s.isEnabled && (s.authType !== 'oauth' || s.oauthConnected === true),
  ).length

  const picks = useMemo(
    () => recommend({ featureUsage, enabledAgents, byokModels }),
    [featureUsage, enabledAgents, byokModels],
  )

  if (!user || user.anon || connectedCount > 0) return null

  const teaser = picks.slice(0, TEASER_ICONS)

  return (
    <>
      <nav aria-label="Connect apps" className="w-full">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex shrink-0 items-center -space-x-1.5">
            {teaser.map((pick) => (
              <span
                key={pick.item.id}
                className="relative flex size-6 items-center justify-center overflow-hidden rounded-full bg-card ring-2 ring-background"
              >
                <img
                  src={faviconUrl(pick.item.url, 64)}
                  alt=""
                  loading="lazy"
                  className="size-3.5 object-contain opacity-70 transition-opacity duration-150 group-hover:opacity-100"
                />
              </span>
            ))}
          </span>
          <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground transition-colors duration-150 group-hover:text-foreground">
            Connect your tools
          </span>
          <ArrowUpRight
            size={14}
            className="size-3.5 shrink-0 text-muted-foreground/0 transition-colors duration-150 group-hover:text-muted-foreground"
            aria-hidden
          />
        </button>
      </nav>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Connect a tool</DialogTitle>
            <DialogDescription>
              Siora works with the apps you already use, over MCP. These are the
              ones worth starting with for you.
            </DialogDescription>
          </DialogHeader>

          <ul className="flex flex-col gap-1">
            {picks.map((pick) => (
              <li key={pick.item.id}>
                <Link
                  to="/apps"
                  onClick={() => setOpen(false)}
                  className="group flex items-start gap-3 rounded-lg p-2 transition-colors duration-150 hover:bg-muted/50"
                >
                  <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/60 bg-background">
                    <img
                      src={faviconUrl(pick.item.url, 64)}
                      alt=""
                      loading="lazy"
                      className="size-5 object-contain"
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium text-foreground">
                      {pick.item.name}
                    </span>
                    <span className="block text-[12px] leading-snug text-muted-foreground">
                      {pick.reason}
                    </span>
                  </span>
                  <ArrowUpRight
                    size={13}
                    className="mt-1 size-3.5 shrink-0 text-muted-foreground/0 transition-colors group-hover:text-muted-foreground"
                    aria-hidden
                  />
                </Link>
              </li>
            ))}
          </ul>

          <Link
            to="/apps"
            onClick={() => setOpen(false)}
            className="mt-1 text-[12.5px] text-muted-foreground transition-colors hover:text-foreground"
          >
            Browse every app
          </Link>
        </DialogContent>
      </Dialog>
    </>
  )
}

interface Recommendation {
  item: CatalogItem
  reason: string
}

/**
 * Pick apps from what this account actually does, with a reason written for it.
 *
 * Every branch cites a real signal — an enabled agent, a feature they have used,
 * a provider they pay for. When there is no history the fallback says so
 * ("Popular to start with") rather than inventing a rationale.
 */
function recommend(signals: {
  featureUsage: Record<string, number>
  enabledAgents: string[]
  byokModels: { providerId?: string }[]
}): Recommendation[] {
  const byId = (id: string) => CATALOG.find((c) => c.id === id)
  const picks: Recommendation[] = []
  const taken = new Set<string>()

  function add(id: string, reason: string) {
    const item = byId(id)
    if (!item || taken.has(id) || picks.length >= RECOMMEND_COUNT) return
    taken.add(id)
    picks.push({ item, reason })
  }

  const agents = new Set(signals.enabledAgents)
  const usedWeb = (signals.featureUsage.web_search ?? 0) > 0
  const usedCode = (signals.featureUsage.code_search ?? 0) > 0
  const usedFiles = (signals.featureUsage.file_upload ?? 0) > 0

  // Agents say the most about intent, so they come first.
  if (agents.has('newspaper')) {
    add('notion', 'The Daily writes and lays out pages. Point it at your Notion and it files each edition there.')
  }
  if (agents.has('trend-researcher')) {
    add('github', 'You run Trend Researcher. Repo activity is one of the strongest signals of what is actually moving.')
  }
  if (agents.has('document-generator')) {
    add('dropbox', 'Document Builder produces files. Dropbox keeps them where the rest of your work lives.')
  }
  if (agents.has('mcp-builder')) {
    add('github', 'MCP Builder reads and tests servers. GitHub gives it a repo to build in and a place to open the PR.')
  }

  // Then behaviour.
  if (usedWeb) {
    add('notion', 'Most of what you look up ends up somewhere. Notion turns a finished search into a page you keep.')
  }
  if (usedCode) {
    add('github', 'You search code a lot. With GitHub connected, Siora can read the repository instead of the snippets.')
  }
  if (usedFiles) {
    add('google-drive', 'You upload files. Drive means Siora can pull the document straight from your account.')
  }

  // Provider they already pay for.
  if (signals.byokModels.some((m) => m.providerId === 'cloudflare-workers-ai')) {
    add('cloudflare', 'You bring your own Cloudflare key. The same account can manage Workers and DNS from here.')
  }

  // No history, or not enough of it: the featured set, labelled honestly.
  if (picks.length < RECOMMEND_COUNT) {
    for (const id of ['github', 'notion', 'slack', 'google-drive', 'linear']) {
      if (picks.length >= RECOMMEND_COUNT) break
      add(id, POPULAR_REASON[id] ?? 'Popular to start with.')
    }
  }

  return picks
}

const POPULAR_REASON: Record<string, string> = {
  github: 'The one most people connect first. Issues, PRs and code search become things Siora can act on.',
  notion: 'Search your own notes and write back into them, so answers land where you keep everything else.',
  slack: 'Pull the thread that decided something, without asking five people to repeat themselves.',
  'google-drive': 'Read the document directly instead of downloading it and uploading it again.',
  linear: 'Turn a conversation into a ticket, or find the one that already exists.',
}
