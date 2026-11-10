/**
 * MobilePickerSheet — mobile replacement for the sources badge + model selector.
 *
 * One trigger button that opens a bottom-anchored Dialog with two tabs:
 * "Sources" and "Models". The embedded ModelSelector renders its full picker
 * content in the Models tab; the sources list (plus "coming soon") renders in
 * the Sources tab. Desktop keeps the separate popover/selector controls.
 */
import { useState } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '#/components/ui/dialog'
import { ModelSelector } from '#/components/chat/model-selector'
import { SourcesPanel } from '#/components/chat/chat-tools-popover'
import { useSourceStore } from '#/lib/stores/source'
import { useChatStore } from '#/lib/stores/chat'
import { useHapticMoment } from '#/lib/use-haptics'
import { useUser } from '#/lib/use-user'
import { getPublicModelBySlug } from '#/lib/ai/model'
import { useByokModels } from '#/lib/use-byok-models'
import { cn } from '#/lib/utils'

export function MobilePickerSheet() {
  const [open, setOpen] = useState(false)
  const haptic = useHapticMoment()
  const [tab, setTab] = useState<'sources' | 'models'>('sources')
  const sources = useSourceStore((s) => s.sources)
  const setSources = useSourceStore((s) => s.setSources)
  const selectedModelSlug = useChatStore((s) => s.selectedModelSlug)
  const setSelectedModel = useChatStore((s) => s.setSelectedModel)
  const { user } = useUser()

  // `getPublicModelBySlug` only searches the static catalog, so a BYOK model
  // resolved to undefined and the trigger fell back to the word "Models"
  // instead of naming what is actually selected.
  const byokModels = useByokModels()
  const model =
    getPublicModelBySlug(selectedModelSlug) ??
    byokModels.find((m) => m.value === selectedModelSlug)

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        haptic('impact')
        setOpen(next)
      }}
    >
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Model and sources"
        className="tap-44 flex h-8 shrink-0 cursor-pointer select-none items-center gap-1.5 rounded-lg border border-border bg-muted px-2.5 transition-colors duration-150 hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background"
      >
        <span className="flex size-5 shrink-0 items-center justify-center rounded bg-background/80">
          {model?.providerId ? (
            <img
              src={`/logos/providers/${model.providerId}.svg`}
              alt=""
              className={cn(
                'size-3.5 object-contain',
                ['openai', 'moonshot', 'moonshotai', 'xai'].includes(model.providerId.toLowerCase()) &&
                  'dark:invert',
              )}
              onError={(e) => {
                e.currentTarget.style.display = 'none'
                e.currentTarget.nextElementSibling?.removeAttribute('style')
              }}
            />
          ) : null}
          <SlidersHorizontal
            className="size-3.5 text-muted-foreground"
            style={model?.providerId ? { display: 'none' } : undefined}
          />
        </span>
        <span className="max-w-[7rem] truncate text-[13px] font-medium text-foreground">
          {model?.label ?? 'Model'}
        </span>
        {sources.length > 0 && (
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {sources.length}
          </span>
        )}
      </button>

      <DialogContent
        showCloseButton={false}
        className="left-1/2 top-auto bottom-0 w-full max-w-md -translate-x-1/2 translate-y-0 rounded-b-none rounded-t-2xl h-[78dvh] max-h-[85dvh] flex flex-col gap-0 overflow-hidden bg-popover p-0 ring-0"
      >
        <DialogTitle className="sr-only">Model and sources</DialogTitle>

        {/* Drag handle affordance */}
        <div className="flex shrink-0 justify-center pt-2.5 pb-1">
          <span className="h-1 w-9 rounded-full bg-muted-foreground/25" aria-hidden />
        </div>

        {/* Header: segmented tabs + close */}
        <div className="flex shrink-0 items-center gap-2 px-4 pt-1 pb-3">
          <div className="flex min-w-0 flex-1 gap-1 rounded-full bg-muted p-1">
            {(
              [
                ['sources', 'Sources'],
                ['models', 'Models'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  if (key !== tab) haptic('select')
                  setTab(key)
                }}
                className={cn(
                  'flex-1 truncate rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition-colors cursor-pointer',
                  tab === key
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
                {key === 'sources' && sources.length > 0 && (
                  <span className="ml-1.5 tabular-nums text-[10px] text-primary">{sources.length}</span>
                )}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border/50 bg-muted transition-colors hover:bg-muted/70 active:scale-90"
          >
            <X className="size-4 text-muted-foreground" />
          </button>
        </div>

        {/* Divider */}
        <div className="shrink-0 h-px bg-border/60" />

        {/* Content */}
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {tab === 'sources' ? (
            <div className="flex min-h-0 flex-1 flex-col px-1 pt-2 pb-3">
              <SourcesPanel sources={sources} onChange={setSources} isAnon={!!user?.anon} />
            </div>
          ) : (
            <ModelSelector embedded value={selectedModelSlug} onValueChange={setSelectedModel} />
          )}
        </div>

        {/* Safe-area padding for home-indicator phones */}
        <div className="shrink-0 pb-[env(safe-area-inset-bottom)]" />
      </DialogContent>
    </Dialog>
  )
}
