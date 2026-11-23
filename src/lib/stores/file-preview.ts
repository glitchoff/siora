import { create } from "zustand";

export interface FileEntry {
	url: string;
	filename: string;
	sizeBytes?: number;
}

/**
 * A note shown in the same pane as a file.
 *
 * Notes are not files (no URL, no bytes), so they cannot be a `FileEntry`. But
 * they belong in exactly the same place — the side pane the user already knows —
 * rather than a second surface that has to be learned.
 */
export interface NoteEntry {
	id: string;
	title: string;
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

	/** The note in the pane, when a note (not a file) is showing. */
	note: NoteEntry | null;
	/** Open a note in the pane. Clears any file — the pane shows one thing. */
	openNote: (note: NoteEntry, ownerId?: string | null) => void;
	/** Toggle a note: closes the pane when that note is already showing. */
	toggleNote: (note: NoteEntry, ownerId?: string | null) => void;

	/** Dismiss the preview and drop the file from the store. */
	close: () => void;
	toggleWrap: () => void;
}

export const useFilePreviewStore = create<FilePreviewState>((set, get) => ({
	open: false,
	ownerId: null,
	current: null,
	wrap: false,
	note: null,

	openPreview: (url, filename, sizeBytes, ownerId = null) =>
		set({ open: true, ownerId, current: { url, filename, sizeBytes }, note: null }),

	togglePreview: (url, filename, sizeBytes, ownerId = null) => {
		const { open, current } = get();
		if (open && current?.url === url && current.filename === filename) {
			set({ open: false, ownerId: null, current: null, note: null });
			return;
		}
		set({ open: true, ownerId, current: { url, filename, sizeBytes }, note: null });
	},

	openNote: (note, ownerId = null) =>
		set({ open: true, ownerId, note, current: null }),

	toggleNote: (note, ownerId = null) => {
		const { open, note: showing } = get();
		if (open && showing?.id === note.id) {
			set({ open: false, ownerId: null, current: null, note: null });
			return;
		}
		set({ open: true, ownerId, note, current: null });
	},

	close: () => set({ open: false, ownerId: null, current: null, note: null }),

	toggleWrap: () => set((s) => ({ wrap: !s.wrap })),
}));
