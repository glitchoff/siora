import { Link, createFileRoute } from '@tanstack/react-router'
import {
  ArrowUpRightIcon,
  BarChart3Icon,
  BotIcon,
  BrainCircuitIcon,
  CalendarClockIcon,
  CheckIcon,
  ClockIcon,
  CogIcon,
  GitForkIcon,
  HistoryIcon,
  LogInIcon,
  MicIcon,
  PaletteIcon,
  PlugZapIcon,
  SearchIcon,
  SparklesIcon,
  TerminalIcon,
  UploadIcon,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SiteFooter } from '#/components/site-footer'
import { SiteHeader } from '#/components/site-header'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '#/components/ui/accordion'
import { Button } from '#/components/ui/button'
import { publicModels } from '#/lib/ai/model'
import { CATALOG, FEATURED_IDS } from '#/lib/mcp/catalogue'
import { getActiveModes } from '#/lib/modes/catalog'
import { site } from '#/lib/seo'
import { cn } from '#/lib/utils'

/**
 * About — ported from siora-chat's `app/about/page.tsx`, then unslopped.
 *
 * Credit: the unslop method is by Damir Sokolovsky (@heydamir), CC BY 4.0,
 * https://github.com/heydamir/unslop
 *
 * Direction
 *   Product.  A research workspace that connects your tools and runs agent
 *             work on a schedule, for people who ask questions for a living.
 *   Character. Patient, exact, quietly awake.
 *   World.    A reading room before anyone else is in it: paper, morning
 *             light, an ink accent. Not a dashboard at night.
 *   Moments.  The schedule preview, where the colour lives, and the live dot
 *             that proves the work happened without you.
 *   Signature. The next-run line: `Tomorrow, 07:00`. It repeats wherever a
 *             schedule appears, and it is the one thing only this page says.
 *
 * Data comes from our own modules (`publicModels`, `CATALOG`/`FEATURED_IDS`)
 * rather than a second copy of the lists.
 */

const features = [
  {
    Icon: PlugZapIcon,
    title: 'Connect the apps you already use',
    desc: 'GitHub, Slack, Notion, Google Drive, Jira, Gmail. Over a hundred servers through the Model Context Protocol, authenticated once.',
  },
  {
    Icon: CalendarClockIcon,
    title: 'Work that runs on a schedule',
    desc: 'A daily briefing, a weekly review, a standing watch on a repo. Pick the agent, the time and the model; the run happens without you.',
  },
  {
    Icon: MicIcon,
    title: 'Talk, and hear the answer',
    desc: 'Record a question, get it transcribed, and have the reply read back in the same turn.',
  },
  {
    Icon: UploadIcon,
    title: 'Upload what the question needs',
    desc: 'PDFs, Word documents, spreadsheets, CSVs and images. Siora reads them before answering, and keeps the file for the next question.',
  },
  {
    Icon: TerminalIcon,
    title: 'Run code in a real sandbox',
    desc: 'Python, JavaScript or bash in a Linux container, with the output in the thread. Long jobs detach and report back when they finish.',
  },
  {
    Icon: BrainCircuitIcon,
    title: 'Choose the model per question',
    desc: 'Frontier and open models side by side. Switch mid-conversation when one stalls, or pin the model a scheduled run uses.',
  },
  {
    Icon: SearchIcon,
    title: 'Search the web while it thinks',
    desc: 'Siora reads pages and cites them, so an answer can be checked rather than trusted.',
  },
  {
    Icon: GitForkIcon,
    title: 'Fork a reply and try again',
    desc: 'Branch from any message to explore another angle, and keep both threads.',
  },
  {
    Icon: HistoryIcon,
    title: 'Every thread, findable',
    desc: 'Titled automatically, grouped by recency, searchable. Pinned when it matters.',
  },
  {
    Icon: BotIcon,
    title: 'Agents that keep their instructions',
    desc: 'Build an agent with its own system prompt, tools and model, then invoke it from the composer or on a schedule.',
  },
  {
    Icon: BarChart3Icon,
    title: 'Spreadsheets it can reason about',
    desc: 'Open a CSV as a grid, select cells the way you would in Excel, then ask for the trend rather than describing it.',
  },
  {
    Icon: PaletteIcon,
    title: 'A reading surface you can stand',
    desc: 'Light and dark themes, a font size that stays put, and a mobile layout built for one thumb.',
  },
]

