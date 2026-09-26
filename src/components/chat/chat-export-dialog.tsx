"use client";

import { useState } from "react";
import { Download, FileText } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog";
import { Button } from "#/components/ui/button";
import { Switch } from "#/components/ui/switch";
import { Label } from "#/components/ui/label";
import { messagesToMarkdown, downloadMarkdown } from "#/lib/export-chat";
import type { UIMessage } from "ai";

interface ChatExportDialogProps {
  messages: UIMessage[];
  threadTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ChatExportDialog({ messages, threadTitle, open, onOpenChange }: ChatExportDialogProps) {
  const [excludeToolCalls, setExcludeToolCalls] = useState(true);

  const handleExport = () => {
    const markdown = messagesToMarkdown(messages, { excludeToolCalls });
    const filename = (threadTitle || "chat-export").replace(/[^a-zA-Z0-9\-_ ]/g, "").trim() || "chat-export";
    downloadMarkdown(markdown, `${filename}.md`);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px] rounded-3xl border border-border/40 bg-popover/95 backdrop-blur-xl shadow-2xl">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <FileText className="size-4" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold tracking-tight">Export Chat</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Download this conversation as a Markdown file.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-2xl border border-border/30 bg-muted/20 p-3 space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Format</span>
              <span className="font-medium text-foreground">Markdown (.md)</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Messages</span>
              <span className="font-medium text-foreground">{messages.length}</span>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-border/30 bg-muted/20 px-4 py-3">
            <div className="space-y-0.5">
              <Label htmlFor="exclude-tools" className="text-sm font-medium text-foreground">
                Exclude tool calls
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Strip out tool invocations and results for cleaner output
              </p>
            </div>
            <Switch
              id="exclude-tools"
              checked={excludeToolCalls}
              onCheckedChange={setExcludeToolCalls}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button onClick={handleExport}>
              <Download className="size-3.5 mr-1.5" />
              Download
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}