"use client";

import { Loader2, MessageSquareOff, Plus } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Button } from "#/components/ui/button";
import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
} from "#/components/ui/resizable";
import { useIsMobile } from "#/hooks/use-mobile";
import { cn } from "#/lib/utils";
import { useSwapEntry } from "#/lib/use-swap-entry";
import { ChatBackground } from "#/components/chat/chat-background";
import { ChatSkeleton } from "#/components/chat/chat-box/chat-skeleton";
import { goToNewChat } from "#/lib/router";
import {
	hydrateStoredPreferences,
	prefetchThread,
	useChatStore,
} from "#/lib/stores/chat";
import { useFilePreviewStore } from "#/lib/stores/file-preview";
import { useUserStore } from "#/lib/use-user";

// Chat / preview split as percentages, keyed by panel id. Applied as the
// group's default layout whenever the preview panel is mounted; when the
// preview is closed the panel unmounts and the chat takes the full width.
const DEFAULT_SPLIT = { chat: 50, preview: 50 };

// Chat engine is heavy (AI SDK + virtualizer + Markify). Client-only — never SSR.
const ChatBox = lazy(() =>
	import("#/components/chat/chat-box").then((m) => ({ default: m.ChatBox })),
);

// The composer, greeting and command pill are only ever used by the new-chat
// screen, so an existing thread never downloads them.
const NewChat = lazy(() =>
	import("#/components/chat/new-chat").then((m) => ({ default: m.NewChat })),
);

// Preview pane + its viewers are all separate chunks — nothing here is fetched
// until a file is actually opened.
const FilePreviewPane = lazy(() =>
	import("#/components/chat/file-preview").then((m) => ({
		default: m.FilePreviewPane,
	})),
);

// Shown while the chat engine chunk downloads. Previously this was a bare
// `<div className="flex-1" />`, so opening a thread on a cold cache flashed an
// empty white pane. Reuses the transcript skeleton so the first paint already
// looks like a conversation, with a real status line for screen readers.
function ThreadLoading() {
	return (
		<div
			className="flex min-h-0 flex-1 flex-col"
			role="status"
			aria-live="polite"
			aria-busy="true"
		>
			<span className="sr-only">Loading conversation…</span>
			<div className="min-h-0 flex-1 overflow-hidden">
				<ChatSkeleton />
			</div>
		</div>
	);
}

function ThreadErrorScreen() {
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-5 p-8 text-center">
			<div className="flex size-16 items-center justify-center rounded-2xl border border-border bg-muted">
				<MessageSquareOff className="size-8 text-muted-foreground" />
			</div>
			<div className="max-w-sm space-y-1.5">
				<h2 className="text-base font-semibold">Chat not found</h2>
				{/*
				 * One sentence, deliberately vague. The server returns the same
				 * 404 for "never existed", "deleted" and "not yours" so an id
				 * cannot be probed — which means this copy must not imply which
				 * one happened. It used to list all three possibilities, which
				 * read as a legal disclaimer rather than help: the reader only
				 * needs to know the link is dead and what to do next.
				 */}
				<p className="text-sm text-muted-foreground">
					This link may be out of date, or the chat may have been deleted.
				</p>
			</div>
			<div className="flex flex-wrap items-center justify-center gap-2">
				<Button variant="outline" size="sm" onClick={() => goToNewChat()}>
					<Plus className="mr-2 size-4" />
					Start a new chat
				</Button>
				<Button variant="ghost" size="sm" onClick={() => window.history.back()}>
					Go back
				</Button>
			</div>
		</div>
	);
}