const providerLogos = [
  { name: 'OpenAI', src: '/logos/providers/openai.svg' },
  { name: 'Anthropic', src: '/logos/providers/anthropic.svg' },
  { name: 'Google', src: '/logos/providers/google.svg' },
  { name: 'DeepSeek', src: '/logos/providers/deepseek.svg' },
  { name: 'Meta', src: '/logos/providers/meta.svg' },
  { name: 'Mistral', src: '/logos/providers/mistral.svg' },
  { name: 'NVIDIA', src: '/logos/providers/nvidia.svg' },
  { name: 'Cloudflare', src: '/logos/providers/cloudflare.svg' },
  { name: 'Qwen', src: '/logos/providers/qwen.svg' },
  { name: 'xAI', src: '/logos/providers/xai.svg' },
]

const featuredApps = FEATURED_IDS.map((id) => CATALOG.find((item) => item.id === id)).filter(
  (item): item is (typeof CATALOG)[number] => item != null,
)

const steps = [
  {
    step: '01',
    Icon: LogInIcon,
    title: 'Connect your tools',
    desc: 'Authorise GitHub, Slack, Gmail, Notion or Jira once. The agent reads what it needs and nothing else.',
  },
  {
    step: '02',
    Icon: CogIcon,
    title: 'Set the stack',
    desc: 'Choose a model, enable the tools the work needs, upload the files, and decide whether it runs now or on a schedule.',
  },
  {
    step: '03',
    Icon: SparklesIcon,
    title: 'Read the result',
    desc: 'Searches, code and sources land in one thread, with the run history under it if it was scheduled.',
  },
]

const problemStats = [
  { stat: '10+', label: 'tabs open mid-research' },
  { stat: '4', label: 'AI tools juggled in a day' },
  { stat: '60%', label: 'of the time lost to switching' },
]

/**
 * A thread excerpt. Uses the real tool vocabulary (`web_search`, `sandbox_bash`,
 * `sandbox_task`) so it reads like the app rather than a screenshot of it.
 * `tone` is the only colour in the whole page besides the signature line.
 */
const thread = {
  question: 'Compare our Q3 churn against the two closest competitors, then draft the board note.',
  steps: [
    { tool: 'web_search', text: 'Read 9 sources · 3 cited' },
    { tool: 'mcp:github', text: 'Opened 2 repositories' },
    { tool: 'sandbox_bash', text: 'Python · pandas, 4 cells' },
    { tool: 'sandbox_task', text: 'Background job · finished in 2m 14s' },
  ],
  answer:
    'Churn held at 2.1% against 3.4% and 2.9%. The difference is concentrated in accounts that connected their database in week one.',
  sources: ['Annual report, p. 14', 'Churn survey, n=1,204', 'Internal, Q3 cohort'],
}

