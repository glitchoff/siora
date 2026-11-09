import type { ReactNode } from 'react'
import { cn } from 'cn'

export function SettingsHeader({
  title,
  description,
}: {
  title: string
  description?: string
}) {
  return (
    <div>
      <h2 className="text-lg font-medium tracking-tight text-foreground">{title}</h2>
      {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
    </div>
  )
}

/**
 * One grouping per setting. Quiet by construction: a muted block on the pane,
 * no border and no shadow, so nesting a row or another muted block inside it
 * never reads as a card in a card. Callers should not add borders inside.
 */
export function SettingsCard({
  title,
  description,
  children,
  className,
  contentClassName,
}: {
  title?: ReactNode
  description?: ReactNode
  children: ReactNode
  className?: string
  contentClassName?: string
}) {
  return (
    <section className={cn('flex flex-col gap-4 rounded-[10px] bg-muted/30 p-5', className)}>
      {(title || description) && (
        <div>
          {title && (
            <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">{title}</h3>
          )}
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
      )}
      <div className={contentClassName ?? 'flex flex-col gap-4'}>{children}</div>
    </section>
  )
}

export function SettingsRow({
  icon: Icon,
  label,
  children,
  className,
}: {
  icon?: React.ElementType
  label?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      {(label || Icon) && (
        <div className="flex min-w-0 items-center gap-2">
          {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" />}
          {label && <span className="truncate text-sm text-foreground">{label}</span>}
        </div>
      )}
      {children}
    </div>
  )
}