export function ChatPage({ id }: { id: string }) {
	const user = useUserStore((s) => s.user);
	const userLoading = useUserStore((s) => s.loading);
	const view = useChatStore((s) => s.view);
	const threadError = useChatStore((s) => s.threadError);
	const setCurrentTitle = useChatStore((s) => s.setCurrentTitle);
	const updateThreadTitleLocally = useChatStore(
		(s) => s.updateThreadTitleLocally,
	);
	const previewOpen = useFilePreviewStore((s) => s.open);
	const chatId = useChatStore((s) => s.currentId);
	const isMobile = useIsMobile();
	const lastSwitchedRef = useRef<{
		id: string;
		userId: string | undefined;
	} | null>(null);

	// Preview is chat-scoped and ephemeral: switching to a different thread
	// closes the pane, because a document from one chat should not linger over
	// another. Deliberately NOT keyed on every `chatId` change: the first time a
	// thread's id lands in the store (after hydrate) that is not a switch, and
	// treating it as one closed the pane immediately after it opened — which
	// made picking a note in the library look like the pane was broken.
	const lastPreviewChatRef = useRef<string | null>(null);
	useEffect(() => {
		const prev = lastPreviewChatRef.current;
		lastPreviewChatRef.current = chatId ?? null;
		// First observation only records the baseline.
		if (prev === null || prev === chatId) return;
		useFilePreviewStore.getState().close();
	}, [chatId]);

	useEffect(() => {
		hydrateStoredPreferences();
	}, []);

	// Preload the chat engine chunk during idle. This used to be skipped on
	// /c/new to keep bandwidth for the composer, but the send transition needs
	// the thread's composer on screen in the frame the view swaps — a lazy load
	// would leave the FLIP nothing to animate.
	useEffect(() => {
		const preload = () => {
			void import("#/components/chat/chat-box");
		};
		if (typeof window !== "undefined" && "requestIdleCallback" in window) {
			const w = window as typeof window & {
				requestIdleCallback?: (
					cb: () => void,
					opts?: { timeout?: number },
				) => number;
				cancelIdleCallback?: (id: number) => void;
			};
			const idleId = w.requestIdleCallback?.(preload, { timeout: 2000 });
			return () => w.cancelIdleCallback?.(idleId);
		}
		preload();
	}, [id]);

	const currentTitle = useChatStore((s) => s.currentTitle);
	useEffect(() => {
		document.title = currentTitle ? `${currentTitle} - Siora AI` : "Siora AI";
	}, [currentTitle]);

	// "new" route: reset state immediately without auth wait.
	// Deps are [id] only — never [user?.id], so a late auth load can't re-fire
	// this with id==="new" and wipe a just-parked pendingMessage.
	useEffect(() => {
		if (id !== "new") return;
		useChatStore.getState().resetNewChat();
		lastSwitchedRef.current = { id, userId: user?.id };
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [id]);

	// Kick off the thread fetch in parallel with the auth check.
	useEffect(() => {
		if (id !== "new") prefetchThread(id);
	}, [id]);

	// Existing threads: wait for auth, then load via the store
	useEffect(() => {
		if (id === "new") return;
		if (userLoading) return;

		const currentUserId = user?.id;
		if (
			lastSwitchedRef.current?.id === id &&
			lastSwitchedRef.current?.userId === currentUserId
		) {
			return;
		}

		lastSwitchedRef.current = { id, userId: currentUserId };
		void useChatStore.getState().switchToThread(id);
	}, [id, userLoading, user?.id]);

	// Server-driven title updates.
	useEffect(() => {
		const handler = (e: Event) => {
			const custom = e as CustomEvent<{
				chatId?: string | null;
				title?: string;
			}>;
			const { chatId, title } = custom.detail ?? {};
			const cid = useChatStore.getState().currentId;
			if (chatId && cid && chatId !== cid) return;
			if (title) {
				setCurrentTitle(title);
				if (cid) updateThreadTitleLocally(cid, title);
			}
		};
		window.addEventListener("siora:title-updated", handler as EventListener);
		return () =>
			window.removeEventListener(
				"siora:title-updated",
				handler as EventListener,
			);
	}, [setCurrentTitle, updateThreadTitleLocally]);

	const isNewChatView = view === "new" && id === "new";
	// One-shot: true for ~420ms after /c/new swaps to a thread. Drives the
	// arrival fade on the thread surface; see `#/lib/use-swap-entry`.
	const arriving = useSwapEntry(!isNewChatView);

	// EXPERIMENT: the wallpaper lingers under the thread and fades out over
	// 600ms, rather than going with the /c/new screen. Two things make it visible
	// at all: the thread surface has to be transparent while it plays, and the
	// background has to outlive the arrival flag — hence a second, longer timer.
	// `null` means "not fading": on a thread opened by URL or by switching
	// threads there is nothing to fade, and the layer simply stays hidden.
	const [wallpaperFading, setWallpaperFading] = useState(false);
	useEffect(() => {
		if (!arriving) return;
		setWallpaperFading(true);
		const t = setTimeout(() => setWallpaperFading(false), 600);
		return () => clearTimeout(t);
	}, [arriving]);
	const showWallpaper = isNewChatView || wallpaperFading;

	if (threadError) return <ThreadErrorScreen />;

	return (
		// One shell for both views. The background sits here rather than inside
		// `NewChat` so it survives the swap and can fade out as the thread
		// arrives; `bg-background` underneath it is the page the picture covers.
		<div
			className={cn(
				"relative flex min-h-0 flex-1 flex-col overflow-hidden",
				// EXPERIMENT: no page colour while the wallpaper is still showing,
				// or the thread would sit on an opaque surface and hide it.
				!showWallpaper && "bg-background",
			)}
		>
			<ChatBackground fading={!isNewChatView} />

			{isNewChatView ? (
				<Suspense fallback={<div className="flex-1" />}>
					<NewChat />
				</Suspense>
			) : (
				<>
					<ResizablePanelGroup
						orientation="horizontal"
						defaultLayout={DEFAULT_SPLIT}
						className={cn(
							"relative z-10 min-h-0 flex-1",
							// EXPERIMENT: the thread used to fade in, which made it look
							// like the wallpaper was arriving with it. It is now in place
							// immediately and only the wallpaper fades, so the picture
							// reads as something being revealed underneath.
							arriving &&
								"animate-in slide-in-from-bottom-2 fill-mode-both duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none",
						)}
					>
						<ResizablePanel
							id="chat"
							minSize={30}
							className={cn("flex min-h-0", !showWallpaper && "bg-background")}
						>
							<Suspense fallback={<ThreadLoading />}>
								<ChatBox />
							</Suspense>
						</ResizablePanel>

						{!isMobile && previewOpen && (
							<ResizableHandle
								withHandle
								className="after:w-3 hover:bg-accent/40 [&>div]:bg-border [&>div]:transition-colors hover:[&>div]:bg-foreground/40"
							/>
						)}

						{!isMobile && previewOpen && (
							<ResizablePanel id="preview" minSize={22} className="flex min-h-0">
								<Suspense fallback={null}>
									<FilePreviewPane />
								</Suspense>
							</ResizablePanel>
						)}
					</ResizablePanelGroup>

					{/* On mobile there is no room to split, so the preview takes over the
					    whole app. Mounted only while open, so it can never sit invisible
					    over the chat swallowing taps. */}
					{isMobile && previewOpen && (
						<div className="fixed inset-0 z-50 flex flex-col bg-background animate-in fade-in-0 duration-150 ease-out motion-reduce:animate-none">
							<Suspense
								fallback={
									<div className="flex flex-1 items-center justify-center">
										<Loader2 className="size-6 animate-spin text-muted-foreground" />
									</div>
								}
							>
								<FilePreviewPane />
							</Suspense>
						</div>
					)}
				</>
			)}
		</div>
	);
}
