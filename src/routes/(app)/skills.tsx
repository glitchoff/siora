import { createFileRoute } from '@tanstack/react-router'
import { useEffect, useMemo, useState } from 'react'
import { Loader2Icon, SearchIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useUser } from '#/lib/use-user'
import { useAuthModal } from '#/lib/stores/auth-modal'
import { SKILL_CATALOG } from '#/lib/skills/catalog'
import { Badge } from '#/components/ui/badge'
import { Button } from '#/components/ui/button'
import { Card, CardContent } from '#/components/ui/card'
import { Input } from '#/components/ui/input'
import { Switch } from '#/components/ui/switch'

export const Route = createFileRoute('/(app)/skills')({
  component: SkillsPage,
})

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

  const skills = useMemo(() => {
    const q = filter.trim().toLowerCase()
    if (!q) return SKILL_CATALOG
    return SKILL_CATALOG.filter(
      (s) =>
        s.skillId.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q),
    )
  }, [filter])

  async function toggle(skillId: string, on: boolean) {
    if (!enabled) return
    const next = new Set(enabled)
    if (on) next.add(skillId)
    else next.delete(skillId)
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

  if (!user || user.anon) {
    return (
      <div className="mx-auto w-full max-w-3xl p-4 lg:p-8">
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

  return (
    <div className="mx-auto w-full max-w-3xl p-4 lg:p-8">
      <div className="mb-1 flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Skills</h1>
        {saving && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
      </div>
      <p className="mb-6 text-sm text-muted-foreground">
        Toggle which skill packs Siora can load for you. Enabled skills are
        searched when a task might need one — nothing loads until it's used.
      </p>

      <div className="relative mb-4">
        <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search skills…"
          className="pl-9"
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {skills.map((s) => {
          const isOn = enabled?.has(s.skillId) ?? false
          return (
            <Card key={s.skillId}>
              <CardContent className="flex flex-col gap-2 py-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-sm font-semibold">{s.skillId}</span>
                    {s.core && <Badge variant="secondary">Core</Badge>}
                  </div>
                  <Switch
                    checked={isOn}
                    disabled={enabled === null}
                    onCheckedChange={(on) => void toggle(s.skillId, Boolean(on))}
                  />
                </div>
                <p className="text-sm text-muted-foreground">{s.description}</p>
              </CardContent>
            </Card>
          )
        })}
      </div>
    </div>
  )
}