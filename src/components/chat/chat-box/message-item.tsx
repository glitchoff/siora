"use client";

import { Link } from "@tanstack/react-router";
import type { UIMessage } from "ai";
import {
	Check,
	ChevronDown,
	ChevronUp,
	Copy,
	FileArchiveIcon,
	FileAudioIcon,
	FileCodeIcon,
	FileSpreadsheetIcon,
	FileTextIcon,
	FileVideoIcon,
	GitFork,
	Loader2,
	RotateCcw,
} from "lucide-react";
/**
 * Memoized renderer for a single chat message.
 *
 * The custom comparator is the performance core of the message list: during
 * streaming only the last message's parts actually change, so the comparator
 * shallow-checks part types/text and deep-checks tool state to skip
 * re-rendering every other bubble on each delta.
 */
import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import {
	Message,
	MessageAction,
	MessageActions,
	MessageContent,
	MessageResponse,
	MessageToolbar,
} from "#/components/ai-elements/message";
import {
	GroupedToolParts,
	groupMessageParts,
	isToolPart,
	ToolPartAppWrapper,
	ToolPartContent,
} from "#/components/ai-elements/tool-part";
import { TaskCard } from "#/components/ai-elements/tool-renderers-sandbox";
import { ChatImageGallery } from "#/components/chat/chat-images";
import { MessageAnalyticsModal } from "#/components/chat/message-analytics-modal";
import { MessageFeedbackDialog } from "#/components/chat/message-feedback-dialog";
import {
	Attachment,
	AttachmentContent,
	AttachmentDescription,
	AttachmentMedia,
	AttachmentTitle,
	AttachmentTrigger,
} from "#/components/ui/attachment";
import { goToThread } from "#/lib/router";
import { useChatStore } from "#/lib/stores/chat";
import { useHapticMoment } from "#/lib/use-haptics";
import {
	type ChatMessagePart,
	type ChatOutlineSegment,
	type GroupedToolsSegment,
	type ImageSegment,
	type SinglePartSegment,
	textOf,
	USER_MESSAGE_MAX_HEIGHT,
} from "./types";

type MessageStatus = "submitted" | "streaming" | "ready" | "error";

/** Picks an icon for a file attachment from its media type. */
function AttachmentTypeIcon({ mediaType }: { mediaType?: string }) {
	const mt = mediaType ?? "";
	if (mt.startsWith("audio/")) return <FileAudioIcon />;
	if (mt.startsWith("video/")) return <FileVideoIcon />;
	if (mt.includes("zip") || mt.includes("compressed") || mt.includes("tar"))
		return <FileArchiveIcon />;
	if (mt.includes("csv") || mt.includes("spreadsheet") || mt.includes("excel"))
		return <FileSpreadsheetIcon />;
	if (
		mt.includes("javascript") ||
		mt.includes("typescript") ||
		mt.includes("json") ||
		mt.includes("html") ||
		mt.includes("python") ||
		mt.includes("xml") ||
		mt.includes("yaml")
	) {
		return <FileCodeIcon />;
	}
	return <FileTextIcon />;
}

type BranchInfo = {
	/** Optional: this is cast out of loosely-typed message metadata, so a
	 *  branch row with a null parent thread yields no id here. */
	threadId?: string;
	threadTitle: string;
	messageId: string;
	clonedMessageId?: string;
} | null;

type MessageItemProps = {
	message: UIMessage;
	isLastAssistant: boolean;
	isUser: boolean;
	status: MessageStatus;
	isCopied: boolean;
	onCopy: (messageId: string, text: string) => void;
	regenerate?: (options?: { messageId?: string }) => Promise<void> | void;
	onBranch: (messageId: string) => void;
	isBranching: boolean;
	branchingInProgress: boolean;
};

function useTextContent(message: UIMessage): string {
	return useMemo(() => textOf(message), [message]);
}

/**
 * Splits a message's parts into renderable segments: consecutive tools are
 * grouped into one card, consecutive image files collapse into one gallery,
 * everything else renders individually.
 */
