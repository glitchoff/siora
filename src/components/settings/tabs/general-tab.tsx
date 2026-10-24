import { useEffect, useState } from 'react'
import { BrainIcon, CheckIcon, LayersIcon, MapPinIcon, TimerIcon, TimerOffIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Switch } from '#/components/ui/switch'
import { Button } from '#/components/ui/button'
import { useSettingsStore, type ToolGroupStyle } from '#/lib/stores/settings'
import { useUser } from '#/lib/use-user'
import { cn } from 'cn'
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
        title="Location & Weather"
        description="Enable to show local weather on your dashboard"
      >
        <div className="flex flex-col gap-2">
          <Button
            onClick={handleEnableLocation}
            disabled={locLoading}
            className={cn(
              'w-fit justify-center gap-2 rounded-xl border font-medium shadow-sm transition-all duration-300',
              locationEnabled
                ? 'border-primary/20 bg-primary/10 text-primary hover:bg-primary/20'
                : 'border-transparent bg-primary text-primary-foreground hover:bg-primary/95',
            )}
          >
            {locLoading ? (
              <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
            ) : locationEnabled ? (
              <CheckIcon className="size-4 shrink-0" />
            ) : (
              <MapPinIcon className="size-4 shrink-0" />
            )}
            <span>{locationEnabled ? 'Location Enabled' : 'Enable Location'}</span>
          </Button>
          {locationEnabled && locationName && (
            <p className="mt-1 text-xs font-semibold text-primary">
              Acquired Location: {locationName}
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
        title="Reasoning Timer"
        description="Show or hide the elapsed time displayed during reasoning and tool steps"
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
        title="Tool Steps"
        description="How grouped tool activity is displayed in chat"
      >
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            {TOOL_GROUP_STYLES.map((style) => {
              const active = style.id === toolGroupStyle
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => {
                    setToolGroupStyle(style.id)
                    toast.success(`Tool steps: ${style.label}`)
                  }}
                  className={cn(
                    'flex flex-col items-start gap-0.5 rounded-xl border px-3 py-2.5 text-left transition-colors',
                    active
                      ? 'border-primary/30 bg-primary/5'
                      : 'border-border/60 hover:border-border hover:bg-muted/30',
                  )}
                >
                  <span className="flex w-full items-center gap-1.5">
                    <span className="font-medium text-sm">{style.label}</span>
                    {active && <CheckIcon className="ml-auto size-3.5 shrink-0 text-primary" />}
                  </span>
                  <span className="text-muted-foreground text-xs">{style.blurb}</span>
                </button>
              )
            })}
          </div>
          <div className="rounded-xl border border-border/50 bg-muted/20 p-3">
            <p className="mb-2 flex items-center gap-1.5 text-muted-foreground text-xs">
              <LayersIcon className="size-3.5" />
              Preview
            </p>
            <ToolGroupPreview style={toolGroupStyle as ToolGroupStyle} />
          </div>
        </div>
      </SettingsCard>
    </div>
  )
}