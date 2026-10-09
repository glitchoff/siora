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
      <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
      {description && (
        <p className="mt-1 text-xs text-muted-foreground">{description}</p>
      )}
    </div>
  )
}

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
    <div
      className={cn(
        'flex flex-col gap-4 rounded-2xl border border-[var(--line)]/40 bg-[var(--surface)]/65 p-4 sm:p-5',
        className,
      )}
    >
      {(title || description) && (
        <div>
          {title && (
            <h3 className="flex items-center gap-1.5 text-sm font-semibold">{title}</h3>
          )}
          {description && (
            <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
          )}
        </div>
      )}
      <div className={contentClassName ?? 'flex flex-col gap-4'}>{children}</div>
    </div>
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
          {label && (
            <span className="truncate text-xs font-medium text-muted-foreground">
              {label}
            </span>
          )}
        </div>
      )}
      {children}
    </div>
  )
}