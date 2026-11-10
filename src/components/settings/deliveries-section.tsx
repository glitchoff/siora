/**
 * Deliveries settings — where a finished run goes.
 *
 * Every channel is BYOK: the user supplies their own bot token or webhook URL.
 * It is verified before it is stored, stored encrypted, and never returned — the
 * UI only learns whether a channel is connected.
 *
 * Rendered as its own section inside the "Your models" tab: both are
 * user-supplied credentials, and splitting them across two tabs made people
 * hunt for the same idea in two places.
 */
import { useCallback, useEffect, useState } from 'react'
import {
  CheckIcon,
  ExternalLinkIcon,
  Loader2Icon,
  PlusIcon,
  SendIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { channelMeta, type ChannelId } from '#/lib/delivery/channel-meta.ts'

/**
 * Telegram: token, then "Find my chat".
 *
 * The chat id is the one field nobody can be expected to know. The user pastes
 * what BotFather gave them, sends their bot any message, and presses Find — the
 * id is read from the bot's own updates. If they would rather paste it
 * themselves, the plain field is still there under "Enter it myself".
 */
function TelegramConnect({
  values,
  setValues,
  onConnected,
}: {
  values: Record<string, string>
  setValues: (v: Record<string, string>) => void
  onConnected: () => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const [found, setFound] = useState<{ chatId: string; name: string } | null>(null)
  const [manual, setManual] = useState(false)

  const find = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/user/channels/telegram-chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ botToken: values.botToken ?? '' }),
      })
      const data = (await res.json()) as { chatId?: string; name?: string; error?: string }
      if (!res.ok || !data.chatId) throw new Error(data.error ?? 'Could not find your chat')
      setFound({ chatId: data.chatId, name: data.name ?? 'your chat' })
      setValues({ ...values, chatId: data.chatId })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not find your chat')
    } finally {
      setBusy(false)
    }
  }

  const connect = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/user/channels', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel: 'telegram', ...values }),
      })
      const data = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Could not connect')
      toast.success('Telegram connected')
      setFound(null)
      setValues({})
      await onConnected()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not connect')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-3 rounded-lg bg-muted/40 p-3">
      <div className="flex flex-col gap-1">
        <label htmlFor="tg-token" className="text-xs text-muted-foreground">
          From BotFather
        </label>
        <Input
          id="tg-token"
          value={values.botToken ?? ''}
          onChange={e => {
            setValues({ ...values, botToken: e.target.value })
            setFound(null)
          }}
          placeholder="Paste here"
          type="password"
          autoComplete="off"
        />
        <a
          href="https://core.telegram.org/bots#how-do-i-create-a-bot"
          target="_blank"
          rel="noreferrer noopener"
          className="mt-0.5 inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          Make a bot with BotFather <ExternalLinkIcon className="size-3" />
        </a>
      </div>

      {!found ? (
        <div className="flex flex-col gap-1.5">
          <Button
            type="button"
            size="sm"
            disabled={busy || !(values.botToken ?? '').trim()}
            onClick={() => void find()}
            className="w-fit"
          >
            {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
            Find my chat
          </Button>
          <p className="text-xs text-muted-foreground">
            Send your bot any message in Telegram first, then press Find
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-foreground">Found: {found.name}</p>
          <Button type="button" size="sm" disabled={busy} onClick={() => void connect()} className="w-fit">
            {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
            Connect
          </Button>
        </div>
      )}

      {!found && !manual && (
        <button
          type="button"
          onClick={() => setManual(true)}
          className="w-fit text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          Enter it myself
        </button>
      )}

      {manual && !found && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="tg-chat" className="text-xs text-muted-foreground">
              Your chat
            </label>
            <Input
              id="tg-chat"
              value={values.chatId ?? ''}
              onChange={e => setValues({ ...values, chatId: e.target.value })}
              placeholder="Paste your chat id"
              autoComplete="off"
            />
          </div>
          <Button
            type="button"
            size="sm"
            disabled={busy || !(values.botToken ?? '').trim() || !(values.chatId ?? '').trim()}
            onClick={() => void connect()}
            className="w-fit"
          >
            {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
            Connect
          </Button>
        </div>
      )}
    </div>
  )
}

