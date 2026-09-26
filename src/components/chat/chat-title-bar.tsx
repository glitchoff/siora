"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useChatStore } from "#/lib/stores/chat";
import { useUserStore } from "#/lib/use-user";
import { cn } from "#/lib/utils";
import { messageCache } from "#/lib/message-cache";
import { useDebounce } from "#/lib/use-debounce";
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

export function ChatTitleBar() {
  const currentId = useChatStore((s) => s.currentId);
  const currentTitle = useChatStore((s) => s.currentTitle);
  const renameThread = useChatStore((s) => s.renameThread);
  const deleteThread = useChatStore((s) => s.deleteThread);
  const user = useUserStore((s) => s.user);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState(currentTitle);
  const [animating, setAnimating] = useState(false);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showExportDialog, setShowExportDialog] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const currentMessages = useChatStore((s) => s.currentMessages);
  const inputRef = useRef<HTMLInputElement>(null);
  const prevTitleRef = useRef<string>(currentTitle);
  const debouncedTitle = useDebounce(currentTitle, 100);

  const exportMessages = useMemo(() => {
    if (currentId) {
      const cached = messageCache.get(currentId);
      if (cached && cached.messages.length > 0) return cached.messages;
    }
    return currentMessages;
  }, [currentId, currentMessages]);

  useEffect(() => {
    if (debouncedTitle && debouncedTitle !== prevTitleRef.current && !editing) {
      prevTitleRef.current = debouncedTitle;
      setAnimating(true);
      const t = window.setTimeout(() => setAnimating(false), 1000);
      return () => window.clearTimeout(t);
    }
  }, [debouncedTitle, editing]);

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
      setAnimating(true);
      window.setTimeout(() => setAnimating(false), 1000);
    } else {
      toast.error("Failed to rename");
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
      toast.error("Failed to delete");
    }
  }, [currentId, deleteThread, deleting]);

  const startEditing = useCallback(() => {
    setDraft(currentTitle);
    setEditing(true);
  }, [currentTitle]);

  if (!user) {
    return (
      <div className="flex h-11 min-w-0 max-w-full items-center px-2">
        <div className="inline-flex h-8 min-w-0 max-w-[min(20rem,calc(100vw-8rem))] items-center overflow-hidden rounded-full border border-transparent px-3 text-[13px] font-medium text-foreground select-none">
          <span className="truncate">{cleanTitle(currentTitle) || "New chat"}</span>
        </div>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="flex h-11 min-w-0 max-w-full items-center px-2">
        <div className={cn("inline-flex h-8 min-w-0 max-w-[min(20rem,calc(100vw-8rem))] items-center overflow-hidden rounded-full border border-border/70 bg-popover shadow-sm", saving && "animate-pulse")}>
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
            className="h-full min-w-0 flex-1 bg-transparent px-3 text-[13px] font-medium text-foreground outline-none disabled:opacity-50"
          />
          {saving && (
            <div className="pr-2.5">
              <Loader2 className="size-3.5 animate-spin text-muted-foreground" />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex h-11 min-w-0 max-w-full items-center px-2",
        animating && "animate-in fade-in-0 zoom-in-95 duration-300",
      )}
    >
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <button
              type="button"
              onDoubleClick={(e) => { e.preventDefault(); startEditing(); }}
              className="inline-flex h-8 min-w-0 max-w-[min(20rem,calc(100vw-8rem))] items-center overflow-hidden rounded-full border border-transparent px-2 text-[13px] font-medium text-foreground transition-all hover:border-border/70 hover:bg-muted/80 hover:shadow-sm cursor-pointer"
            >
              <span className={cn("truncate transition-all duration-300", animating && "text-primary")}>
                {cleanTitle(currentTitle) || "New chat"}
              </span>
              <ChevronDown className="ml-1.5 size-3.5 shrink-0 text-muted-foreground" />
            </button>
          }
        />
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem onClick={startEditing}>
            <Pencil className="size-3.5 mr-2" />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setShowExportDialog(true)}>
            <Download className="size-3.5 mr-2" />
            Export chat
          </DropdownMenuItem>
          <DropdownMenuItem render={<Link to="/settings" />}>
            <Settings className="size-3.5 mr-2" />
            Settings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setShowDeleteDialog(true)} variant="destructive">
            <Trash2 className="size-3.5 mr-2" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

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
              <TriangleAlert className="text-destructive" />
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
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}