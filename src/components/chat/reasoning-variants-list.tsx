"use client"

import { cn } from '#/lib/utils'
import type { SioraModelVariant } from '#/lib/ai/model'

/**
 * Reasoning levels for the selected model. Rows match the tools menu: one
 * height, one icon-free label column, and the active level marked by a left
 * hairline plus one surface step.
 */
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
    <div role="listbox" aria-label="Reasoning level" className="flex flex-col gap-0.5 p-1">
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
              'relative flex w-full cursor-pointer flex-col items-start rounded-md px-2 py-2 text-left transition-colors duration-150',
              isSelected ? 'bg-muted text-foreground' : 'text-foreground hover:bg-muted/60',
            )}
          >
            {isSelected ? (
              <span
                aria-hidden
                className="absolute inset-y-1 left-0 w-0.5 rounded-full bg-primary"
              />
            ) : null}
            <span className="text-[13px] font-medium leading-tight">{variant.label}</span>
            {variant.description ? (
              <span className="text-xs leading-snug text-muted-foreground">
                {variant.description}
              </span>
            ) : null}
          </button>
        )
      })}
    </div>
  )
}
