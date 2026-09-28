"use client";

import { registerToolRenderer } from "#/lib/ai/tool-registry";
import { useFilePreviewStore } from "#/lib/stores/file-preview";
import { useChatStore } from "#/lib/stores/chat";
import { out, isLoading } from "./tool-part-utils";
import {
  FileIcon,
  Download,
  Eye,
  Loader2,
  FileImage,
  FileCode,
  FileJson,
  FileText,
  FileSpreadsheet,
  FileArchive,
  ExternalLink,
} from "lucide-react";
import { Badge } from "#/components/ui/badge";
import {
  Artifact,
  ArtifactHeader,
  ArtifactActions,
  ArtifactAction,
  ArtifactTitle,
} from "./artifact";

// Neutral file-type iconography — shape only, muted at the call site.
const EXT_MAP: Record<string, { icon: typeof FileIcon }> = {
  pdf: { icon: FileIcon },
  png: { icon: FileImage },
  jpg: { icon: FileImage },
  jpeg: { icon: FileImage },
  gif: { icon: FileImage },
  webp: { icon: FileImage },
  svg: { icon: FileImage },
  avif: { icon: FileImage },
  html: { icon: FileCode },
  htm: { icon: FileCode },
  js: { icon: FileCode },
  ts: { icon: FileCode },
  tsx: { icon: FileCode },
  jsx: { icon: FileCode },
  css: { icon: FileCode },
  py: { icon: FileCode },
  json: { icon: FileJson },
  txt: { icon: FileText },
  md: { icon: FileText },
  csv: { icon: FileSpreadsheet },
  xlsx: { icon: FileSpreadsheet },
  zip: { icon: FileArchive },
  tar: { icon: FileArchive },
  gz: { icon: FileArchive },
};

function getFileMeta(filename: string) {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const meta = EXT_MAP[ext] ?? { icon: FileIcon };
  return { ext, ...meta };
}

function formatSize(bytes?: number): string {
  if (bytes == null) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

registerToolRenderer("sandbox_present_files", ({ part }) => {
  const o = out(part) as {
    url?: string;
    filename?: string;
    key?: string;
    sizeBytes?: number;
  } | null;
  const loading = isLoading(part);
  const path = (part.input as any)?.path as string | undefined;
  const filename = o?.filename ?? path?.split("/").pop() ?? "file";
  const url = o?.url;
  const sizeBytes = o?.sizeBytes;
  const { ext, icon: Icon } = getFileMeta(filename);

  const openPreview = useFilePreviewStore((s) => s.openPreview);

  if (loading) {
    return (
      <Artifact className="not-prose my-3">
        <ArtifactHeader>
          <div className="flex items-center gap-2">
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
            <ArtifactTitle>{filename}</ArtifactTitle>
          </div>
        </ArtifactHeader>
      </Artifact>
    );
  }

  if (!url) return null;

  return (
    <Artifact className="not-prose my-3">
      <ArtifactHeader>
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <div className="shrink-0 text-muted-foreground">
            <Icon className="size-4" />
          </div>
          <ArtifactTitle className="truncate">{filename}</ArtifactTitle>
          {ext && (
            <Badge
              variant="secondary"
              className="shrink-0 uppercase text-[10px] px-1.5 py-0"
            >
              {ext}
            </Badge>
          )}
          {sizeBytes != null && (
            <span className="shrink-0 text-[11px] text-muted-foreground">
              {formatSize(sizeBytes)}
            </span>
          )}
        </div>
        <ArtifactActions>
          {/* Every action here needs a URL; without one the links would be
              dead and openPreview has nothing to show. */}
          {url ? (
            <>
              <ArtifactAction tooltip="Open in new tab" label="Open in new tab">
                <a href={url} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="size-4" />
                </a>
              </ArtifactAction>
              <ArtifactAction tooltip="Download" label="Download">
                <a href={url} download={filename}>
                  <Download className="size-4" />
                </a>
              </ArtifactAction>
              <ArtifactAction
                tooltip="Preview"
                label="Preview"
                onClick={() =>
                  openPreview(
                    url,
                    filename,
                    sizeBytes,
                    useChatStore.getState().currentId,
                  )
                }
                variant="default"
                className="size-8 p-0 text-primary-foreground hover:text-primary-foreground"
              >
                <Eye className="size-4" />
              </ArtifactAction>
            </>
          ) : null}
        </ArtifactActions>
      </ArtifactHeader>
    </Artifact>
  );
});

