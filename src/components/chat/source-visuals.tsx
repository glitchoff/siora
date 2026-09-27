import type React from 'react'
import {
  Globe,
  GraduationCap,
  Terminal,
  Clapperboard,
  Trophy,
  FlaskConical,
} from 'lucide-react'
import type { Source } from '#/lib/tools/group-config'

export function CryptoIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v12M9 8h4.5a2.5 2.5 0 0 1 0 5H9M9 13h5.5a2.5 2.5 0 0 1 0 5H9" />
    </svg>
  )
}

export const sourceIcons: Record<Source, React.ComponentType<{ className?: string }>> = {
  web: Globe,
  code: Terminal,
  academic: GraduationCap,
  entertainment: Clapperboard,
  sports: Trophy,
  sandbox: FlaskConical,
  crypto: CryptoIcon as React.ComponentType<{ className?: string }>,
}

// siora-ai has no brand/success/info/warning tokens (only the base palette),
// so source accents use the neutral foreground colour.
export const sourceIconColors: Record<Source, string> = {
  web: 'text-foreground',
  code: 'text-foreground',
  academic: 'text-foreground',
  entertainment: 'text-foreground',
  sports: 'text-foreground',
  sandbox: 'text-foreground',
  crypto: 'text-foreground',
}

export const sourceBadgeColors: Record<Source, string> = {
  web: 'border-border/20 bg-muted/20 text-foreground',
  code: 'border-border/20 bg-muted/20 text-foreground',
  academic: 'border-border/20 bg-muted/20 text-foreground',
  entertainment: 'border-border/20 bg-muted/20 text-foreground',
  sports: 'border-border/20 bg-muted/20 text-foreground',
  sandbox: 'border-border/20 bg-muted/20 text-foreground',
  crypto: 'border-border/20 bg-muted/20 text-foreground',
}