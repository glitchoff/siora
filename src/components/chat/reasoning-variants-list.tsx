"use client"

import { cn } from '#/lib/utils'
import type { SioraModelVariant } from '#/lib/ai/model'

export function ReasoningVariantsList({
  variants,
  currentVariantId,
  onSelect,
}: {
  variants: SioraModelVariant[]
  currentVariantId: string
  onSelect: (id: string) => void
}) {
  if (variants.length === 0) return null

  return (
    <div role="listbox" aria-label="Reasoning level" className="space-y-0.5">
      {variants.map((variant) => {
        const isSelected = variant.id === currentVariantId
        return (
          <button
            key={variant.id}
            type="button"
            role="option"
            aria-selected={isSelected}
            onClick={() => onSelect(variant.id)}
            title={variant.description}
            className={cn(
              'flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-sm transition-all cursor-pointer group',
              isSelected
                ? 'bg-primary/10 text-primary font-medium'
                : 'text-muted-foreground hover:text-foreground hover:bg-muted/50',
            )}
          >
            <span className="flex flex-col min-w-0">
              <span className="text-[13px] font-semibold leading-tight">{variant.label}</span>
              {variant.description && (
                <span className="text-[11px] leading-tight text-muted-foreground/70">
                  {variant.description}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}