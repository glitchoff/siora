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
import {
  Check,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  RotateCcw,
  Undo2,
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
import { Label } from "#/components/ui/label";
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
  title: string;
  messages: PublishMessage[];
  /** Non-null once this chat has a publication. */
  shareSlug: string | null;
  /** Current version, when there is one. */
  currentVersion?: number | null;
  /** Called after a successful publish, so the title bar can update its menu. */
  onPublished: (slug: string, version: number) => void;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function PublishDialog({
  open,
  onOpenChange,
  threadId,
  title,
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe className="size-4 text-muted-foreground" aria-hidden />
            {isPublished ? "Publish studio" : "Publish this chat"}
          </DialogTitle>
          <DialogDescription>
            {isPublished
              ? "Every version stays at its own link. Publishing again adds a new version as the newest."
              : "Creates a public page anyone with the link can read. You can retract it at any time."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 py-1">
          {isPublished && (
            <a
              href={`/s/${slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/40 px-3 py-2 font-mono text-[12px] text-foreground transition-colors hover:bg-muted"
            >
              <span className="truncate">{origin}/s/{slug}</span>
              <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </a>
          )}

          {/* Version history */}
          {isPublished && (
            <div className="flex flex-col gap-2">
              <Label>Versions</Label>
              {loading && versions.length === 0 ? (
                <p className="flex items-center gap-2 py-2 text-[12px] text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden /> Loading history
                </p>
              ) : versions.length === 0 ? (
                <p className="py-2 text-[12px] text-muted-foreground">No versions yet.</p>
              ) : (
                <ul className="flex max-h-[220px] flex-col gap-1 overflow-y-auto">
                  {versions.map((v) => {
                    const live = !v.retractedAt;
                    const isNewest = live && v.version === newestLive?.version;
                    return (
                      <li
                        key={v.version}
                        className="flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 data-[dead=true]:opacity-55"
                        data-dead={!live}
                      >
                        <span className="flex w-9 shrink-0 items-center gap-1 font-mono text-[11px] text-muted-foreground">
                          v{v.version}
                          {isNewest && <Check className="size-3 text-emerald-500" aria-hidden />}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-[12px] text-foreground">
                          {v.messageCount} {v.messageCount === 1 ? "message" : "messages"}
                          <span className="ml-2 text-muted-foreground">
                            {formatDate(v.createdAt)}
                          </span>
                        </span>
                        {live ? (
                          <>
                            <a
                              href={`/s/${slug}?v=${v.version}`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            >
                              <ExternalLink className="size-3" aria-hidden /> Visit
                            </a>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                              disabled={retractingVersion !== null}
                              onClick={() => void retractVersion(v.version)}
                            >
                              {retractingVersion === v.version ? (
                                <Loader2 className="size-3 animate-spin" aria-hidden />
                              ) : (
                                <Undo2 className="size-3" aria-hidden />
                              )}
                              Retract
                            </Button>
                          </>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                            disabled={retractingVersion !== null}
                            onClick={() => void restoreVersion(v.version)}
                          >
                            {retractingVersion === v.version ? (
                              <Loader2 className="size-3 animate-spin" aria-hidden />
                            ) : (
                              <RotateCcw className="size-3" aria-hidden />
                            )}
                            Restore
                          </Button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {/* Publish form */}
          <div className="flex flex-col gap-1.5">
            <Label>Title</Label>
            <p className="truncate rounded-lg border border-border/60 bg-muted/40 px-3 py-2 text-[13px] text-foreground">
              {title || "Untitled chat"}
            </p>
          </div>

          {assistantTurns.length > 1 && (
            <div className="flex flex-col gap-2">
              <Label>Publish up to</Label>
              <div className="flex max-h-[150px] flex-col gap-1 overflow-y-auto">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setUpto(null)}
                  className="rounded-lg border border-border/60 px-3 py-2 text-left text-[13px] transition-colors hover:bg-muted/50 data-[selected=true]:border-foreground/30 data-[selected=true]:bg-muted/60"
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
                    className="line-clamp-1 rounded-lg border border-border/60 px-3 py-2 text-left text-[13px] transition-colors hover:bg-muted/50 data-[selected=true]:border-foreground/30 data-[selected=true]:bg-muted/60"
                    data-selected={upto === m.id}
                  >
                    <span className="text-muted-foreground">Reply {i + 1}</span>{" "}
                    {m.text.slice(0, 60)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-lg border border-border/60 p-3">
            <p className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              <Lock className="size-3" aria-hidden />
              Messages after the cutoff stay private, including anything you send later
            </p>
          </div>

          <p className="font-mono text-[11px] text-muted-foreground">
            {willPublish} {willPublish === 1 ? "message" : "messages"} will be public
            {unchanged && " - identical to the current version"}
          </p>
        </div>

        <DialogFooter>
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
