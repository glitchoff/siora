import { create } from 'zustand'

/**
 * File-preview store — STUB.
 *
 * Attachments/R2 are not ported yet. This keeps the state shape the
 * chat components (outline, message-item, sandbox renderer) read, so enabling
 * previews later is purely additive.
 */

/** A single artifact to preview, as passed by the sandbox renderer. */
interface FilePreviewTarget {
  url: string
  filename: string
  sizeBytes?: number
  /** Null while the message is not attached to a thread yet. */
  threadId?: string | null
}

interface FilePreviewState {
  /** Preview sidebar/drawer open state (never opened until uploads land). */
  open: boolean
  setOpen: (open: boolean) => void
  /**
   * What is being previewed. Recorded but not rendered yet — the preview
   * drawer ships with attachments/R2.
   */
  target: FilePreviewTarget | null
  openPreview: (
    url: string,
    filename: string,
    sizeBytes?: number,
    threadId?: string | null,
  ) => void
  closePreview: () => void
}

export const useFilePreviewStore = create<FilePreviewState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
  target: null,
  openPreview: (url, filename, sizeBytes, threadId) =>
    set({ target: { url, filename, sizeBytes, threadId }, open: true }),
  closePreview: () => set({ target: null, open: false }),
}))
