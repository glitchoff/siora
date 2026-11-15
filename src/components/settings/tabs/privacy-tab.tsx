import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckIcon,
  ImageIcon,
  LinkIcon,
  Loader2Icon,
  LockIcon,
  UploadIcon,
  UserIcon,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { useUser, useUserStore, updateUserImage, type User } from '#/lib/use-user'
import {
  clearLocalAvatar,
  isAcceptableAvatarUrl,
  readAvatarSettings,
  writeAvatarSettings,
  writeLocalAvatar,
  type AvatarMode,
} from '#/lib/avatar-storage'
import { GummyBearAvatar } from '#/components/chat/gummy-bear-avatar'
import { SettingsHeader, SettingsCard } from '#/components/settings/settings-ui'

/** 64px circle: big enough to judge a photo, small enough to sit in a row. */
const PREVIEW_CLASS = 'size-16 shrink-0 overflow-hidden rounded-full bg-muted'

const OPTIONS: { mode: AvatarMode; label: string; description: string; icon: React.ElementType }[] = [
  {
    mode: 'default',
    label: 'Default',
    description: 'The face we generated for your account.',
    icon: UserIcon,
  },
  {
    mode: 'url',
    label: 'Image URL',
    description: 'Any public http(s) link. Works on every device you sign in on.',
    icon: LinkIcon,
  },
  {
    mode: 'local',
    label: 'From this device',
    description: 'Stored only in this browser. Never uploaded.',
    icon: UploadIcon,
  },
  {
    mode: 'gummy',
    label: 'Hide my photo',
    description: 'Shows a gummy bear instead of your photo.',
    icon: ImageIcon,
  },
]

function isDicebear(url: string | null | undefined) {
  return !!url && url.includes('dicebear.com')
}

/**
 * The account's own default avatar — the DiceBear initial face the header and
 * sidebar already fall back to. The seed has to match theirs for the preview to
 * be the same face the product shows, hence the same `${name}-${id}` shape.
 */
function useDefaultAvatarUrl(user: User | null) {
  const seed = user?.id ?? user?.email ?? 'guest'
  return useMemo(
    () =>
      `https://api.dicebear.com/10.x/initial-face/svg?seed=${encodeURIComponent(
        `${user?.name ?? user?.email ?? 'guest'}-${seed}`,
      )}`,
    [user?.name, user?.email, seed],
  )
}

/**
 * What the header will actually show. Reads the same store fields the header
 * reads, so the preview cannot disagree with the result — that was the whole
 * point of moving the override into the store.
 */
function AvatarPreview({ fallbackSrc, initial }: { fallbackSrc: string; initial: string }) {
  const avatarMode = useUserStore((s) => s.avatarMode)
  const avatarUrl = useUserStore((s) => s.avatarUrl)
  const avatarBlobUrl = useUserStore((s) => s.avatarBlobUrl)
  const [broken, setBroken] = useState(false)
  const [dicebearBroken, setDicebearBroken] = useState(false)

  /* A new source deserves a fresh attempt, same as the header. */
  useEffect(() => {
    setBroken(false)
    setDicebearBroken(false)
  }, [avatarMode, avatarUrl, avatarBlobUrl])

  if (avatarMode === 'gummy') {
    return (
      <span className={cn(PREVIEW_CLASS, 'flex items-center justify-center text-foreground/70')}>
        <GummyBearAvatar className="size-10" />
      </span>
    )
  }

  const override =
    avatarMode === 'local' ? avatarBlobUrl : avatarMode === 'url' ? avatarUrl : null

  return (
    <span className={PREVIEW_CLASS}>
      {override && !broken ? (
        <img
          src={override}
          alt=""
          className="size-full object-cover"
          onError={() => setBroken(true)}
        />
      ) : !dicebearBroken ? (
        <img
          src={fallbackSrc}
          alt=""
          className="size-full object-cover"
          onError={() => setDicebearBroken(true)}
        />
      ) : (
        <span className="flex size-full items-center justify-center bg-[var(--lagoon)]/15 text-lg font-medium text-[var(--lagoon-deep)]">
          {initial}
        </span>
      )}
    </span>
  )
}

