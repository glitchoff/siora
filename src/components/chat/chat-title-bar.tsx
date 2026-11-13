"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useChatStore } from "#/lib/stores/chat";
import { messageCache } from "#/lib/message-cache";
import { ChevronDown, Download, Loader2, Pencil, Settings, Trash2, TriangleAlert } from "lucide-react";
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
  // A thread that failed to load has no title and no menu worth offering.
  // Without this the bar printed "Untitled chat" with a rename/export/delete
  // dropdown over the not-found screen — a title for a conversation the page
  // had just said does not exist.
  const threadError = useChatStore((s) => s.threadError);
  const inputRef = useRef<HTMLInputElement>(null);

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
              {deleting ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
