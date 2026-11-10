/**
 * Model picker for the composer.
 *
 * The catalog is a static client-side list, so this reads it directly and
 * writes the choice to the chat store — no server round-trip, and the pick
 * survives a reload (the store rehydrates it after mount).
 */
import { CheckIcon, ChevronDownIcon, KeyRoundIcon, LockIcon } from 'lucide-react'
import { Button } from '#/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu'
import { getModelBySlug, publicModels, DEFAULT_MODEL_SLUG } from '#/lib/ai/model.ts'
import { canAccess } from '#/lib/ai/pricing.ts'
import { useCanUseProModels } from '#/lib/use-user'
import { useByokModels } from '#/lib/use-byok-models'
import { useChatStore } from '#/lib/stores/chat'

function formatPrice(value: number): string {
  // Keep small rates readable: $0.014, not $0.01.
  return `$${value < 1 ? value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '.0') : value.toFixed(2)}`
}

export function ModelPicker() {
  const selectedSlug = useChatStore(s => s.selectedModelSlug)
  const setSelectedModel = useChatStore(s => s.setSelectedModel)
  const byokModels = useByokModels()
  const allModels = [...byokModels, ...publicModels]
  const selected =
    allModels.find(m => m.value === selectedSlug) ??
    getModelBySlug(DEFAULT_MODEL_SLUG) ??
    publicModels[0]
  // Same rule the server applies in `getUserTier`: a subscription or any
  // positive balance. Showing Pro models as locked to someone who has the
  // credits to run them would be a lie.
  const canUsePro = useCanUseProModels()

  if (!selected) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="aui-model-picker h-7 min-w-0 gap-1.5 rounded-full px-2 text-[13px] font-normal text-muted-foreground hover:bg-accent/50 hover:text-foreground"
          />
        }
      >
        <img
          src="/logos/providers/deepseek.svg"
          alt=""
          aria-hidden
          className="size-3.5 shrink-0"
        />
        <span className="max-w-[9rem] truncate">{selected.label}</span>
        <ChevronDownIcon size={13} className="shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        {/* Base UI's GroupLabel requires a Group ancestor. */}
        <DropdownMenuGroup>
          <DropdownMenuLabel>Model</DropdownMenuLabel>
          {allModels.map(model => {
          const active = model.value === selected.value
          // A BYOK model is never locked: the user's own key pays for it.
          const locked =
            !model.value.startsWith('byok:') &&
            !canAccess(model.tier, canUsePro ? 'pro' : 'free')
          return (
            <DropdownMenuItem
              key={model.value}
              disabled={locked}
              onClick={() => {
                if (!locked) setSelectedModel(model.value)
              }}
              className="flex-col items-start gap-1 py-2"
            >
              <div className="flex w-full items-center gap-2">
                <img
                  src={`/logos/providers/${model.providerId === 'cloudflare-workers-ai' ? 'cloudflare' : model.providerId}.svg`}
                  alt=""
                  aria-hidden
                  className="size-4 shrink-0"
                  onError={e => {
                    e.currentTarget.style.visibility = 'hidden'
                  }}
                />
                <span className="flex-1 truncate font-medium">{model.label}</span>
                {model.value.startsWith('byok:') && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[var(--lagoon)]/20 bg-[var(--lagoon)]/10 px-1 py-0.5 text-[9px] font-semibold tracking-wide text-[var(--lagoon-deep)] uppercase">
                    <KeyRoundIcon size={9} />
                    Your key
                  </span>
                )}
                {active ? <CheckIcon size={14} className="shrink-0" /> : null}
                {locked ? <LockIcon size={13} className="shrink-0 opacity-60" /> : null}
              </div>
              <p className="text-[12px] leading-snug text-muted-foreground">
                {model.description}
              </p>
              <p className="font-mono text-[11px] text-muted-foreground/80">
                {formatPrice(model.pricing.input)}/M in ·{' '}
                {formatPrice(model.pricing.output)}/M out
                {model.pricing.cachedInput
                  ? ` · ${formatPrice(model.pricing.cachedInput)}/M cached`
                  : ''}
                {model.value.startsWith('byok:') ? ' · your key' : ''}
              </p>
            </DropdownMenuItem>
          )
        })}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <p className="px-2 py-1.5 text-[11px] text-muted-foreground">
          {selected.defaults.contextWindow.toLocaleString()} token context
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
