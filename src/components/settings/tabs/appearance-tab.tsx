import { useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { useTheme, THEMES, type Theme } from '#/components/theme-provider'
import { Switch } from '#/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '#/components/ui/select'
import { useSettingsStore, applyFontSize, type FontSize } from '#/lib/stores/settings'
import { BACKGROUNDS, fileToBackgroundBlob, getBackground, type BackgroundId } from '#/lib/backgrounds'
import { clearCustomBackground, readCustomBackground, writeCustomBackground } from '#/lib/background-storage'
import { SettingsHeader, SettingsCard, SettingsRow } from '#/components/settings/settings-ui'

const FONT_SIZES: FontSize[] = ['Small', 'Medium', 'Large', 'Extra Large']

export function AppearanceTab() {
  const { theme, setTheme } = useTheme()
  const fontSize = useSettingsStore((s) => s.fontSize)
  const setFontSize = useSettingsStore((s) => s.setFontSize)
  const chatOutlineEnabled = useSettingsStore((s) => s.chatOutlineEnabled)
  const setChatOutlineEnabled = useSettingsStore((s) => s.setChatOutlineEnabled)
  const background = useSettingsStore((s) => s.background)
  const setBackground = useSettingsStore((s) => s.setBackground)
  const hasCustomBackground = useSettingsStore((s) => s.hasCustomBackground)
  const setHasCustomBackground = useSettingsStore((s) => s.setHasCustomBackground)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [customPreview, setCustomPreview] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // The stored image lives in IndexedDB, so the picker reads it once for its own
  // thumbnail rather than holding the blob in the store.
  useEffect(() => {
    if (!hasCustomBackground) {
      setCustomPreview(null)
      return
    }
    let url: string | null = null
    let cancelled = false
    void readCustomBackground().then((blob) => {
      if (cancelled || !blob) return
      url = URL.createObjectURL(blob)
      setCustomPreview(url)
    })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [hasCustomBackground])

  async function handleFile(file: File) {
    if (!file.type.startsWith('image/')) {
      toast.error('Pick an image file')
      return
    }
    setBusy(true)
    try {
      const blob = await fileToBackgroundBlob(file)
      await writeCustomBackground(blob)
      setHasCustomBackground(true)
      setBackground('custom')
      toast.success('Background set to your image')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save that image')
    } finally {
      setBusy(false)
    }
  }

  async function removeCustom() {
    await clearCustomBackground()
    setHasCustomBackground(false)
    if (background === 'custom') setBackground('none')
    toast.success('Your image removed')
  }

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

      <SettingsCard title="Theme" description="Applied immediately">
        <Select
          value={theme}
          onValueChange={(v) => {
            setTheme(v as Theme['name'])
            toast.success(`Theme updated to ${THEMES.find(t => t.name === v)?.label}`)
          }}
        >
          <SelectTrigger className="w-full max-w-xs">
            <span className="flex items-center gap-2.5">
              <ThemeSwatch swatch={current.swatch} />
              <span>{current.label}</span>
            </span>
          </SelectTrigger>
          <SelectContent>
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

      <SettingsCard title="Font size" description="Applies to chat and settings text">
        <Select
          value={fontSize}
          onValueChange={(v) => {
            setFontSize(v as FontSize)
            toast.success(`Font size set to ${v}`)
          }}
        >
          <SelectTrigger className="w-full max-w-xs">
            <span>{fontSize}</span>
          </SelectTrigger>
          <SelectContent>
            {FONT_SIZES.map(size => (
              <SelectItem key={size} value={size}>{size}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </SettingsCard>

      <SettingsCard
        title="Background"
        description="An image behind the new chat screen"
      >
        <div className="flex flex-wrap gap-2">
          {BACKGROUNDS.map((preset) => {
            const active = preset.id === background
            const isCustom = preset.id === 'custom'
            // The custom tile is an upload button until an image exists.
            const thumb = isCustom ? customPreview : preset.src || null

            return (
              <div key={preset.id} className="group relative">
                <button
                  type="button"
                  onClick={() => {
                    if (isCustom) {
                      if (hasCustomBackground) setBackground('custom')
                      else fileInputRef.current?.click()
                      return
                    }
                    setBackground(preset.id as BackgroundId)
                    toast.success(
                      preset.id === 'none'
                        ? 'Background removed'
                        : `Background set to ${getBackground(preset.id).label}`,
                    )
                  }}
                  aria-pressed={active}
                  disabled={busy && isCustom}
                  className={cn(
                    'flex w-24 flex-col gap-1.5 rounded-lg border p-1.5 text-left transition-colors duration-150 disabled:opacity-60',
                    active
                      ? 'border-foreground/40 bg-muted/50'
                      : 'border-border/60 hover:bg-muted/50',
                  )}
                >
                  <span className="relative flex aspect-[16/10] w-full items-center justify-center overflow-hidden rounded-md bg-muted">
                    {thumb ? (
                      <img src={thumb} alt="" loading="lazy" className="size-full object-cover" />
                    ) : (
                      <span className="text-[11px] text-muted-foreground">
                        {isCustom ? (busy ? 'Saving…' : 'Upload') : 'None'}
                      </span>
                    )}
                  </span>
                  <span className="truncate text-xs text-foreground/85">{preset.label}</span>
                </button>

                {/* Once an image is set, the tile picks it and this replaces it. */}
                {isCustom && hasCustomBackground && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="absolute top-2.5 right-2.5 rounded-md bg-background/80 px-1.5 py-0.5 text-[10px] text-foreground/80 opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    Replace
                  </button>
                )}
              </div>
            )
          })}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void handleFile(file)
          }}
        />

        {hasCustomBackground && (
          <button
            type="button"
            onClick={() => void removeCustom()}
            className="mt-3 text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            Remove your image
          </button>
        )}
      </SettingsCard>

      <SettingsCard
        title={
          <>
            Chat outline
            <span className="text-xs font-normal text-muted-foreground">Beta</span>
          </>
        }
        description="A dot rail on the right edge to jump between your messages"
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