/**
 * One choice in the list. The whole row is the control — a radio is a lot of
 * chrome for four options — and the active one carries the same accent rule the
 * settings rail uses, so "selected" reads the same everywhere in this screen.
 */
function AvatarOption({
  active,
  label,
  description,
  icon: Icon,
  onClick,
  children,
}: {
  active: boolean
  label: string
  description: string
  icon: React.ElementType
  onClick: () => void
  children?: React.ReactNode
}) {
  return (
    <div
      className={cn(
        'rounded-lg border transition-colors',
        active ? 'border-foreground/40 bg-muted/50' : 'border-border/60',
      )}
    >
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className="flex w-full items-start gap-2.5 rounded-lg p-3 text-left transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-sm text-foreground">{label}</span>
          <span className="text-xs text-muted-foreground">{description}</span>
        </span>
        {active && <CheckIcon className="mt-0.5 size-4 shrink-0 text-[var(--lagoon-deep)]" />}
      </button>
      {active && children && <div className="px-3 pb-3 pl-9">{children}</div>}
    </div>
  )
}

export function PrivacyTab() {
  const { user, loading } = useUser()
  const defaultAvatarUrl = useDefaultAvatarUrl(user)

  const avatarMode = useUserStore((s) => s.avatarMode)
  const avatarUrl = useUserStore((s) => s.avatarUrl)
  const avatarBlobUrl = useUserStore((s) => s.avatarBlobUrl)
  const setAvatar = useUserStore((s) => s.setAvatar)

  const [urlDraft, setUrlDraft] = useState(() => readAvatarSettings().url ?? '')
  const [savingUrl, setSavingUrl] = useState(false)
  const [savingFile, setSavingFile] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  /* Keep the draft in step when the URL override changes from elsewhere. */
  useEffect(() => {
    if (avatarMode === 'url' && avatarUrl) setUrlDraft(avatarUrl)
  }, [avatarMode, avatarUrl])

  const name = user?.name || user?.email || 'Account'
  const initial = name.trim().charAt(0).toUpperCase() || 'U'

  /** Persist + push to the store in one step, so both always agree. */
  function applyAvatar(mode: AvatarMode, url: string | null, blobUrl: string | null) {
    writeAvatarSettings({ mode, url })
    setAvatar({ mode, url, blobUrl })
  }

  async function chooseDefault() {
    // "Default" means "stop overriding". The server copy is cleared too, so a
    // photo set on another device does not reappear here.
    applyAvatar('default', null, null)
    if (user && !user.anon) {
      const res = await updateUserImage(null)
      if (!res.ok) toast.error(res.error ?? 'Could not clear your saved picture')
    }
    toast.success('Using the default avatar')
  }

  async function saveUrl() {
    const value = urlDraft.trim()
    if (!isAcceptableAvatarUrl(value)) {
      toast.error('Enter a full image URL starting with http:// or https://')
      return
    }

    setSavingUrl(true)
    try {
      // Server first: a local-only success would look saved and then vanish on
      // the next device. On failure nothing changes and the draft stays.
      if (user && !user.anon) {
        const res = await updateUserImage(value)
        if (!res.ok) {
          toast.error(res.error ?? 'Could not save that image URL')
          return
        }
      }
      applyAvatar('url', value, null)
      toast.success('Profile picture updated')
    } finally {
      setSavingUrl(false)
    }
  }

  async function handleFile(file: File) {
    if (!file.type.startsWith('image/')) {
      toast.error('Pick an image file')
      return
    }
    setSavingFile(true)
    try {
      await writeLocalAvatar(file)
      // The old object URL belongs to us: `setAvatar` deliberately does not
      // revoke it, so anything still mounted on it would break mid-render.
      const previous = useUserStore.getState().avatarBlobUrl
      const blobUrl = URL.createObjectURL(file)
      applyAvatar('local', null, blobUrl)
      if (previous) URL.revokeObjectURL(previous)
      toast.success('Profile picture set for this browser')
    } catch {
      toast.error('Could not save that image in this browser')
    } finally {
      setSavingFile(false)
    }
  }

  function chooseGummy() {
    applyAvatar('gummy', null, null)
    if (avatarBlobUrl) URL.revokeObjectURL(avatarBlobUrl)
    if (user && !user.anon) {
      void updateUserImage(null).then((res) => {
        if (!res.ok) toast.error(res.error ?? 'Could not clear your saved picture')
      })
    }
    toast.success('Your photo is hidden')
  }

  async function removeLocal() {
    await clearLocalAvatar()
    applyAvatar('default', null, null)
    if (avatarBlobUrl) URL.revokeObjectURL(avatarBlobUrl)
    toast.success('Local picture removed')
  }

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-20">
        <Loader2Icon className="size-4 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Loading privacy settings</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <SettingsHeader title="Privacy" description="What others see about you, and what stays on your device." />

      <SettingsCard title="Profile picture" description="Choose what people see beside your name">
        <div className="flex items-center gap-4">
          <AvatarPreview fallbackSrc={defaultAvatarUrl} initial={initial} />
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="truncate text-sm text-foreground">{name}</span>
            <span className="text-xs text-muted-foreground">
              {avatarMode === 'gummy'
                ? 'Hidden — a gummy bear is shown instead'
                : avatarMode === 'local'
                  ? 'Set from this device'
                  : avatarMode === 'url'
                    ? 'Set from an image URL'
                    : isDicebear(user?.image)
                      ? 'Default avatar'
                      : user?.image
                        ? 'Using your account image'
                        : 'Default avatar'}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          {OPTIONS.map((option) => {
            if (option.mode === 'default') {
              return (
                <AvatarOption
                  key={option.mode}
                  active={avatarMode === 'default'}
                  label={option.label}
                  description={option.description}
                  icon={option.icon}
                  onClick={() => void chooseDefault()}
                />
              )
            }

            if (option.mode === 'url') {
              return (
                <AvatarOption
                  key={option.mode}
                  active={avatarMode === 'url'}
                  label={option.label}
                  description={option.description}
                  icon={option.icon}
                  // Selecting the row is a preview only; Save commits.
                  onClick={() => setUrlDraft((d) => d)}
                >
                  <form
                    className="flex flex-col gap-2 sm:flex-row"
                    onSubmit={(e) => {
                      e.preventDefault()
                      void saveUrl()
                    }}
                  >
                    <Input
                      value={urlDraft}
                      onChange={(e) => setUrlDraft(e.target.value)}
                      placeholder="https://example.com/me.jpg"
                      inputMode="url"
                      aria-label="Profile picture URL"
                      maxLength={2048}
                      className="h-8 flex-1"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      disabled={savingUrl || !urlDraft.trim()}
                      className="gap-1.5"
                    >
                      {savingUrl ? (
                        <Loader2Icon className="size-3.5 animate-spin" />
                      ) : (
                        <CheckIcon className="size-3.5" />
                      )}
                      Save
                    </Button>
                  </form>
                </AvatarOption>
              )
            }

            if (option.mode === 'local') {
              return (
                <AvatarOption
                  key={option.mode}
                  active={avatarMode === 'local'}
                  label={option.label}
                  description={option.description}
                  icon={option.icon}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={savingFile}
                      onClick={() => fileInputRef.current?.click()}
                      className="gap-1.5"
                    >
                      {savingFile ? (
                        <Loader2Icon className="size-3.5 animate-spin" />
                      ) : (
                        <UploadIcon className="size-3.5" />
                      )}
                      {avatarMode === 'local' ? 'Replace image' : 'Choose image'}
                    </Button>
                    {avatarMode === 'local' && (
                      <button
                        type="button"
                        onClick={() => void removeLocal()}
                        className="text-xs text-muted-foreground transition-colors hover:text-foreground"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </AvatarOption>
              )
            }

            return (
              <AvatarOption
                key={option.mode}
                active={avatarMode === 'gummy'}
                label={option.label}
                description={option.description}
                icon={option.icon}
                onClick={chooseGummy}
              />
            )
          })}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (file) void handleFile(file)
          }}
        />

        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <LockIcon className="mt-px size-3.5 shrink-0" />
          Pictures chosen from this device stay in this browser. Only an image URL is saved to your
          account.
        </p>
      </SettingsCard>
    </div>
  )
}