function ThreadPreview() {
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)]">
      <div className="border-b border-[var(--line)] px-4 py-3 sm:px-5">
        <p className="text-sm leading-relaxed">{thread.question}</p>
      </div>

      <ul className="space-y-0 divide-y divide-[var(--line)]">
        {thread.steps.map((step) => (
          <li key={step.tool} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
            <CheckIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="w-20 shrink-0 truncate font-mono text-[11px] text-muted-foreground sm:w-32">
              {step.tool}
            </span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{step.text}</span>
          </li>
        ))}
      </ul>

      <div className="border-t border-[var(--line)] px-4 py-4 sm:px-5">
        <p className="mb-3 text-sm leading-relaxed">{thread.answer}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[11px] text-muted-foreground">Sources</span>
          {thread.sources.map((s, i) => (
            <span key={s} className="text-[11px] text-muted-foreground">
              <span className="tabular-nums text-[var(--lagoon-deep)]">{i + 1}</span> {s}
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * Agents and schedules, side by side — the two halves of "it runs without you".
 * Agent cards come from `getActiveModes()`; the schedule column reuses the
 * preview list above so the two never disagree.
 */
function AgentsAndSchedules() {
  const agents = getActiveModes()

  return (
    <div className="grid gap-10 md:grid-cols-2 md:gap-14">
      <div>
        <SectionHead
          label="Agents"
          title="A few with opinions"
          lede="Each agent carries its own instructions, tools and default model. Pick one from the composer, or let a schedule call it."
        />
        <ul className="space-y-2">
          {agents.map((agent) => {
            const Icon = agent.icon
            return (
              <li key={agent.id}>
                <Link
                  to="/agents/$agentId"
                  params={{ agentId: agent.id }}
                  className="flex items-start gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3.5 py-3 transition-colors hover:border-[var(--lagoon)]/35"
                >
                  <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{agent.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{agent.tagline}</p>
                  </div>
                  <ArrowUpRightIcon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                </Link>
              </li>
            )
          })}
        </ul>
        <Button
          variant="ghost"
          className="mt-3 h-9 px-3"
          render={<Link to="/agents">All agents</Link>}
        />
      </div>

      <div>
        <SectionHead
          label="Schedules"
          title="And then it happens without you"
          lede="A schedule pairs an agent with a time and a model. The run lands as a thread, and the history stays under it."
        />
        <SchedulePreview />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            className="h-11 px-3 sm:h-9"
            render={<Link to="/schedules/new" search={{ id: undefined }}>New schedule</Link>}
          />
          <Button
            variant="ghost"
            className="h-11 px-3 sm:h-9"
            render={<Link to="/schedules">Your schedules</Link>}
          />
        </div>

      </div>
    </div>
  )
}

/**
 * The schedule preview — the screen's one rich moment. Built from the same
 * shape the real `/schedules` page renders (`ScheduleRowView`): a trigger, an
 * action, a model and a last run. Nothing here is invented that the product
 * does not do; the names are plausible, the claims are the page's own.
 */
const previewSchedules = [
  {
    id: 'brief',
    label: 'Morning briefing',
    agent: 'The Daily',
    next: 'Tomorrow, 07:00',
    last: 'succeeded',
    lastLabel: 'Read 14 sources',
  },
  {
    id: 'review',
    label: 'Weekly repo review',
    agent: 'Chess Reviewer',
    next: 'Monday, 09:30',
    last: 'succeeded',
    lastLabel: '3 open threads',
  },
  {
    id: 'watch',
    label: 'Competitor watch',
    agent: 'Research',
    next: 'Friday, 18:00',
    last: 'running',
    lastLabel: 'Scanning 6 sites',
  },
]

function SchedulePreview() {
  return (
    <div className="w-full overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <CalendarClockIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate text-sm font-medium">Schedules</span>
        </div>
        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">2 of 10 runs today</span>
      </div>

      <ul className="divide-y divide-[var(--line)]">
        {previewSchedules.map((s) => (
          <li key={s.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
            <span
              className={cn(
                'size-1.5 shrink-0 rounded-full',
                s.last === 'running' ? 'bg-[var(--lagoon-deep)]' : 'bg-muted-foreground/40',
              )}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{s.label}</p>
              <p className="truncate text-xs text-muted-foreground">
                {s.agent} · {s.next}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
              {s.last === 'running' ? (
                <ClockIcon className="size-3.5" aria-hidden />
              ) : (
                <CheckIcon className="size-3.5" aria-hidden />
              )}
              <span className="hidden sm:inline">{s.lastLabel}</span>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] bg-[color-mix(in_oklab,var(--lagoon)_5%,transparent)] px-4 py-3 sm:px-5">
        <p className="text-xs text-muted-foreground">
          Runs cost one credit each. Empty runs are free.
        </p>
        <Link to="/pricing" className="shrink-0 text-xs font-medium text-[var(--lagoon-deep)] hover:underline">
          Pricing
        </Link>
      </div>
    </div>
  )
}

function SectionHead({ label, title, lede }: { label: string; title: string; lede: string }) {
  return (
    <div className="mb-10 max-w-xl">
      <p className="mb-2 text-xs font-medium text-muted-foreground">{label}</p>
      <h2 className="mb-2 text-xl font-medium tracking-tight text-balance sm:text-2xl">{title}</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{lede}</p>
    </div>
  )
}

/**
 * One entrance on load, a short fade and rise, staggered a little. Reduced
 * motion is honoured: the observer still runs, the transition simply is not
 * applied (see `guide/mobile.md`).
 */
function Reveal({
  children,
  delay = 0,
  className,
}: {
  children: React.ReactNode
  delay?: number
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setShown(true)
          observer.disconnect()
        }
      },
      { threshold: 0.15, rootMargin: '-40px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      style={shown ? { transitionDelay: `${delay}ms` } : undefined}
      className={cn(
        'transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none',
        shown ? 'translate-y-0 opacity-100' : 'translate-y-2 opacity-0 motion-reduce:translate-y-0 motion-reduce:opacity-100',
        className,
      )}
    >
      {children}
    </div>
  )
}

/** Counts up once it scrolls into view; reduced motion gets the value at once. */
function AnimatedCounter({ value, suffix = '' }: { value: number; suffix?: string }) {
  const [count, setCount] = useState(0)
  const ref = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setCount(value)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        observer.disconnect()
        const steps = 30
        let current = 0
        const timer = setInterval(() => {
          current += value / steps
          if (current >= value) {
            setCount(value)
            clearInterval(timer)
          } else {
            setCount(Math.floor(current))
          }
        }, 1500 / steps)
      },
      { threshold: 0.5 },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [value])

  return (
    <span ref={ref} className="tabular-nums">
      {count}
      {suffix}
    </span>
  )
}

export const Route = createFileRoute('/about')({
  head: () => ({
    meta: [
      { title: `About - ${site.name}` },
      {
        name: 'description',
        content: `${site.name} is an agentic research engine: 100+ MCP integrations, 20+ models, a code sandbox, live web search and agent work that runs on a schedule.`,
      },
      { property: 'og:title', content: `About - ${site.name}` },
      {
        property: 'og:description',
        content: `${site.name} connects your tools, answers with sources, and runs agent work on a schedule.`,
      },
      { property: 'og:url', content: `${site.url}/about` },
    ],
    links: [{ rel: 'canonical', href: `${site.url}/about` }],
  }),
  component: AboutPage,
})

function AboutPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background font-sans text-foreground">
      <SiteHeader showSignIn={false} />

      <main className="flex-1">
        {/* ── 1. Hero: split, text left, the schedule preview right ── */}
        <section className="mx-auto max-w-7xl px-4 pt-16 pb-14 sm:px-6 md:pt-24 md:pb-20">
          <div className="grid items-center gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] md:gap-14">
            <div>
              <Reveal>
                <p className="mb-4 text-xs font-medium text-muted-foreground">
                  Agentic research, on your schedule
                </p>
              </Reveal>
              <Reveal delay={80}>
                <h1 className="mb-4 text-[1.75rem] leading-[1.15] font-medium tracking-tight text-balance sm:text-4xl md:text-[2.75rem]">
                  Your tools, your questions, and the work that runs without you.
                </h1>
              </Reveal>
              <Reveal delay={160}>
                <p className="mb-6 max-w-lg text-base leading-relaxed text-muted-foreground">
                  Siora connects to the apps you already use, answers with sources, and runs agent
                  work on a schedule — a briefing at seven, a review on Monday.
                </p>
              </Reveal>
              <Reveal delay={240}>
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    className="h-11 w-full px-4 sm:h-10 sm:w-auto"
                    render={
                      <Link to="/c/$id" params={{ id: 'new' }}>
                        Start a chat
                      </Link>
                    }
                  />
                  <Button
                    variant="ghost"
                    className="h-11 w-full px-3 sm:h-10 sm:w-auto"
                    render={<Link to="/schedules">See schedules</Link>}
                  />
                </div>
              </Reveal>
              <Reveal delay={320}>
                <dl className="mt-8 flex flex-wrap gap-x-8 gap-y-3 border-t border-[var(--line)] pt-6">
                  <div>
                    <dd className="text-lg font-medium tabular-nums">
                      <AnimatedCounter value={20} suffix="+" />
                    </dd>
                    <dt className="text-xs text-muted-foreground">models</dt>
                  </div>
                  <div>
                    <dd className="text-lg font-medium tabular-nums">
                      <AnimatedCounter value={100} suffix="+" />
                    </dd>
                    <dt className="text-xs text-muted-foreground">MCP servers</dt>
                  </div>
                  <div>
                    <dd className="text-lg font-medium tabular-nums">1</dd>
                    <dt className="text-xs text-muted-foreground">credit per run</dt>
                  </div>
                </dl>
              </Reveal>
            </div>

            <Reveal delay={200}>
              <SchedulePreview />
            </Reveal>
          </div>
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 2. Problem ── */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <div className="grid max-w-4xl items-start gap-10 md:grid-cols-2 md:gap-14">
            <Reveal>
              <h2 className="mb-3 text-xl leading-snug font-medium tracking-tight text-balance sm:text-2xl">
                Research breaks where the tools stop talking
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                A question pulls in a browser tab, a document, a repository and a spreadsheet. Each
                one is a context switch, and each switch is where the thread of thought is lost.
              </p>
            </Reveal>
            <dl className="space-y-2">
              {problemStats.map((item, i) => (
                <Reveal key={item.label} delay={i * 80}>
                  <div className="flex items-baseline gap-4 border-b border-[var(--line)] pb-3">
                    <dt className="w-14 shrink-0 text-lg font-medium tabular-nums">{item.stat}</dt>
                    <dd className="text-sm text-muted-foreground">{item.label}</dd>
                  </div>
                </Reveal>
              ))}
            </dl>
          </div>
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 3. How it works ── */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <SectionHead
            label="How it works"
            title="Three steps, then it keeps going"
            lede="Setting up takes a minute. The scheduled part is what runs after you close the tab."
          />
          <ol className="grid grid-cols-1 gap-8 sm:grid-cols-3">
            {steps.map((item, i) => (
              <Reveal key={item.step} delay={i * 100}>
                <li>
                  <div className="mb-3 flex items-center gap-3">
                    <span className="text-xs tabular-nums text-muted-foreground">{item.step}</span>
                    <span className="h-px flex-1 bg-[var(--line)]" aria-hidden />
                    <item.Icon className="size-4 text-muted-foreground" aria-hidden />
                  </div>
                  <h3 className="mb-1.5 text-sm font-medium">{item.title}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{item.desc}</p>
                </li>
              </Reveal>
            ))}
          </ol>
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 4. The thread: what a single answer looks like ── */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <div className="grid items-start gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] md:gap-14">
            <div>
              <SectionHead
                label="The thread"
                title="Every step is visible"
                lede="Searches, tool calls, code and sources stay in the answer. You can see what it read, re-run a step, or branch from the point where it went wrong."
              />
              <ul className="space-y-2.5 text-sm text-muted-foreground">
                <li>Tool calls group into one timeline instead of interrupting the text.</li>
                <li>Long commands detach and report back in the same thread when they finish.</li>
                <li>Citations are numbered, so a claim can be checked rather than trusted.</li>
              </ul>
            </div>
            <Reveal>
              <ThreadPreview />
            </Reveal>
          </div>
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 5. Agents + schedules ── */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <AgentsAndSchedules />
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 6. Features ── */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <SectionHead
            label="What it does"
            title="A workspace, not a chat window"
            lede="Every capability below is in the product today, from the sandbox to the scheduler."
          />
          <div className="grid grid-cols-1 gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f, i) => (
              <Reveal key={f.title} delay={(i % 3) * 60}>
                <div className="flex gap-3">
                  <f.Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <div>
                    <h3 className="mb-1 text-sm font-medium">{f.title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{f.desc}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 7. Showcase: what an agent hands you ── */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <SectionHead
            label="Showcase"
            title="Not a paragraph, a thing"
            lede="The Daily reads the day and lays out a broadsheet: masthead, front page, sections, weather. It runs on a schedule and hands you the page."
          />
          <Reveal>
            <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-strong)]">
              <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3 sm:px-5">
                <span className="font-serif text-sm font-medium">The Daily</span>
                <span className="text-[11px] tabular-nums text-muted-foreground">
                  Thursday, 3 November · 07:00
                </span>
              </div>
              <div className="grid gap-6 p-4 sm:p-6 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
                <article>
                  <h3 className="mb-2 font-serif text-xl leading-snug font-medium sm:text-2xl">
                    Quiet quarter for open-weight models
                  </h3>
                  <p className="mb-3 text-sm leading-relaxed text-muted-foreground">
                    Three releases landed this week, none of them a frontier jump. The interesting
                    movement is in price: two vendors cut list rates on long-context calls.
                  </p>
                  <div className="grid grid-cols-1 gap-2 border-t border-[var(--line)] pt-3 sm:grid-cols-2 sm:gap-4">
                    {['Markets close higher', 'A city that runs on ferries', 'The end of the .dev queue'].map(
                      (headline) => (
                        <p key={headline} className="font-serif text-xs leading-snug">
                          {headline}
                        </p>
                      ),
                    )}
                  </div>
                </article>
                <aside className="space-y-3 border-t border-[var(--line)] pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-6">
                  <p className="text-[11px] text-muted-foreground">Weather</p>
                  <p className="text-sm">14° overcast, clearing by afternoon</p>
                  <p className="text-[11px] text-muted-foreground">Sections</p>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    World · Business · Science · Sport · Opinion
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {['PDF', 'HTML', 'PNG'].map((f) => (
                      <span
                        key={f}
                        className="rounded border border-[var(--line)] px-1.5 py-0.5 text-[10px] text-muted-foreground"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </aside>
              </div>
            </div>
          </Reveal>
          <p className="mt-3 text-xs text-muted-foreground">
            One of several agents. The chess coach reviews your games, the guide finds something to watch.
          </p>
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 8. Integrations ── */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <SectionHead
              label="Integrations"
              title="Over a hundred servers, one login each"
              lede="Siora reads the repository, checks the calendar, drafts the email — inside the same thread as the question."
            />
            <Button
              variant="outline"
              className="mb-10 h-9 px-3"
              render={<Link to="/apps">Browse all apps</Link>}
            />
          </div>
          <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 sm:grid-cols-3 md:grid-cols-4">
            {featuredApps.slice(0, 11).map((app) => (
              <div
                key={app.id}
                className="flex items-center gap-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2.5"
              >
                {app.icon ? (
                  <img
                    src={app.icon}
                    alt=""
                    width={20}
                    height={20}
                    loading="lazy"
                    className="size-5 shrink-0 rounded"
                  />
                ) : (
                  <span className="flex size-5 shrink-0 items-center justify-center rounded bg-muted text-[10px] font-medium text-muted-foreground">
                    {app.name.slice(0, 1)}
                  </span>
                )}
                <span className="truncate text-sm">{app.name}</span>
              </div>
            ))}
            <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-[var(--line)] px-3 py-2.5 text-sm text-muted-foreground">
              and the rest
            </div>
          </div>
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 9. Models ── */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <SectionHead
            label="Models"
            title="Twenty-odd models, picked per question"
            lede="Free models on every plan. Pro and Max open the rest, and a scheduled run can pin its own."
          />
          <div className="mb-8 flex flex-wrap items-center gap-x-7 gap-y-4">
            {providerLogos.map((p) => (
              <img
                key={p.name}
                src={p.src}
                alt={p.name}
                title={p.name}
                loading="lazy"
                className="h-6 opacity-55 grayscale transition-opacity hover:opacity-100 md:h-7"
              />
            ))}
          </div>
          <div className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
            {publicModels.slice(0, 9).map((m) => (
              <div
                key={m.value}
                className="flex items-start gap-2.5 border-b border-[var(--line)] pb-4"
              >
                <img
                  src={`/logos/providers/${m.providerId}.svg`}
                  alt=""
                  loading="lazy"
                  className="mt-0.5 size-4 shrink-0 rounded-sm opacity-70"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="truncate text-sm font-medium">{m.label}</p>
                    {(m.tier ?? 'free') !== 'free' && (
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {(m.tier ?? 'free') === 'max' ? 'Max' : 'Pro'}
                      </span>
                    )}
                  </div>
                  <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                    {m.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 10. FAQ ── */}
        <section className="mx-auto max-w-7xl px-4 py-14 sm:px-6 md:py-20">
          <div className="grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-16">
            <div>
              <p className="mb-2 text-xs font-medium text-muted-foreground">FAQ</p>
              <h2 className="text-xl font-medium tracking-tight sm:text-2xl">
                Questions people ask first
              </h2>
            </div>
            <Accordion className="border-t border-[var(--line)]">
              {faqs.map((faq) => (
                <AccordionItem key={faq.q} value={faq.q} className="border-[var(--line)]">
                  <AccordionTrigger className="py-4 text-sm font-medium hover:text-[var(--lagoon-deep)]">
                    {faq.q}
                  </AccordionTrigger>
                  <AccordionContent className="pb-4 text-sm leading-relaxed text-muted-foreground">
                    {faq.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        <div className="h-px bg-[var(--line)]" aria-hidden />

        {/* ── 11. Close ── */}
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 md:py-24">
          <div className="flex flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
            <div>
              <h2 className="mb-1.5 text-xl font-medium tracking-tight sm:text-2xl">
                Ask the first question
              </h2>
              <p className="text-sm text-muted-foreground">
                Free to start. No card, and free models on every plan.
              </p>
            </div>
            <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:items-center sm:gap-3">
              <Button
                className="h-11 w-full px-4 sm:h-10 sm:w-auto"
                render={
                  <Link to="/c/$id" params={{ id: 'new' }}>
                    Start a chat
                  </Link>
                }
              />
              <Button
                variant="ghost"
                className="h-11 w-full px-3 sm:h-10 sm:w-auto"
                render={<Link to="/pricing">Pricing</Link>}
              />
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}

const faqs = [
  {
    q: 'Is Siora free to use?',
    a: 'Yes. The free tier includes a set of free models, chat, file uploads and the basic MCP integrations. Pro and Max raise the limits and open the paid models.',
  },
  {
    q: 'Which models can I use?',
    a: 'Frontier and open models from several providers, listed above. Free models are available on every plan, and you can switch model mid-conversation or pin one to a scheduled run.',
  },
  {
    q: 'How do the integrations work?',
    a: 'MCP, the Model Context Protocol. You authorise a server once and Siora can call its tools from the chat — reading a repository, searching documents, drafting an email. You can disconnect any server from My Apps.',
  },
  {
    q: 'What does a scheduled run cost?',
    a: 'One credit per completed run, whatever model it used. A run that comes back empty or fails is refunded, and there is a daily cap per account.',
  },
  {
    q: 'Can I upload and analyse files?',
    a: 'Yes. PDFs, Word documents, spreadsheets, CSVs and images. CSVs and TSVs open as a grid with cell selection, so you can point at the range you mean.',
  },
  {
    q: 'What happens to my data?',
    a: 'Conversations are encrypted in transit and at rest, and we do not train on them. You can delete a thread or your whole history at any time. The Privacy Policy has the detail.',
  },
]
