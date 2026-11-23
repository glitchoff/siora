"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useChatStore } from "#/lib/stores/chat";
import { messageCache } from "#/lib/message-cache";
import { ChevronDown, Download, FileText, Globe, Link2, Loader2, Lock, Pencil, Settings, Trash2, TriangleAlert } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "#/components/ui/alert-dialog";
import { ChatExportDialog } from "#/components/chat/chat-export-dialog";
import { PublishDialog } from "#/components/chat/publish-dialog";
import { toast } from "sonner";
import { cleanTitle } from "#/lib/clean-title";
import { Link } from "@tanstack/react-router";

/**
 * Thread title, and the menu behind it. The title is plain text: when the
 * generated title arrives it simply becomes the new title. The only motion is
 * the menu itself opening.
 */
export function ChatTitleBar() {
  const currentId = useChatStore((s) => s.currentId);
  const currentTitle = useChatStore((s) => s.currentTitle);
  const renameThread = useChatStore((s) => s.renameThread);
  const deleteThread = useChatStore((s) => s.deleteThread);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(currentTitle);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const showExportDialog = useChatStore((s) => s.exportOpen);
  const setShowExportDialog = useChatStore((s) => s.setExportOpen);
  const [deleting, setDeleting] = useState(false);
  const currentMessages = useChatStore((s) => s.currentMessages);
  // Publishing. `shareSlug` non-null means this thread has a public page; it is
  // loaded with the thread and mirrored into the store so the menu can show
  // "Copy link" instead of "Publish" without an extra round trip.
  const shareSlug = useChatStore((s) => s.currentShareSlug);
  const setShareSlug = useChatStore((s) => s.setShareSlug);
  const shareVersion = useChatStore((s) => s.currentShareVersion);
  const setShareVersion = useChatStore((s) => s.setShareVersion);
  const [showPublishDialog, setShowPublishDialog] = useState(false);
  const [showRetractDialog, setShowRetractDialog] = useState(false);
  const [retracting, setRetracting] = useState(false);
  const shareUrl = shareSlug ? `${window.location.origin}/s/${shareSlug}` : null;
  // A thread that failed to load has no title and no menu worth offering.
  // Without this the bar printed "Untitled chat" with a rename/export/delete
  // dropdown over the not-found screen â€” a title for a conversation the page
  // had just said does not exist.
  const threadError = useChatStore((s) => s.threadError);
  const inputRef = useRef<HTMLInputElement>(null);

  // Open the note library in the side pane. Notes are otherwise only reachable
  // from a tool card, so a document whose card has scrolled away — or one from
  // an earlier turn — had no way back in.
  const openNotesLibrary = useCallback(() => {
    void import("#/lib/stores/file-preview").then((m) => {
      m.useFilePreviewStore.getState().openLibrary(currentId ?? null);
    });
  }, [currentId]);

  const exportMessages = useMemo(() => {
    if (currentId) {
      const cached = messageCache.get(currentId);
      if (cached && cached.messages.length > 0) return cached.messages;
    }
    return currentMessages;
  }, [currentId, currentMessages]);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  const commit = useCallback(async () => {
    const trimmed = draft.trim().slice(0, 50) || "Untitled";
    if (trimmed === currentTitle || saving) { setEditing(false); return; }
    setSaving(true);
    const ok = currentId && currentTitle !== "" ? await renameThread(currentId, trimmed) : true;
    if (ok) {
      setEditing(false);
    } else {
      toast.error("Could not rename chat");
      setDraft(currentTitle);
    }
    setSaving(false);
  }, [draft, currentTitle, currentId, renameThread, saving]);

  const handleDeleteConfirm = useCallback(async () => {
    if (!currentId || deleting) return;
    setDeleting(true);
    const ok = await deleteThread(currentId);
    setDeleting(false);
    setShowDeleteDialog(false);
    if (ok) {
      toast.success("Chat deleted");
    } else {
      toast.error("Could not delete chat");
    }
  }, [currentId, deleteThread, deleting]);

  const startEditing = useCallback(() => {
    setDraft(currentTitle);
    setEditing(true);
  }, [currentTitle]);

  // The publish studio owns the POST. All the title bar does with a success is
  // record the slug so the menu flips to "Copy public link" / "Publish studio"
  // without refetching the thread.
  const handlePublished = useCallback(
    (slug: string, version: number) => {
      setShareSlug(slug);
      setShareVersion(version);
    },
    [setShareSlug, setShareVersion],
  );
  const handleCopyLink = useCallback(async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy the link");
    }
  }, [shareUrl]);

  const handleRetractConfirm = useCallback(async () => {
    if (!currentId || retracting) return;
    setRetracting(true);
    try {
      const res = await fetch(`/api/threads/${currentId}/publish`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Could not retract this chat");
        return;
      }
      setShareSlug(null);
      toast.success("Chat retracted â€” the link no longer works");
      setShowRetractDialog(false);
    } catch {
      toast.error("Could not retract this chat");
    } finally {
      setRetracting(false);
    }
  }, [currentId, retracting, setShareSlug]);

  if (editing) {
    return (
      <div className="flex h-11 min-w-0 max-w-full flex-1 items-center justify-center px-1 md:justify-start">
        <div aria-hidden className="size-8 shrink-0 md:hidden" />
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => { if (!saving) commit(); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); if (!saving) commit(); }
            if (e.key === "Escape" && !saving) { setDraft(currentTitle); setEditing(false); }
          }}
          maxLength={50}
          disabled={saving}
          aria-label="Chat title"
          className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-popover px-2 text-[13px] font-medium text-foreground outline-none transition-colors focus-visible:border-ring disabled:opacity-60"
        />
        {saving ? <Loader2 className="mr-1 size-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden /> : null}
        <div aria-hidden className="size-8 shrink-0 md:hidden" />
      </div>
    );
  }

  return (
    <div className="flex h-11 min-w-0 max-w-full flex-1 items-center justify-center px-1 md:justify-start">
      {threadError ? null : (
        <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              onDoubleClick={(e) => { e.preventDefault(); startEditing(); }}
              className="inline-flex h-8 min-w-0 max-w-full cursor-pointer items-center rounded-lg px-2 text-[13px] font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="truncate">{cleanTitle(currentTitle) || "Untitled chat"}</span>
              <ChevronDown className="ml-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          }
        />
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuItem onClick={startEditing}>
            <Pencil className="size-3.5" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setShowExportDialog(true)}>
            <Download className="size-3.5" />
            Export chat
          </DropdownMenuItem>
          <DropdownMenuItem onClick={openNotesLibrary}>
            <FileText className="size-3.5" />
            Notes
          </DropdownMenuItem>
          {shareUrl ? (
            <>
              <DropdownMenuItem onClick={handleCopyLink}>
                <Link2 className="size-3.5" />
                Copy public link
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShowPublishDialog(true)}>
                <Globe className="size-3.5" />
                Publish studio
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShowRetractDialog(true)}>
                <Lock className="size-3.5" />
                Retract
              </DropdownMenuItem>
            </>
          ) : (
            <DropdownMenuItem onClick={() => setShowPublishDialog(true)}>
              <Globe className="size-3.5" />
              Publish this chat
            </DropdownMenuItem>
          )}
          <DropdownMenuItem render={<Link to="/settings" />}>
            <Settings className="size-3.5" />
            Settings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setShowDeleteDialog(true)} variant="destructive">
            <Trash2 className="size-3.5" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      )}

      {/* A published chat is public. The globe is its own button and opens the
          studio directly, because the menu it used to hide in is one click
          away from the thing you came to do. Only published chats get it. */}
      {shareUrl && !threadError ? (
        <button
          type="button"
          onClick={() => setShowPublishDialog(true)}
          title="Published - open the publish studio"
          className="ml-1 inline-flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Globe className="size-3.5" aria-hidden />
          <span className="sr-only">Published, open the publish studio</span>
        </button>
      ) : null}

      {/* Balances the 32px account button on the right so the title is
          optically centred on mobile. Desktop is left-aligned beside the
          trigger, so it is hidden there. */}
      <div aria-hidden className="size-8 shrink-0 md:hidden" />

      <ChatExportDialog
        messages={exportMessages}
        threadTitle={cleanTitle(currentTitle) || "chat-export"}
        open={showExportDialog}
        onOpenChange={setShowExportDialog}
      />

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <TriangleAlert className="size-4 text-destructive" />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this chat and all its messages. You cannot undo this action.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowDeleteDialog(false)} disabled={deleting}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleDeleteConfirm}
              disabled={deleting}
            >
              {deleting ? "Deletingâ€¦" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showRetractDialog} onOpenChange={setShowRetractDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <Lock className="size-4 text-muted-foreground" />
            </AlertDialogMedia>
            <AlertDialogTitle>Retract this chat?</AlertDialogTitle>
            <AlertDialogDescription>
              The public link stops working immediately. The chat stays in your threads, and
              publishing again restores the same link.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setShowRetractDialog(false)} disabled={retracting}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction onClick={handleRetractConfirm} disabled={retracting}>
              {retracting ? "Retractingâ€¦" : "Retract"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {currentId ? (
        <PublishDialog
          open={showPublishDialog}
          onOpenChange={setShowPublishDialog}
          threadId={currentId}
          messages={exportMessages.map((m) => ({
            id: m.id,
            role: m.role,
            text: m.parts
              .map((p) => (p.type === "text" ? p.text : ""))
              .join(" ")
              .trim(),
          }))}
          shareSlug={shareSlug}
          currentVersion={shareVersion}
          onPublished={handlePublished}
        />
      ) : null}
    </div>
  );
}

