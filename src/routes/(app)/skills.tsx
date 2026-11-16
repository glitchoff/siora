import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import {
  BookOpenIcon,
  CompassIcon,
  FileTextIcon,
  Loader2Icon,
  NewspaperIcon,
  PaletteIcon,
  PenLineIcon,
  SearchIcon,
  type LucideIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { useUser } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { getSkill, SKILL_CATALOG, type SkillDef } from '#/lib/skills/catalog'
import { rankSkills } from '#/lib/skills/ranker'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { Input } from '#/components/ui/input'
import { Switch } from '#/components/ui/switch'
import { cn } from 'cn'
import { pageHead } from '#/lib/head'
import { site } from '#/lib/seo'

export const Route = createFileRoute('/(app)/skills')({
  head: () =>
    pageHead({
      path: '/skills',
      title: `Skills - ${site.name}`,
      description: `Skills teach ${site.name}'s agents how to do specific work: documents, design, writing, planning, research and more.`,
    }),
  component: SkillsPage,
})

const CATEGORY_META: Record<
  SkillDef['category'],
  { label: string; icon: LucideIcon }
> = {
  documents: { label: 'Documents', icon: FileTextIcon },
  design: { label: 'Design', icon: PaletteIcon },
  writing: { label: 'Writing', icon: PenLineIcon },
  planning: { label: 'Planning', icon: CompassIcon },
  analysis: { label: 'Analysis', icon: SearchIcon },
  academic: { label: 'Academic', icon: BookOpenIcon },
  news: { label: 'News', icon: NewspaperIcon },
}

const CATEGORY_ORDER: SkillDef['category'][] = [
  'documents',
  'design',
  'writing',
  'planning',
  'analysis',
  'academic',
  'news',
]

function SkillsPage() {
  const { user } = useUser()
  const [enabled, setEnabled] = useState<Set<string> | null>(null)
  const [filter, setFilter] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!user || user.anon) return
    let cancelled = false
    void fetch('/api/user/settings')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to load'))))
      .then((data) => {
        const skills = (data as { skills?: string[] }).skills ?? []
        if (!cancelled) setEnabled(new Set(skills))
      })
      .catch(() => toast.error('Failed to load skills'))
    return () => {
      cancelled = true
    }
  }, [user])

  const filtered = useMemo(() => {
    const q = filter.trim()
    if (!q) return SKILL_CATALOG
    const lower = q.toLowerCase()

    // Broad fuzzy/prefix/substring recall across every searchable field —
    // no model, just lexical matching. Then rank the survivors by relevance.
    const subset = SKILL_CATALOG.filter((s) =>
      s.skillId.toLowerCase().includes(lower) ||
      s.description.toLowerCase().includes(lower) ||
      s.repo.toLowerCase().includes(lower) ||
      CATEGORY_META[s.category].label.toLowerCase().includes(lower),
    )
    if (subset.length === 0) return subset
    return rankSkills(q, subset)
  }, [filter])

  async function save(next: Set<string>) {
    setEnabled(next)
    setSaving(true)
    try {
      const res = await fetch('/api/user/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skills: [...next] }),
      })
      if (!res.ok) throw new Error('Failed to save')
    } catch {
      setEnabled(enabled)
      toast.error('Failed to save')
    } finally {
      setSaving(false)
    }
  }

  function toggle(skillId: string, on: boolean) {
    if (!enabled) return
    const next = new Set(enabled)
    if (on) next.add(skillId)
    else next.delete(skillId)
    void save(next)
  }

  if (!user || user.anon) {
    return (
      <div className="mx-auto w-full max-w-5xl p-4 lg:p-8">
        <h1 className="mb-1 text-2xl font-semibold tracking-tight">Skills</h1>
        <p className="mb-6 text-sm text-muted-foreground">
          Specialized instruction packs Siora can load on demand.
        </p>
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-8 text-center">
            <p className="text-sm text-foreground/85">
              You're browsing as a guest. Sign in to choose your skills.
            </p>
            <Button onClick={() => useAuthModal.getState().open()}>Sign In</Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  const enabledCount = enabled ? [...enabled].filter((id) => getSkill(id)).length : 0
  const hasFilter = filter.trim().length > 0

  return (
    <div className="mx-auto w-full max-w-5xl p-4 lg:p-8">
      <div className="mb-1 flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Skills</h1>
        {saving && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        Skill packs that teach Siora specialized workflows. Enabled skills are
        searched when a task might need one — nothing loads until it's used.
      </p>

      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search skills…"
            className="pl-9"
          />
        </div>
        {enabled && (
          <div className="flex shrink-0 items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={enabled.size === SKILL_CATALOG.length}
              onClick={() => save(new Set(SKILL_CATALOG.map((s) => s.skillId)))}
            >
              All on
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={enabled.size === 0}
              onClick={() => save(new Set())}
            >
              All off
            </Button>
          </div>
        )}
      </div>

      {enabled === null ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="flex items-center gap-3 py-4">
                <div className="h-9 w-9 animate-pulse rounded-lg bg-muted" />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-5/6 animate-pulse rounded bg-muted" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span>
              {enabledCount} of {SKILL_CATALOG.length} enabled
            </span>
            {!hasFilter && (
              <span className="text-muted-foreground/60">· defaults on for new users</span>
            )}
          </div>

          {CATEGORY_ORDER.filter((c) =>
            filtered.some((s) => s.category === c),
          ).map((category) => {
            const Meta = CATEGORY_META[category]
            const skills = filtered.filter((s) => s.category === category)
            const onCount = skills.filter((s) => enabled.has(s.skillId)).length
            return (
              <section key={category}>
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <Meta.icon className="size-4 text-[var(--lagoon-deep)]" />
                    {CATEGORY_META[category].label}
                  </h2>
                  <span className="text-xs text-muted-foreground">
                    {onCount}/{skills.length}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {skills.map((s) => (
                    <SkillCard
                      key={s.skillId}
                      skill={s}
                      isOn={enabled.has(s.skillId)}
                      onToggle={(on) => toggle(s.skillId, on)}
                    />
                  ))}
                </div>
              </section>
            )
          })}

          {filtered.length === 0 && (
            <div className="flex flex-col items-center gap-2 py-12 text-center">
              <SearchIcon className="size-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">
                No skills match “{filter.trim()}”.
              </p>
              <Button variant="ghost" size="sm" onClick={() => setFilter('')}>
                Clear search
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function SkillCard({
  skill,
  isOn,
  onToggle,
}: {
  skill: SkillDef
  isOn: boolean
  onToggle: (on: boolean) => void
}) {
  const Meta = CATEGORY_META[skill.category]
  return (
    <Card
      className={cn(
        'transition-colors',
        isOn && 'border-[var(--lagoon)]/50 bg-[var(--lagoon)]/5',
      )}
    >
      <CardContent className="flex flex-col gap-3 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-[var(--lagoon-deep)]">
              <Meta.icon className="size-4" />
            </span>
            <span className="font-mono text-sm font-semibold">{skill.skillId}</span>
            {skill.core && <Badge variant="secondary">Core</Badge>}
          </div>
          <Switch checked={isOn} onCheckedChange={(on) => onToggle(Boolean(on))} />
        </div>
        <p className="text-sm text-muted-foreground">{skill.description}</p>
        <a
          href={`https://github.com/${skill.repo}`}
          target="_blank"
          rel="noreferrer"
          className="text-[11px] text-muted-foreground/60 transition-colors hover:text-[var(--lagoon-deep)] hover:underline"
        >
          source · {skill.repo} ↗
        </a>
      </CardContent>
    </Card>
  )
}