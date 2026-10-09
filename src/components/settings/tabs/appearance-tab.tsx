import { useEffect } from 'react'
import { toast } from 'sonner'
import { useTheme, THEMES, type Theme } from '#/components/theme-provider'
import { Switch } from '#/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '#/components/ui/select'
import { useSettingsStore, applyFontSize, type FontSize } from '#/lib/stores/settings'
import { SettingsHeader, SettingsCard, SettingsRow } from '#/components/settings/settings-ui'

const FONT_SIZES: FontSize[] = ['Small', 'Medium', 'Large', 'Extra Large']

export function AppearanceTab() {
  const { theme, setTheme } = useTheme()
  const fontSize = useSettingsStore((s) => s.fontSize)
  const setFontSize = useSettingsStore((s) => s.setFontSize)
  const chatOutlineEnabled = useSettingsStore((s) => s.chatOutlineEnabled)
  const setChatOutlineEnabled = useSettingsStore((s) => s.setChatOutlineEnabled)

  useEffect(() => {
    applyFontSize(fontSize)
  }, [fontSize])

  const current = THEMES.find(t => t.name === theme) ?? THEMES[0]

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader
        title="Appearance"
        description="Theme, text size, and chat reading preferences."
      />

      <SettingsCard title="Theme" description="Select a theme to apply directly">
        <Select
          value={theme}
          onValueChange={(v) => {
            setTheme(v as Theme['name'])
            toast.success(`Theme updated to ${THEMES.find(t => t.name === v)?.label}`)
          }}
        >
          <SelectTrigger className="w-full max-w-xs rounded-xl">
            <span className="flex items-center gap-2.5">
              <ThemeSwatch swatch={current.swatch} />
              <span>{current.label}</span>
            </span>
          </SelectTrigger>
          <SelectContent className="rounded-xl">
            {THEMES.map(t => (
              <SelectItem key={t.name} value={t.name}>
                <span className="flex items-center gap-2.5">
                  <ThemeSwatch swatch={t.swatch} />
                  <span>{t.label}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingsCard>

      <SettingsCard title="Typography" description="Select your preferred font size">
        <Select
          value={fontSize}
          onValueChange={(v) => {
            setFontSize(v as FontSize)
            toast.success(`Font style set to ${v}`)
          }}
        >
          <SelectTrigger className="w-full max-w-xs rounded-xl">
            <span>{fontSize}</span>
          </SelectTrigger>
          <SelectContent className="rounded-xl">
            {FONT_SIZES.map(size => (
              <SelectItem key={size} value={size}>{size}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingsCard>

      <SettingsCard
        title={
          <>
            Chat Outline
            <span className="inline-flex items-center rounded bg-warning/15 px-1.5 py-0.25 text-[9px] font-medium text-warning">
              Beta
            </span>
          </>
        }
        description="Show a dot rail on the right edge to jump between user messages"
      >
        <SettingsRow label={chatOutlineEnabled ? 'Enabled' : 'Disabled'}>
          <Switch
            checked={chatOutlineEnabled}
            onCheckedChange={(v) => {
              setChatOutlineEnabled(!!v)
              toast.success(v ? 'Chat outline enabled' : 'Chat outline disabled')
            }}
          />
        </SettingsRow>
      </SettingsCard>
    </div>
  )
}

function ThemeSwatch({ swatch }: { swatch: Theme['swatch'] }) {
  return (
    <svg
      aria-hidden="true"
      className="shrink-0 overflow-hidden rounded-md border border-[var(--line)]"
      height={22}
      viewBox="0 0 28 16"
      width={28}
    >
      <rect fill={swatch[0]} height="16" width="28" />
      <rect fill={swatch[1]} height="16" width="4" />
      <rect fill={swatch[2]} height="6" rx="1.5" width="10" x="7" y="5" />
    </svg>
  )
}