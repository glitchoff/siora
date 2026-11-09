import { useEffect, useState } from 'react'
import { BrainIcon, CheckIcon, Loader2Icon, MapPinIcon, TimerIcon, TimerOffIcon } from 'lucide-react'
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
import { useUser } from '#/lib/use-user'
import { SettingsHeader, SettingsCard, SettingsRow } from '#/components/settings/settings-ui'
import { ToolGroupPreview, TOOL_GROUP_STYLES } from './tool-group-preview'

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