"use client";

/**
 * Fork dialog for a published chat.
 *
 * Forking is not one action, so it is not one button. A reader may want the
 * whole conversation, only the prompt, or only up to the answer they were
 * reading â€” and they may want it under a different name. The dialog exists to
 * make those choices visible before the copy is made, because a fork cannot be
 * undone from the share page.
 */
import { useState } from "react";
import { GitFork, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import { Checkbox } from "#/components/ui/checkbox";

export interface ForkMessage {
  id: string;
  role: string;
  text: string;
}

export interface ForkVersion {
  version: number;
  createdAt: string;
  messageCount: number;
}

export interface ForkOptions {
  newThreadId: string;
  title?: string;
  version?: number;
  uptoMessageId?: string;
  promptsOnly?: boolean;
}

interface ForkDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  version: number;
  versions: ForkVersion[];
  messages: ForkMessage[];
  onFork: (options: ForkOptions) => Promise<void>;
}

export function ForkDialog({
  open,
  onOpenChange,
  title,
  version,
  versions,
  messages,
  onFork,
}: ForkDialogProps) {
  const [selectedVersion, setSelectedVersion] = useState(version);
  const [draftTitle, setDraftTitle] = useState("");
  const [promptsOnly, setPromptsOnly] = useState(false);
  const [upto, setUpto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const replies = messages.filter((m) => m.role !== "user");
  const assistantTurns = messages
    .map((m, i) => ({ message: m, index: i }))
    .filter(({ message }) => message.role !== "user");

  // Only the version being viewed can bound the copy; a different version is a
  // different message list, so a message id from this one would not resolve.
  const boundedToCurrent = selectedVersion === version;

  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      await onFork({
        newThreadId: crypto.randomUUID(),
        title: draftTitle.trim() || undefined,
        version: selectedVersion,
        uptoMessageId: boundedToCurrent && upto ? upto : undefined,
        promptsOnly: promptsOnly || undefined,
      });
    } finally {
      setBusy(false);
    }
  }

  const willCopy = (() => {
    let list = messages;
    if (boundedToCurrent && upto) {
      const idx = list.findIndex((m) => m.id === upto);
      if (idx !== -1) list = list.slice(0, idx + 1);
    }
    if (promptsOnly) list = list.filter((m) => m.role === "user");
    return list.length;
  })();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Fork this chat</DialogTitle>
          <DialogDescription>
            Copies the conversation into your own threads so you can continue it. The original
            stays as it is.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-5 py-1">
          <div className="flex flex-col gap-2">
            <Label htmlFor="fork-title">Name</Label>
            <Input
              id="fork-title"
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder={`${title} (fork)`}
              maxLength={50}
              disabled={busy}
            />
          </div>

          {versions.length > 1 && (
            <div className="flex flex-col gap-2">
              <Label>Version</Label>
              <div className="flex flex-col gap-1">
                {versions.map((v) => (
                  <button
                    key={v.version}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setSelectedVersion(v.version);
                      setUpto(null);
                    }}
                    className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-left text-[13px] transition-colors hover:bg-muted/50 data-[selected=true]:border-foreground/30 data-[selected=true]:bg-muted/60"
                    data-selected={selectedVersion === v.version}
                  >
                    <span className="text-foreground">Version {v.version}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">
                      {v.messageCount} messages
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {boundedToCurrent && assistantTurns.length > 1 && (
            <div className="flex flex-col gap-2">
              <Label>Copy up to</Label>
              <div className="flex max-h-[160px] flex-col gap-1 overflow-y-auto">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setUpto(null)}
                  className="rounded-lg border border-border/60 px-3 py-2 text-left text-[13px] transition-colors hover:bg-muted/50 data-[selected=true]:border-foreground/30 data-[selected=true]:bg-muted/60"
                  data-selected={upto === null}
                >
                  Everything
                </button>
                {assistantTurns.map(({ message }, i) => (
                  <button
                    key={message.id}
                    type="button"
                    disabled={busy}
                    onClick={() => setUpto(message.id)}
                    className="line-clamp-1 rounded-lg border border-border/60 px-3 py-2 text-left text-[13px] transition-colors hover:bg-muted/50 data-[selected=true]:border-foreground/30 data-[selected=true]:bg-muted/60"
                    data-selected={upto === message.id}
                  >
                    <span className="text-muted-foreground">Reply {i + 1}</span>{" "}
                    {message.text.slice(0, 60)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {replies.length > 0 && (
            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border/60 p-3">
              <Checkbox
                checked={promptsOnly}
                onCheckedChange={(v) => setPromptsOnly(v === true)}
                disabled={busy}
                className="mt-0.5"
              />
              <span className="min-w-0">
                <span className="block text-[13px] text-foreground">Prompts only</span>
                <span className="block text-[12px] text-muted-foreground">
                  Keep the questions, drop the replies. Useful when you want the prompt but a
                  different answer.
                </span>
              </span>
            </label>
          )}

          <p className="font-mono text-[11px] text-muted-foreground">
            {willCopy} {willCopy === 1 ? "message" : "messages"} will be copied
            {boundedToCurrent && selectedVersion !== version ? "" : ""}
          </p>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || willCopy === 0} className="gap-2">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <GitFork className="size-4" />}
            Fork
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
