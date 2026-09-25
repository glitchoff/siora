import { Moon, Sun } from 'lucide-react'
import { useTheme } from '#/components/theme-provider'
import { Button } from '#/components/ui/button'

export function ThemeToggle() {
  const { mode, toggleMode } = useTheme()

  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label="Toggle theme mode"
      onClick={toggleMode}
      className="rounded-full text-muted-foreground hover:text-foreground"
    >
      {mode === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </Button>
  )
}