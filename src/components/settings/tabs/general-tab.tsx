import { useState } from 'react'
import { CheckIcon, MapPinIcon, TimerIcon, TimerOffIcon } from 'lucide-react'
import { toast } from 'sonner'
import { Switch } from '#/components/ui/switch'
import { Button } from '#/components/ui/button'
import { useSettingsStore } from '#/lib/stores/settings'
import { cn } from 'cn'
import { SettingsHeader, SettingsCard, SettingsRow } from '#/components/settings/settings-ui'

export function GeneralTab() {
  const hideReasoningTimer = useSettingsStore((s) => s.hideReasoningTimer)
  const setHideReasoningTimer = useSettingsStore((s) => s.setHideReasoningTimer)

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
    </div>
  )
}