function useSegments(
	message: UIMessage,
	isMessageStreaming: boolean,
): ChatOutlineSegment[] {
	return useMemo(() => {
		const grouped = groupMessageParts(
			message.parts as ChatMessagePart[] | undefined,
			isMessageStreaming,
		) as (GroupedToolsSegment | SinglePartSegment)[];

		const isImageFile = (part?: ChatMessagePart) =>
			part?.type === "file" &&
			!!part.url &&
			part.mediaType?.startsWith("image/");
		const isSinglePart = (
			seg: GroupedToolsSegment | SinglePartSegment,
		): seg is SinglePartSegment => seg.type === "single-part";

		const out: ChatOutlineSegment[] = [];
		let i = 0;
		while (i < grouped.length) {
			const seg = grouped[i];
			if (!(isSinglePart(seg) && isImageFile(seg.part))) {
				out.push(seg);
				i++;
				continue;
			}
			const images = [
				{
					url: seg.part.url!,
					filename: seg.part.filename,
					mediaType: seg.part.mediaType,
				},
			];
			let j = i + 1;
			while (j < grouped.length) {
				const cur = grouped[j];
				if (!(isSinglePart(cur) && isImageFile(cur.part))) break;
				images.push({
					url: cur.part.url!,
					filename: cur.part.filename,
					mediaType: cur.part.mediaType,
				});
				j++;
			}
			out.push({ type: "images", images, key: `images-${seg.key}` });
			i = j;
		}
		return out;
	}, [message.parts, isMessageStreaming]);
}

/** Toolbar actions for a message: copy, regenerate, branch, analytics, feedback. */
function MessageActionsRow({
	message,
	isUser,
	isLastAssistant,
	status,
	textContent,
	isCopied,
	onCopy,
	regenerate,
	onBranch,
	isBranching,
	branchingInProgress,
}: MessageItemProps & { textContent: string }) {
	const currentId = useChatStore((s) => s.currentId);
	const haptic = useHapticMoment();

	return (
		<MessageActions>
			<MessageAction
				tooltip="Copy message"
				onClick={() => {
					haptic("tap");
					onCopy(message.id, textContent);
				}}
			>
				{isCopied ? (
					<Check className="size-3.5 text-success" />
				) : (
					<Copy className="size-3.5" />
				)}
			</MessageAction>

			{!isUser && isLastAssistant && regenerate && (
				<MessageAction
					tooltip="Regenerate response"
					onClick={() => {
						if (status !== "streaming" && status !== "submitted") {
							regenerate({ messageId: message.id });
						}
					}}
					disabled={status === "streaming" || status === "submitted"}
				>
					<RotateCcw className="size-3.5" />
				</MessageAction>
			)}

			<MessageAction
				tooltip="Branch conversation from here"
				onClick={() => onBranch(message.id)}
				disabled={
					branchingInProgress ||
					status === "streaming" ||
					status === "submitted"
				}
			>
				{isBranching ? (
					<Loader2 className="size-3.5 animate-spin" />
				) : (
					<GitFork className="size-3.5" />
				)}
			</MessageAction>

			{!isUser && <MessageAnalyticsModal message={message} />}

			{!isUser && currentId && (
				<MessageFeedbackDialog message={message} threadId={currentId} />
			)}
		</MessageActions>
	);
}

/** Collapsible user bubble body with fade-out and Show more/less toggle. */
function UserBubble({ segments }: { segments: ChatOutlineSegment[] }) {
	const [isExpanded, setIsExpanded] = useState(false);
	const [exceedsMaxHeight, setExceedsMaxHeight] = useState(false);
	const contentRef = useRef<HTMLDivElement>(null);

	const textSegment = segments.find(
		(s): s is SinglePartSegment =>
			s.type === "single-part" && s.part.type === "text",
	);
	const images = segments
		.filter((s): s is ImageSegment => s.type === "images")
		.flatMap((s) => s.images);
	const files = segments.filter(
		(s): s is SinglePartSegment =>
			s.type === "single-part" && s.part.type === "file" && !!s.part.url,
	);

	const textKey = textSegment?.part.text ?? "";
	useEffect(() => {
		if (!contentRef.current) return;
		setExceedsMaxHeight(
			contentRef.current.scrollHeight > USER_MESSAGE_MAX_HEIGHT,
		);
	}, [textKey]);

	if (!textSegment && files.length === 0 && images.length === 0) return null;

	return (
		<>
			{textSegment && (
				<>
					<div className="relative">
						<div
							ref={contentRef}
							className={
								!isExpanded && exceedsMaxHeight
									? "max-h-[125px] overflow-hidden"
									: undefined
							}
						>
							<MessageResponse>{textSegment.part.text ?? ""}</MessageResponse>
						</div>
						{!isExpanded && exceedsMaxHeight && (
							<div className="absolute bottom-0 left-0 right-0 h-10 bg-gradient-to-t from-secondary to-transparent pointer-events-none" />
						)}
					</div>
					{exceedsMaxHeight && (
						<button
							onClick={() => setIsExpanded(!isExpanded)}
							aria-expanded={isExpanded}
							className="mt-1 inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground cursor-pointer"
						>
							<span>{isExpanded ? "Show less" : "Show more"}</span>
							{isExpanded ? (
								<ChevronUp className="size-3" />
							) : (
								<ChevronDown className="size-3" />
							)}
						</button>
					)}
				</>
			)}
			{images.length > 0 && <ChatImageGallery images={images} />}
			{files.map(({ part }) => (
				<Attachment key={part.url} orientation="vertical">
					<AttachmentTrigger
						aria-label={`Preview ${part.filename ?? "attachment"}`}
					/>
					<AttachmentMedia variant="icon">
						<AttachmentTypeIcon mediaType={part.mediaType} />
					</AttachmentMedia>
					<AttachmentContent>
						<AttachmentTitle>{part.filename ?? "Attachment"}</AttachmentTitle>
						<AttachmentDescription>{part.mediaType}</AttachmentDescription>
					</AttachmentContent>
				</Attachment>
			))}
		</>
	);
}

