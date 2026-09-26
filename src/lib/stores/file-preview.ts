import { create } from 'zustand'

/**
 * File-preview store — STUB.
 *
 * Attachments/R2 are not ported yet. This keeps the state shape the
 * chat components (outline, message-item) read, so enabling previews later
 * is purely additive.
 */
interface FilePreviewState {
  /** Preview sidebar/drawer open state (never opened until uploads land). */
  open: boolean
  setOpen: (open: boolean) => void
}

export const useFilePreviewStore = create<FilePreviewState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}))