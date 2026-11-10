import { useEffect, useRef, useState } from 'react'
import { BrainIcon, CheckIcon, Loader2Icon, MapPinIcon, TimerIcon, TimerOffIcon, UserIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Switch } from '#/components/ui/switch'
import { Button } from '#/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '#/components/ui/select'
import { useSettingsStore, type ToolGroupStyle } from '#/lib/stores/settings'
import { useUser, updateUserName } from '#/lib/use-user'
import { SettingsHeader, SettingsCard, SettingsRow } from '#/components/settings/settings-ui'
import { ToolGroupPreview, TOOL_GROUP_STYLES } from './tool-group-preview'

/**
 * Rename the account, inline.
 *
 * The greeting on /c/new reads `user.name`, so this is the field people actually
 * notice: change it here and the next chat greets them differently. Writes
 * through `updateUserName`, which patches the store on success, so the greeting
 * updates without a reload.
 */
function NameCard() {
  const { user } = useUser()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  // The greeting's double-click easter egg lands here with `?focus=name`, so the
  // field opens already focused instead of making the user click Change first.
  useEffect(() => {
    if (typeof window === 'undefined') return
    if (new URLSearchParams(window.location.search).get('focus') !== 'name') return
    if (!user || user.anon) return
    setDraft(user.name?.trim() ?? '')
    setEditing(true)
  }, [user])

  useEffect(() => {
    if (!editing) return
    const el = inputRef.current
    if (!el) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }, [editing])

  if (!user || user.anon) return null

  const current = user.name?.trim() || ''

  function startEditing() {
    setDraft(current)
    setEditing(true)
  }

  async function save() {
    const next = draft.trim()
    if (!next || next === current) {
      setEditing(false)
      return
    }
    setSaving(true)
    const res = await updateUserName(next)
    setSaving(false)
    if (!res.ok) {
      toast.error(res.error ?? 'Could not update your name')
      return
    }
    setEditing(false)
    toast.success('Name updated')
  }

  return (
    <SettingsCard
      title="Your name"
      description="Used to greet you on a new chat"
    >
      {editing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <input
            ref={inputRef}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={60}
            aria-label="Your name"
            className="h-9 w-full rounded-[3px] border-0 bg-[var(--lagoon)]/25 px-2 text-sm text-foreground caret-foreground outline-none selection:bg-[var(--lagoon)]/35 focus:outline-none focus-visible:outline-none"
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(false)
            }}
          />
          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" disabled={saving || !draft.trim()} className="gap-1.5">
              {saving ? <Loader2Icon className="size-3.5 animate-spin" /> : <CheckIcon className="size-3.5" />}
              Save
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={saving}
              onClick={() => setEditing(false)}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 items-center gap-2">
            <UserIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate text-sm text-foreground">{current || 'Not set'}</span>
          </span>
          <Button type="button" size="sm" variant="outline" onClick={startEditing}>
            Change
          </Button>
        </div>
      )}
    </SettingsCard>
  )
}