/** Tool-ish parts whose deep state the memo comparator must inspect. */
function isStatefulToolPart(type: string | undefined): boolean {
	return (
		!!type &&
		type !== "tool-call" &&
		type !== "tool-result" &&
		(type === "dynamic-tool" || type.startsWith("tool-"))
	);
}

/**
 * A persisted background-task result. A real thread message (assistant role,
 * `task-result` part), so it keeps its place in history across reloads.
 */
function TaskResultPart({ part }: { part: any }) {
	const threadId = useChatStore((s) => s.currentId);
	const status = part?.status;
	return (
		<TaskCard
			taskId={String(part?.taskId ?? "")}
			label={String(part?.label ?? part?.taskId ?? "Task")}
			status={
				status === "succeeded" ||
				status === "failed" ||
				status === "cancelled" ||
				status === "timed_out" ||
				status === "lost"
					? status
					: "running"
			}
			tail={part?.tail}
			threadId={threadId}
		/>
	);
}

/** Renders a non-user (assistant) segment: text, attachment, tool card, or gallery. */
function AssistantSegment({
	segment,
	isMessageStreaming,
}: {
	segment: ChatOutlineSegment;
	isMessageStreaming: boolean;
}) {
	if (segment.type === "grouped-tools") {
		return (
			<GroupedToolParts
				isStreaming={isMessageStreaming}
				parts={segment.parts}
			/>
		);
	}
	if (segment.type === "images") {
		return (
			<MessageContent>
				<ChatImageGallery images={segment.images} />
			</MessageContent>
		);
	}
	const part = segment.part;

	if (part.type === "text") {
		return (
			<MessageContent aria-live="polite">
				<MessageResponse isStreaming={isMessageStreaming}>
					{part.text ?? ""}
				</MessageResponse>
			</MessageContent>
		);
	}

	if (part.type === "file" && part.url) {
		const isImage = part.mediaType?.startsWith("image/");
		return (
			<MessageContent>
				<div className="mt-2">
					<Attachment orientation="vertical">
						<AttachmentMedia variant={isImage ? "image" : "icon"}>
							{isImage ? (
								<img
									alt={part.filename ?? "Image"}
									className="size-full object-cover"
									src={part.url}
								/>
							) : (
								<AttachmentTypeIcon mediaType={part.mediaType} />
							)}
						</AttachmentMedia>
						<AttachmentContent>
							<AttachmentTitle>{part.filename ?? "Attachment"}</AttachmentTitle>
							<AttachmentDescription>{part.mediaType}</AttachmentDescription>
						</AttachmentContent>
					</Attachment>
				</div>
			</MessageContent>
		);
	}

	if (part.type === "task-result") {
		// A background task finished and wrote itself into the thread. Rendered as
		// the same card the live tool part uses, so history and live agree.
		return <TaskResultPart part={part} />;
	}

	if (isToolPart(part)) {
		return (
			<Fragment>
				<ToolPartContent part={part} />
				<ToolPartAppWrapper part={part} />
			</Fragment>
		);
	}

	return <ToolPartAppWrapper part={part} />;
}

