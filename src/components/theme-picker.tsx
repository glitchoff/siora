import { useState } from 'react'
import { Check, Palette } from 'lucide-react'
import { THEMES, useTheme } from '#/components/theme-provider'
import { Button } from '#/components/ui/button'

export function ThemePicker() {
  const { theme, setTheme } = useTheme()
  const [open, setOpen] = useState(false)

  return (
    <div className="relative">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Choose theme"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="rounded-full text-muted-foreground hover:text-foreground"
      >
        <Palette className="size-4" />
      </Button>

      {open ? (
        <>
          <button
            type="button"
            aria-label="Close theme picker"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => setOpen(false)}
          />
          <div className="absolute right-0 z-50 mt-2 w-44 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-1.5 shadow-xl backdrop-blur-xl">
            {THEMES.map((option) => {
              const active = theme === option.name
              return (
                <button
                  key={option.name}
                  type="button"
                  onClick={() => {
                    setTheme(option.name)
                    setOpen(false)
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm text-muted-foreground transition-colors hover:bg-[var(--link-bg-hover)] hover:text-foreground"
                >
                  <span
                    className="size-5 shrink-0 rounded-full border border-[var(--line)]"
                    style={{ background: option.swatch }}
                  />
                  <span className="flex-1">{option.label}</span>
                  {active ? <Check className="size-4 text-[var(--lagoon-deep)]" /> : null}
                </button>
              )
            })}
          </div>
        </>
      ) : null}
    </div>
  )
}