export function GeneralTab() {
  const hideReasoningTimer = useSettingsStore((s) => s.hideReasoningTimer)
  const setHideReasoningTimer = useSettingsStore((s) => s.setHideReasoningTimer)
  const toolGroupStyle = useSettingsStore((s) => s.toolGroupStyle)
  const setToolGroupStyle = useSettingsStore((s) => s.setToolGroupStyle)

  const { user } = useUser()
  const [memoryEnabled, setMemoryEnabled] = useState(true)
  const [memorySaving, setMemorySaving] = useState(false)

  useEffect(() => {
    if (!user || user.anon) return
    let cancelled = false
    void fetch('/api/user/settings')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to load'))))
      .then((data) => {
        if (!cancelled) setMemoryEnabled((data as { memoryEnabled?: boolean }).memoryEnabled !== false)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [user])

  async function toggleMemory(next: boolean) {
    const prev = memoryEnabled
    setMemoryEnabled(next)
    setMemorySaving(true)
    try {
      const res = await fetch('/api/user/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memoryEnabled: next }),
      })
      if (!res.ok) throw new Error('Failed to save')
      toast.success(next ? 'Memory enabled' : 'Memory disabled')
    } catch {
      setMemoryEnabled(prev)
      toast.error('Failed to save memory setting')
    } finally {
      setMemorySaving(false)
    }
  }

  const [locationEnabled, setLocationEnabled] = useState(false)
  const [locationName, setLocationName] = useState<string | null>(null)
  const [locLoading, setLocLoading] = useState(false)

  const handleEnableLocation = () => {
    if (locationEnabled) {
      setLocationEnabled(false)
      setLocationName(null)
      toast.info('Location weather updates disabled')
      return
    }

    setLocLoading(true)
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        () => {
          setLocLoading(false)
          const mockLocationName = 'Delhi, India'
          setLocationEnabled(true)
          setLocationName(mockLocationName)
          toast.success('Location set successfully')
        },
        () => {
          setLocLoading(false)
          toast.error('Failed to acquire location. Please enable location permissions.')
        },
      )
    } else {
      setLocLoading(false)
      toast.error('Geolocation is not supported by your browser.')
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader
        title="General"
        description="Location and behavior preferences."
      />

      <NameCard />

      <SettingsCard
        title="Location & weather"
        description="Show local weather on your dashboard"
      >
        <div className="flex flex-col gap-2">
          <Button
            onClick={handleEnableLocation}
            disabled={locLoading}
            variant={locationEnabled ? 'outline' : 'default'}
            className="w-fit gap-2"
          >
            {locLoading ? (
              <Loader2Icon className="size-4 shrink-0 animate-spin" />
            ) : locationEnabled ? (
              <CheckIcon className="size-4 shrink-0" />
            ) : (
              <MapPinIcon className="size-4 shrink-0" />
            )}
            <span>{locationEnabled ? 'Location enabled' : 'Enable location'}</span>
          </Button>
          {locationEnabled && locationName && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <MapPinIcon className="size-3.5 shrink-0" />
              {locationName}
            </p>
          )}
        </div>
      </SettingsCard>

      {user && !user.anon && (
        <SettingsCard
          title="Memory"
          description="Let Siora remember your preferences and personal details across chats"
        >
          <SettingsRow
            icon={BrainIcon}
            label={memoryEnabled ? 'Memory on' : 'Memory off'}
          >
            <Switch
              checked={memoryEnabled}
              disabled={memorySaving}
              onCheckedChange={(v) => void toggleMemory(v)}
            />
          </SettingsRow>
        </SettingsCard>
      )}

      <SettingsCard
        title="Reasoning timer"
        description="Show the elapsed time while reasoning and running tool steps"
      >
        <SettingsRow
          icon={hideReasoningTimer ? TimerOffIcon : TimerIcon}
          label={hideReasoningTimer ? 'Timer hidden' : 'Timer visible'}
        >
          <Switch
            checked={!hideReasoningTimer}
            onCheckedChange={(v) => {
              setHideReasoningTimer(!v)
              toast.success(v ? 'Reasoning timer enabled' : 'Reasoning timer hidden')
            }}
          />
        </SettingsRow>
      </SettingsCard>

      <SettingsCard
        title="Tool steps"
        description="How grouped tool activity is displayed in chat"
      >
        <div className="flex flex-col gap-4">
          {/* A select, not four bordered tiles: this is one choice, and the
              preview below already shows what it means. */}
          <Select
            value={toolGroupStyle}
            onValueChange={(v) => {
              setToolGroupStyle(v as ToolGroupStyle)
              const label = TOOL_GROUP_STYLES.find((s) => s.id === v)?.label ?? v
              toast.success(`Tool steps: ${label}`)
            }}
          >
            <SelectTrigger className="w-full max-w-xs">
              <span>
                {TOOL_GROUP_STYLES.find((s) => s.id === toolGroupStyle)?.label ?? toolGroupStyle}
                <span className="ml-2 text-xs text-muted-foreground">
                  {TOOL_GROUP_STYLES.find((s) => s.id === toolGroupStyle)?.blurb}
                </span>
              </span>
            </SelectTrigger>
            <SelectContent>
              {TOOL_GROUP_STYLES.map((style) => (
                <SelectItem key={style.id} value={style.id}>
                  <span className="flex items-baseline gap-2">
                    <span>{style.label}</span>
                    <span className="text-xs text-muted-foreground">{style.blurb}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <div>
            <p className="mb-2 text-xs text-muted-foreground">Preview</p>
            <ToolGroupPreview style={toolGroupStyle as ToolGroupStyle} />
          </div>
        </div>
      </SettingsCard>
    </div>
  )
}