export function DeliveriesSection() {
  const [connected, setConnected] = useState<ChannelId[]>([])
  const [active, setActive] = useState<ChannelId | null>(null)
  const [loading, setLoading] = useState(true)
  const refresh = useCallback(async () => {
    const res = await fetch('/api/user/channels')
    const data = (res.ok ? await res.json() : { connected: [] }) as { connected?: ChannelId[] }
    setConnected(data.connected ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2Icon className="size-4 animate-spin" /> Loading deliveries…
      </div>
    )
  }

  return (
    <ul className="flex flex-col divide-y divide-border/50">
      {channelMeta.map(def => (
        <ChannelRow
          key={def.id}
          id={def.id}
          name={def.name}
          blurb={def.blurb}
          helpUrl={def.helpUrl}
          fields={def.fields}
          isConnected={connected.includes(def.id)}
          expanded={active === def.id}
          onToggle={() => setActive(a => (a === def.id ? null : def.id))}
          onChanged={refresh}
        />
      ))}
    </ul>
  )
}

function ChannelRow({
  id,
  name,
  blurb,
  helpUrl,
  fields,
  isConnected,
  expanded,
  onToggle,
  onChanged,
}: {
  id: ChannelId
  name: string
  blurb: string
  helpUrl?: string
  fields: { key: string; label: string; placeholder: string; secret: boolean }[]
  isConnected: boolean
  expanded: boolean
  onToggle: () => void
  onChanged: () => Promise<void>
}) {
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/user/channels', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel: id, ...values }),
      })
      const data = (await res.json()) as { error?: string }
      if (!res.ok) throw new Error(data.error ?? 'Could not connect')
      setValues({})
      toast.success(`${name} connected`)
      await onChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not connect')
    } finally {
      setBusy(false)
    }
  }

  const sendTest = async () => {
    setBusy(true)
    try {
      const res = await fetch(`/api/user/channels?test=1`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ channel: id }),
      })
      const data = (await res.json()) as { error?: string; message?: string }
      if (!res.ok) throw new Error(data.error ?? 'Test failed')
      toast.success(data.message ?? 'Test delivered')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Test failed')
    } finally {
      setBusy(false)
    }
  }

  const disconnect = async () => {
    setBusy(true)
    try {
      const res = await fetch(`/api/user/channels?channel=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      })
      if (!res.ok) throw new Error('Could not disconnect')
      toast.success(`${name} disconnected`)
      await onChanged()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not disconnect')
    } finally {
      setBusy(false)
    }
  }

  const canSubmit = fields.every(f => (values[f.key] ?? '').trim().length > 0)

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm text-foreground">{name}</span>
            {isConnected && (
              <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                <CheckIcon className="size-3" /> connected
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">{blurb}</p>
        </div>
        {isConnected ? (
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-11 text-muted-foreground hover:text-foreground md:size-8"
              disabled={busy}
              onClick={() => void sendTest()}
              aria-label={`Send a test to ${name}`}
            >
              {busy ? (
                <Loader2Icon className="size-4 animate-spin" />
              ) : (
                <SendIcon className="size-4" />
              )}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="size-11 text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:size-8"
              disabled={busy}
              onClick={() => void disconnect()}
              aria-label={`Disconnect ${name}`}
            >
              <Trash2Icon className="size-4" />
            </Button>
          </div>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onToggle}
            className="shrink-0 text-xs"
          >
            <PlusIcon className="size-3.5" /> Connect
          </Button>
        )}
      </div>

      {expanded && !isConnected && id === 'telegram' && (
        <TelegramConnect values={values} setValues={setValues} onConnected={onChanged} />
      )}

      {expanded && !isConnected && id !== 'telegram' && (
        <div className="mt-3 flex flex-col gap-2 rounded-lg bg-muted/40 p-3">
          {fields.map(f => (
            <div key={f.key} className="flex flex-col gap-1">
              <label htmlFor={`${id}-${f.key}`} className="text-xs text-muted-foreground">
                {f.label}
              </label>
              <Input
                id={`${id}-${f.key}`}
                value={values[f.key] ?? ''}
                onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))}
                placeholder={f.placeholder}
                type={f.secret ? 'password' : 'text'}
                autoComplete="off"
              />
            </div>
          ))}
          <div className="flex items-center gap-2">
            <Button type="button" size="sm" disabled={busy || !canSubmit} onClick={() => void submit()}>
              {busy ? <Loader2Icon className="size-3.5 animate-spin" /> : null}
              Connect
            </Button>
            {helpUrl && (
              <a
                href={helpUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
              >
                Where to find it <ExternalLinkIcon className="size-3" />
              </a>
            )}
          </div>
        </div>
      )}
    </li>
  )
}
