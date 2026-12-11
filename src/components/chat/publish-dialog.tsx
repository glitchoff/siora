"use client";

/**
 * Publish studio.
 *
 * Publishing is versioned, so "publish" is not a button that fires once — it is
 * a small surface you come back to. This dialog is that surface: it shows every
 * version of the publication, lets you visit or retract each one, and refuses
 * to add a version when the thread has not changed since the last one.
 *
 * Retracting a single version darkens that snapshot only; the slug keeps
 * serving the newest live version. Retracting the publication as a whole is the
 * title bar's job, because it is the destructive one.
 */
import { useCallback, useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  ArchiveRestore,
  Check,
  ExternalLink,
  Globe,
  Link2,
  Loader2,
  Lock,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog";
import { Button } from "#/components/ui/button";
import { toast } from "sonner";

export interface PublishMessage {
  id: string;
  role: string;
  text: string;
}

export interface StudioVersion {
  version: number;
  createdAt: string;
  retractedAt: string | null;
  messageCount: number;
  title: string;
}

export interface PublishDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  threadId: string;
  messages: PublishMessage[];
  /** Non-null once this chat has a publication. */
  shareSlug: string | null;
  /** Current version, when there is one. */
  currentVersion?: number | null;
  /** Called after a successful publish, so the title bar can update its menu. */
  onPublished: (slug: string, version: number) => void;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * A row action. Icon only, because the version row already says what the
 * action is about; the label lives in `aria-label` and the tooltip. Quiet by
 * default, so three per row do not compete with the version number.
 */
function IconAction({
  label,
  href,
  disabled,
  onClick,
  children,
}: {
  label: string;
  href?: string;
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}) {  const className =
    "inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-40";

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        aria-label={label}
        title={label}
        className={className}
      >
        {children}
      </a>
    );
  }
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={className}
    >
      {children}
    </button>
  );
}

