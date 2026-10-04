"use client";

import { cn } from "cn";
import { Home, Loader2, MessageSquareOff } from "lucide-react";
import { lazy, Suspense, useEffect, useRef } from "react";
import { type Layout, useGroupRef, usePanelRef } from "react-resizable-panels";
import { NewChat } from "#/components/chat/new-chat";
import { Button } from "#/components/ui/button";
import {
	ResizableHandle,
	ResizablePanel,
	ResizablePanelGroup,
} from "#/components/ui/resizable";
import { useIsMobile } from "#/hooks/use-mobile";
import { goToNewChat } from "#/lib/router";
import {
	hydrateStoredPreferences,
	prefetchThread,
	useChatStore,
} from "#/lib/stores/chat";
import { useFilePreviewStore } from "#/lib/stores/file-preview";
import { useUserStore } from "#/lib/use-user";

// Chat / preview split as percentages, keyed by panel id. Deliberately NOT
// persisted: closing the preview resets the split, so each session starts from
// the same predictable ratio rather than a stale dragged value.
const DEFAULT_SPLIT: Layout = { chat: 62, preview: 38 };

// Chat engine is heavy (AI SDK + virtualizer + Markify). Client-only — never SSR.
const ChatBox = lazy(() =>
	import("#/components/chat/chat-box").then((m) => ({ default: m.ChatBox })),
);

// Preview pane + its viewers are all separate chunks — nothing here is fetched
// until a file is actually opened.
const FilePreviewPane = lazy(() =>
	import("#/components/chat/file-preview").then((m) => ({
		default: m.FilePreviewPane,
	})),
);

function ThreadErrorScreen() {
	return (
		<div className="flex flex-1 flex-col items-center justify-center gap-5 p-8 text-center">
			<div className="flex size-16 items-center justify-center rounded-2xl border border-border bg-muted">
				<MessageSquareOff className="size-8 text-muted-foreground" />
			</div>
			<div className="space-y-1.5 max-w-sm">
				<h2 className="text-base font-semibold">Chat not found</h2>
				<p className="text-sm text-muted-foreground">
					This conversation doesn&apos;t exist, was deleted, or you don&apos;t
					have access to it.
				</p>
			</div>
			<Button variant="outline" size="sm" onClick={() => goToNewChat()}>
				<Home className="size-4 mr-2" />
				Go to home
			</Button>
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
	const groupRef = useGroupRef();
	const previewPanelRef = usePanelRef();
	const lastSwitchedRef = useRef<{
		id: string;
		userId: string | undefined;
	} | null>(null);

	// The group stays mounted so closing never remounts the chat. Only the
	// preview content unmounts; the panel itself collapses to zero width, and
	// closing resets the ratio so reopening never inherits a stale dragged size.
	useEffect(() => {
		const panel = previewPanelRef.current;
		if (!panel) return;
		if (previewOpen) {
			panel.expand();
			groupRef.current?.setLayout(DEFAULT_SPLIT);
		} else {
			panel.collapse();
		}
	}, [previewOpen, previewPanelRef, groupRef]);

	// Preview is chat-scoped and ephemeral: a fresh thread or a reload starts
	// with the pane closed. Keyed on the store's currentId because chat
	// switches can happen via the store without a route change.
	useEffect(() => {
		useFilePreviewStore.getState().close();
	}, [id, chatId]);

	useEffect(() => {
		hydrateStoredPreferences();
	}, []);

	// Preload the chat engine chunk during idle.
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
			const id = w.requestIdleCallback?.(preload, { timeout: 2000 });
			return () => w.cancelIdleCallback?.(id);
		}
		preload();
	}, []);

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
	if (isNewChatView) return <NewChat />;

	if (threadError) return <ThreadErrorScreen />;

	return (
		<>
			<ResizablePanelGroup
				orientation="horizontal"
				defaultLayout={DEFAULT_SPLIT}
				groupRef={groupRef}
				className="min-h-0 flex-1"
			>
				<ResizablePanel id="chat" minSize={30} className="flex min-h-0">
					<Suspense fallback={<div className="flex-1" />}>
						<ChatBox />
					</Suspense>
				</ResizablePanel>

				<ResizableHandle
					withHandle
					className={cn(
						"after:w-3 hover:bg-accent/40 [&>div]:bg-border [&>div]:transition-colors hover:[&>div]:bg-foreground/40",
						isMobile && "hidden",
						!previewOpen && "invisible",
					)}
				/>

				<ResizablePanel
					id="preview"
					panelRef={previewPanelRef}
					collapsible
					collapsedSize={0}
					minSize={22}
					// Equal to minSize, so dragging can never collapse the panel — the
					// collapse is only ever driven by closing the preview. Without this the
					// handle can be dragged all the way to 0 and the pane becomes
					// unreachable except via a reload.
					collapsedThreshold={22}
					className={cn("flex min-h-0", isMobile && "hidden")}
				>
					{!isMobile && previewOpen ? (
						<Suspense fallback={null}>
							<FilePreviewPane />
						</Suspense>
					) : null}
				</ResizablePanel>
			</ResizablePanelGroup>

			{/* On mobile there is no room to split, so the preview takes over the
			    whole app. Mounted only while open, so it can never sit invisible
			    over the chat swallowing taps. */}
			{isMobile && previewOpen && (
				<div className="fixed inset-0 z-50 flex flex-col bg-background">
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
	);
}
