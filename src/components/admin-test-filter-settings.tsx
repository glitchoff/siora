/**
 * Test-account filter settings — a small sheet reachable from the admin sidebar.
 *
 * UI-only. Adding an email hides that account's rows from the admin tables; it
 * does not change anything the server returns or counts. See
 * `src/lib/admin-test-filter.ts`.
 */
import { useState } from 'react'
import { EyeOffIcon, PlusIcon, XIcon } from 'lucide-react'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet'
import { Switch } from '#/components/ui/switch'
import { useTestFilter } from '#/lib/admin-test-filter'

export function TestFilterSettings() {
  const enabled = useTestFilter((s) => s.enabled)
  const accounts = useTestFilter((s) => s.accounts)
  const toggle = useTestFilter((s) => s.toggle)
  const add = useTestFilter((s) => s.add)
  const remove = useTestFilter((s) => s.remove)

  const [draft, setDraft] = useState('')

  const submit = () => {
    if (!draft.trim()) return
    add(draft)
    setDraft('')
  }

  return (
    <Sheet>
      <SheetTrigger
        render={
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          />
        }
      >
        <EyeOffIcon className="size-3.5" />
        <span className="group-data-[collapsible=icon]:hidden">
          Test accounts
        </span>
        {enabled && accounts.length > 0 ? (
          <span className="ml-auto rounded-full bg-[var(--lagoon)]/15 px-1.5 text-[10px] tabular-nums group-data-[collapsible=icon]:hidden">
            {accounts.length}
          </span>
        ) : null}
      </SheetTrigger>

      <SheetContent className="w-full sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Test accounts</SheetTitle>
          <SheetDescription>
            Hidden from admin tables only. Counters and charts still include
            them.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-6">
          <label className="flex items-center justify-between gap-4">
            <span className="text-sm">
              Hide these accounts
              <span className="block text-xs text-muted-foreground">
                Applies to every admin table.
              </span>
            </span>
            <Switch checked={enabled} onCheckedChange={toggle} />
          </label>

          <div className="space-y-2">
            <div className="flex gap-2">
              <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submit()
                }}
                placeholder="you@example.com"
                type="email"
                autoComplete="off"
              />
              <Button type="button" size="sm" onClick={submit} disabled={!draft.trim()}>
                <PlusIcon className="size-4" />
              </Button>
            </div>

            {accounts.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No accounts added yet.
              </p>
            ) : (
              <ul className="space-y-1">
                {accounts.map((email) => (
                  <li
                    key={email}
                    className="flex items-center gap-2 rounded-lg border border-[var(--line)] px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate">{email}</span>
                    <button
                      type="button"
                      onClick={() => remove(email)}
                      aria-label={`Remove ${email}`}
                      className="ml-auto shrink-0 text-muted-foreground hover:text-foreground"
                    >
                      <XIcon className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  )
}
