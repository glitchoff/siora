import { create } from "zustand";

export interface FileEntry {
	url: string;
	filename: string;
	sizeBytes?: number;
}

/**
 * File-preview store — one file at a time.
 *
 * Backs the preview pane (`components/chat/file-preview.tsx`). `close` clears
 * the entry outright rather than just hiding the pane, so the store never
 * retains a file the user has dismissed.
 */
interface FilePreviewState {
	open: boolean;
	/**
	 * Chat the preview was opened from. Previews are chat-scoped: switching to
	 * another chat hides the pane instead of showing a stranger's file.
	 */
	ownerId: string | null;
	current: FileEntry | null;
	/** Soft-wrap for the code/text viewer. */
	wrap: boolean;

	openPreview: (
		url: string,
		filename: string,
		sizeBytes?: number,
		ownerId?: string | null,
	) => void;
	/**
	 * Opens the file, or closes it when that exact file is already showing.
	 * Lets a single preview button act as a toggle without the caller tracking
	 * the current pane state.
	 */
	togglePreview: (
		url: string,
		filename: string,
		sizeBytes?: number,
		ownerId?: string | null,
	) => void;
	/** Dismiss the preview and drop the file from the store. */
	close: () => void;
	toggleWrap: () => void;
}

export const useFilePreviewStore = create<FilePreviewState>((set, get) => ({
	open: false,
	ownerId: null,
	current: null,
	wrap: false,

	openPreview: (url, filename, sizeBytes, ownerId = null) =>
		set({ open: true, ownerId, current: { url, filename, sizeBytes } }),

	togglePreview: (url, filename, sizeBytes, ownerId = null) => {
		const { open, current } = get();
		if (open && current?.url === url && current.filename === filename) {
			set({ open: false, ownerId: null, current: null });
			return;
		}
		set({ open: true, ownerId, current: { url, filename, sizeBytes } });
	},

	close: () => set({ open: false, ownerId: null, current: null }),

	toggleWrap: () => set((s) => ({ wrap: !s.wrap })),
}));