export function PublishDialog({
  open,
  onOpenChange,
  threadId,
  messages,
  shareSlug,
  onPublished,
}: PublishDialogProps) {
  const [upto, setUpto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [versions, setVersions] = useState<StudioVersion[]>([]);
  const [slug, setSlug] = useState<string | null>(shareSlug);
  const [retractingVersion, setRetractingVersion] = useState<number | null>(null);

  const loadVersions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/threads/${threadId}/publish`, { method: "GET" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        published?: boolean;
        slug?: string;
        versions?: StudioVersion[];
      };
      setSlug(data.slug ?? null);
      setVersions(data.versions ?? []);
    } catch {
      // A failed history fetch is not fatal: the dialog still publishes.
    } finally {
      setLoading(false);
    }
  }, [threadId]);

  useEffect(() => {
    if (!open) return;
    setUpto(null);
    setSlug(shareSlug);
    void loadVersions();
  }, [open, shareSlug, loadVersions]);

  const assistantTurns = messages.filter((m) => m.role !== "user");

  const cutoffIndex = upto ? messages.findIndex((m) => m.id === upto) : messages.length - 1;
  const willPublish = cutoffIndex === -1 ? messages.length : cutoffIndex + 1;

  // "Nothing changed" is decided by the server too (it returns 409), but the
  // button should not offer an action that is going to bounce. Comparing the
  // cutoff against the newest live version is enough to disable it up front.
  const newestLive = versions.find((v) => !v.retractedAt);
  const unchanged =
    Boolean(slug) &&
    Boolean(newestLive) &&
    upto === null &&
    newestLive!.messageCount === messages.length;

  async function submit() {
    if (busy || unchanged) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/threads/${threadId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(upto ? { uptoMessageId: upto } : {}),
      });

      if (res.status === 409) {
        toast.info("Nothing has changed since the last version");
        await loadVersions();
        return;
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        toast.error(body.error ?? "Could not publish this chat");
        return;
      }

      const data = (await res.json()) as { shareSlug: string; version: number };
      setSlug(data.shareSlug);
      onPublished(data.shareSlug, data.version);
      await loadVersions();
      toast.success(data.version > 1 ? `Version ${data.version} published` : "Published");
    } catch {
      toast.error("Could not publish this chat");
    } finally {
      setBusy(false);
    }
  }

  async function retractVersion(version: number) {
    if (retractingVersion !== null) return;
    setRetractingVersion(version);
    try {
      const res = await fetch(`/api/threads/${threadId}/publish?version=${version}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        toast.error("Could not retract that version");
        return;
      }
      toast.success(`Version ${version} retracted`);
      await loadVersions();
    } catch {
      toast.error("Could not retract that version");
    } finally {
      setRetractingVersion(null);
    }
  }

  async function restoreVersion(version: number) {
    if (retractingVersion !== null) return;
    setRetractingVersion(version);
    try {
      const res = await fetch(`/api/threads/${threadId}/publish`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restoreVersion: version }),
      });
      if (!res.ok) {
        toast.error("Could not restore that version");
        return;
      }
      toast.success(`Version ${version} is live again`);
      await loadVersions();
    } catch {
      toast.error("Could not restore that version");
    } finally {
      setRetractingVersion(null);
    }
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const isPublished = Boolean(slug);

  // Each version is its own link, so each row gets its own copy. Copying the
  // newest live one copies the bare slug, which is what people paste.
  const versionUrl = useCallback(
    (version: number) =>
      `${window.location.origin}/s/${slug}${version === newestLive?.version ? "" : `?v=${version}`}`,
    [slug, newestLive?.version],
  );

  const [copiedVersion, setCopiedVersion] = useState<number | null>(null);

  const copyVersionLink = useCallback(
    async (version: number) => {
      try {
        await navigator.clipboard.writeText(versionUrl(version));
        setCopiedVersion(version);
        toast.success(`Link to v${version} copied`);
      } catch {
        toast.error("Could not copy the link");
      }
    },
    [versionUrl],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-4 overflow-hidden sm:max-w-[520px]">
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle className="flex items-center gap-2">
            <Globe className="size-4 shrink-0 text-muted-foreground" aria-hidden />
            {isPublished ? "Publish studio" : "Publish this chat"}
          </DialogTitle>
          <DialogDescription className="text-[13px] leading-[1.5]">
            {isPublished
              ? "Every version keeps its own link, and publishing again adds a new one."
              : "Creates a public page anyone with the link can read. You can retract it at any time."}
          </DialogDescription>
          <p className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[12px] leading-relaxed text-amber-900 dark:text-amber-200">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            <span>
              Artifacts and files presented in this chat will be public too — anyone with the
              link can preview and download them.
            </span>
          </p>
        </DialogHeader>

        {/* The only scrolling region. Header and footer stay put, so Publish is
            reachable on a phone no matter how long the version list gets. */}
        <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1 py-1">
          {isPublished && (
            <a
              href={`/s/${slug}`}
              target="_blank"
              rel="noreferrer"
              className="group flex items-center justify-between gap-3 rounded-md border border-border/60 px-3 py-2 transition-colors hover:bg-muted/50"
            >
              <span className="min-w-0">
                <span className="block text-[11px] text-muted-foreground">Public page</span>
                <span className="block truncate font-mono text-[12px] text-foreground">
                  {origin}/s/{slug}
                </span>
              </span>
              <ExternalLink
                className="size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground"
                aria-hidden
              />
            </a>
          )}

          {/* Version history. A table, not a wall of buttons: the version is the
              handle, the live one carries the only accent. On a phone the
              actions drop to a second line instead of squeezing the meta. */}
          {isPublished && (
            <section className="flex flex-col gap-2">
              <h3 className="text-[12px] font-medium text-foreground">Versions</h3>
              {loading && versions.length === 0 ? (
                <p className="flex items-center gap-2 py-2 text-[13px] text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden /> Loading history
                </p>
              ) : versions.length === 0 ? (
                <p className="py-2 text-[13px] text-muted-foreground">No versions yet</p>
              ) : (
                <ul className="flex flex-col">
                  {versions.map((v) => {
                    const live = !v.retractedAt;
                    const isNewest = live && v.version === newestLive?.version;
                    return (
                      <li
                        key={v.version}
                        className="group flex flex-col gap-2 border-b border-border/40 px-1 py-3 last:border-b-0 hover:bg-muted/40 sm:flex-row sm:items-center sm:gap-3 sm:py-2"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <span className="flex w-10 shrink-0 items-center gap-1.5 font-mono text-[12px] tabular-nums text-foreground">
                            v{v.version}
                            {isNewest ? (
                              <span className="size-1.5 rounded-full bg-primary" aria-label="Live" />
                            ) : null}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] text-foreground">
                              {live ? (isNewest ? "Live" : "Published") : "Retracted"}
                            </span>
                            <span className="block truncate text-[12px] tabular-nums text-muted-foreground">
                              {v.messageCount} {v.messageCount === 1 ? "message" : "messages"}
                              <span aria-hidden> · </span>
                              {formatDate(v.createdAt)}
                            </span>
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-0.5 pl-[52px] sm:pl-0">
                          <IconAction
                            label={`Copy link to v${v.version}`}
                            onClick={() => void copyVersionLink(v.version)}
                          >
                            {copiedVersion === v.version ? (
                              <Check className="size-3.5" aria-hidden />
                            ) : (
                              <Link2 className="size-3.5" aria-hidden />
                            )}
                          </IconAction>
                          {live ? (
                            <>
                              <IconAction
                                label={`Open v${v.version}`}
                                href={`/s/${slug}?v=${v.version}`}
                              >
                                <ExternalLink className="size-3.5" aria-hidden />
                              </IconAction>
                              <IconAction
                                label={`Retract v${v.version}`}
                                disabled={retractingVersion !== null}
                                onClick={() => void retractVersion(v.version)}
                              >
                                {retractingVersion === v.version ? (
                                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                                ) : (
                                  <ArchiveRestore className="size-3.5" aria-hidden />
                                )}
                              </IconAction>
                            </>
                          ) : (
                            <IconAction
                              label={`Restore v${v.version}`}
                              disabled={retractingVersion !== null}
                              onClick={() => void restoreVersion(v.version)}
                            >
                              {retractingVersion === v.version ? (
                                <Loader2 className="size-3.5 animate-spin" aria-hidden />
                              ) : (
                                <RotateCcw className="size-3.5" aria-hidden />
                              )}
                            </IconAction>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}

          {/* Publish form */}
          <div className="flex flex-col gap-2">
            <h3 className="text-[12px] font-medium text-foreground">Publish up to</h3>
            <div className="flex max-h-[150px] flex-col gap-1 overflow-y-auto">
              <button
                type="button"
                disabled={busy}
                onClick={() => setUpto(null)}
                className="flex h-9 items-center rounded-md border border-transparent px-2 text-left text-[13px] text-foreground transition-colors hover:bg-muted/50 data-[selected=true]:border-border data-[selected=true]:bg-muted"
                data-selected={upto === null}
              >
                Everything so far
              </button>
              {assistantTurns.map((m, i) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={busy}
                  onClick={() => setUpto(m.id)}
                  className="flex h-9 items-center gap-2 rounded-md border border-transparent px-2 text-left text-[13px] transition-colors hover:bg-muted/50 data-[selected=true]:border-border data-[selected=true]:bg-muted"
                  data-selected={upto === m.id}
                >
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="truncate text-foreground">{m.text}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border/60 pt-3">
            <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <Lock className="size-3.5 shrink-0" aria-hidden />
              Later messages stay private
            </p>
            <p className="shrink-0 font-mono text-[12px] tabular-nums text-muted-foreground">
              {willPublish} {willPublish === 1 ? "message" : "messages"}
              {unchanged ? " · unchanged" : ""}
            </p>
          </div>
        </div>

        <DialogFooter className="shrink-0">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Close
          </Button>
          <Button
            onClick={submit}
            disabled={busy || willPublish === 0 || unchanged}
            className="gap-2"
            title={unchanged ? "Nothing has changed since the last version" : undefined}
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}
            {isPublished ? "Publish new version" : "Publish"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