/**
 * Renders one message bubble (user or assistant), its toolbar, and its
 * branch-origin link. Memoized — see the comparator below for what triggers
 * a re-render during streaming.
 */
export const MessageItem = memo(function MessageItem(props: MessageItemProps) {
	const { message, isLastAssistant, isUser, status } = props;

	const currentMetadata = useChatStore((s) => s.currentMetadata);
	const branchInfo = currentMetadata?.branchedFrom as BranchInfo;
	/* Hoisted so the narrowing survives into the onClick closure below. */
	const branchThreadId = branchInfo?.threadId;
	const isBranchPoint = branchInfo && message.id === branchInfo.clonedMessageId;

	const textContent = useTextContent(message);

	const isMessageStreaming =
		isLastAssistant && (status === "streaming" || status === "submitted");

	const hasToolPart = useMemo(
		() =>
			(message.parts as ChatMessagePart[] | undefined)?.some((part) =>
				isToolPart(part),
			) ?? false,
		[message.parts],
	);

	const segments = useSegments(message, isMessageStreaming);

	return (
		<div
			id={`msg-${message.id}`}
			className="w-full min-w-0 px-1 py-3 sm:px-2 md:px-3 rounded-xl transition-all duration-300"
		>
			<Message
				from={message.role}
				className={hasToolPart ? "max-w-full" : undefined}
			>
				{isUser ? (
					<MessageContent>
						<UserBubble segments={segments} />
					</MessageContent>
				) : (
					segments.map((segment) => (
						<AssistantSegment
							key={segment.key}
							segment={segment}
							isMessageStreaming={isMessageStreaming}
						/>
					))
				)}

				{!isMessageStreaming && (
					<MessageToolbar
						className={`mt-1 flex w-full items-center ${
							isUser ? "justify-end" : "justify-start"
						}`}
					>
						<MessageActionsRow {...props} textContent={textContent} />
					</MessageToolbar>
				)}

				{isBranchPoint && branchThreadId && (
					<div className="mt-3 mb-1 flex items-center justify-center">
						<Link
							to="/c/$id"
							params={{ id: branchThreadId }}
							hash={`msg-${branchInfo.messageId}`}
							onClick={(e) => {
								e.preventDefault();
								goToThread({
									threadId: branchThreadId,
									title: branchInfo.threadTitle,
									href: `/c/${branchThreadId}#msg-${branchInfo.messageId}`,
								});
							}}
							className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/65 hover:bg-accent/80 px-3 py-1.5 text-xs font-medium text-muted-foreground transition-all hover:text-foreground hover:shadow-xs cursor-pointer"
						>
							<GitFork className="size-3.5 rotate-180 text-primary" />
							<span>Branched from:</span>
							<span className="font-semibold truncate max-w-[200px]">
								{branchInfo.threadTitle || "Original Chat"}
							</span>
						</Link>
					</div>
				)}
			</Message>
		</div>
	);
}, areMessageItemsEqual);

function areMessageItemsEqual(
	prev: MessageItemProps,
	next: MessageItemProps,
): boolean {
	if (prev.message.id !== next.message.id) return false;
	if (prev.message.role !== next.message.role) return false;

	const a = (prev.message.parts ?? []) as ChatMessagePart[];
	const b = (next.message.parts ?? []) as ChatMessagePart[];
	if (a.length !== b.length) return false;

	for (let i = 0; i < a.length; i++) {
		if (a[i].type !== b[i].type || a[i].text !== b[i].text) return false;
		if (isStatefulToolPart(a[i].type)) {
			const toolA = a[i] as Record<string, unknown>;
			const toolB = b[i] as Record<string, unknown>;
			if (toolA.state !== toolB.state) return false;
			if (JSON.stringify(toolA.input) !== JSON.stringify(toolB.input))
				return false;
			if (JSON.stringify(toolA.output) !== JSON.stringify(toolB.output))
				return false;
			if (toolA.errorText !== toolB.errorText) return false;
		}
	}

	return (
		prev.isLastAssistant === next.isLastAssistant &&
		(prev.status === "streaming") === (next.status === "streaming") &&
		prev.isCopied === next.isCopied &&
		prev.isBranching === next.isBranching &&
		prev.branchingInProgress === next.branchingInProgress &&
		prev.onCopy === next.onCopy &&
		prev.onBranch === next.onBranch
	);
}
