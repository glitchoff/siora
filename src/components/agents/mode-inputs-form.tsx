import { useState } from 'react'
import { Check, Sparkles } from 'lucide-react'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Textarea } from '#/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { cn } from '#/lib/utils'
import { AUTO_COUNTRY } from '#/lib/modes/countries'
import type { ModeInputSpec } from '#/lib/modes/types'

/**
 * Renders an agent's `capabilities.inputs` as a real form.
 *
 * Shared by the agent page and the schedule editor so a newspaper configured
 * in one place looks and behaves the same in the other. Handles the four
 * `kind`s; anything a spec does not declare falls back to what every existing
 * agent already had (`select` when `options` is set, otherwise `text`), so no
 * other agent's form changes.
 */

export type InputValues = Record<string, string>

/** The effective widget for a spec. */
function kindOf(spec: ModeInputSpec): NonNullable<ModeInputSpec['kind']> {
  if (spec.kind) return spec.kind
  return spec.options && spec.options.length > 0 ? 'select' : 'text'
}

/** Split a stored comma-separated multi value into its parts. */
export function multiValues(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

/**
 * The value a spec should be submitted with when the user has not touched it.
 * A select always yields its first option (the existing contract); a multi
 * yields nothing, because an untouched multi means "no preference".
 */
export function defaultValueFor(spec: ModeInputSpec): string {
  const kind = kindOf(spec)
  if (kind === 'select') {
    if (spec.autoDetect) return AUTO_COUNTRY
    return spec.options?.[0] ?? ''
  }
  return ''
}

/** Fill in defaults for specs the user left alone. */
export function withDefaults(specs: ModeInputSpec[], values: InputValues): InputValues {
  const out: InputValues = {}
  for (const spec of specs) {
    const v = (values[spec.key] ?? '').trim()
    out[spec.key] = v || defaultValueFor(spec)
  }
  return out
}

/** The required specs still empty. */
export function missingRequired(specs: ModeInputSpec[], values: InputValues): ModeInputSpec[] {
  return specs.filter((s) => s.required && !(values[s.key] ?? '').trim())
}

interface ModeInputsFormProps {
  specs: ModeInputSpec[]
  values: InputValues
  onChange: (values: InputValues) => void
  /** Detected country code, offered as the auto option's real value. */
  detectedCountry?: string
  className?: string
}

export function ModeInputsForm({
  specs,
  values,
  onChange,
  detectedCountry,
  className,
}: ModeInputsFormProps) {
  if (specs.length === 0) return null
  const set = (key: string, value: string) => onChange({ ...values, [key]: value })

  return (
    <div className={cn('space-y-4', className)}>
      {specs.map((spec) => {
        const id = `input-${spec.key}`
        const kind = kindOf(spec)
        return (
          <div key={spec.key}>
            <Label htmlFor={id} className="text-sm font-medium">
              {spec.label}
              {spec.required ? <span className="text-destructive"> *</span> : null}
            </Label>
            {spec.description ? (
              <p className="mt-0.5 mb-1.5 text-xs leading-relaxed text-muted-foreground">
                {spec.description}
              </p>
            ) : (
              <div className="mb-1.5" />
            )}

            {kind === 'textarea' ? (
              <Textarea
                id={id}
                className="min-h-24 resize-y"
                placeholder={spec.description}
                value={values[spec.key] ?? ''}
                onChange={(e) => set(spec.key, e.target.value)}
              />
            ) : kind === 'multi' ? (
              <MultiSelect
                spec={spec}
                value={values[spec.key] ?? ''}
                onChange={(v) => set(spec.key, v)}
              />
            ) : kind === 'select' ? (
              <Select
                value={values[spec.key] || defaultValueFor(spec)}
                onValueChange={(v) => set(spec.key, v ?? '')}
              >
                <SelectTrigger id={id} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {spec.autoDetect && (
                    <SelectItem value={AUTO_COUNTRY}>
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="size-3.5 text-muted-foreground" aria-hidden />
                        Detect automatically
                        {detectedCountry ? (
                          <span className="text-muted-foreground">({detectedCountry})</span>
                        ) : null}
                      </span>
                    </SelectItem>
                  )}
                  {(spec.options ?? []).map((o) => (
                    <SelectItem key={o} value={o}>
                      {o}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <Input
                id={id}
                placeholder={spec.description}
                value={values[spec.key] ?? ''}
                onChange={(e) => set(spec.key, e.target.value)}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Toggle chips for a `multi` spec.
 *
 * Chips rather than a checkbox list because beats are a *set you compose*, and
 * the selected order is meaningful — it becomes the section order. Chips show
 * selection with a check, and the count is visible so "six is a full paper"
 * has something to refer to.
 */
function MultiSelect({
  spec,
  value,
  onChange,
}: {
  spec: ModeInputSpec
  value: string
  onChange: (v: string) => void
}) {
  const selected = multiValues(value)
  // Options the spec declares, plus anything already stored that it does not —
  // so a schedule saved with a since-removed beat still shows it.
  const options = [...new Set([...(spec.options ?? []), ...selected])]
  const [announce, setAnnounce] = useState('')

  const toggle = (option: string) => {
    const next = selected.includes(option)
      ? selected.filter((s) => s !== option)
      : [...selected, option]
    onChange(next.join(', '))
    setAnnounce(`${option} ${selected.includes(option) ? 'removed' : 'added'}. ${next.length} selected.`)
  }

  return (
    <div>
      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="sr-only">{spec.label}</legend>
        {options.map((option) => {
          const on = selected.includes(option)
          return (
            <button
              key={option}
              type="button"
              onClick={() => toggle(option)}
              aria-pressed={on}
              className={cn(
                'tap-44 inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors sm:h-8',
                on
                  ? 'border-primary/50 bg-primary/15 text-foreground'
                  : 'border-border/70 bg-muted/40 text-muted-foreground hover:border-border hover:text-foreground',
              )}
            >
              {on ? <Check className="size-3" aria-hidden /> : null}
              {option}
            </button>
          )
        })}
      </fieldset>
      <p className="mt-1.5 text-xs text-muted-foreground" aria-live="polite">
        {announce ||
          (selected.length > 0
            ? `${selected.length} selected${selected.length >= 6 ? ' — that is a full paper' : ''}`
            : 'None selected')}
      </p>
    </div>
  )
}
