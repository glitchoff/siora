import {
	createFileRoute,
	Link,
	notFound,
	useNavigate,
} from "@tanstack/react-router";
import {
	ArrowLeft,
	ArrowUpRight,
	CalendarClock,
	History,
	Pencil,
	Play,
	Plug,
	Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { RunRow } from "#/components/schedules/run-row";
import { Badge } from "#/components/ui/badge";
import { Button, buttonVariants } from "#/components/ui/button";
import { Card, CardContent } from "#/components/ui/card";
import { Switch } from "#/components/ui/switch";
import { getPublicModelBySlug } from "#/lib/ai/model";
import { getCatalogItem } from "#/lib/mcp/catalogue";
import { useMcpStore } from "#/lib/mcp/store";
import { useConnectionGate } from "#/lib/mcp/use-connection-gate";
import { getModeConfig } from "#/lib/modes/catalog";
import { MODE_CATEGORY_LABEL } from "#/lib/modes/types";
import { goTo, goToThread } from "#/lib/router";
import { site } from "#/lib/seo";
import { useAuthModal } from "#/lib/stores/auth-modal";
import { useChatStore } from "#/lib/stores/chat";
import { type ScheduleRowView, useAgentSchedules } from "#/lib/use-schedules";
import { useIsSubscriber, useUserStore } from "#/lib/use-user";
import { cn } from "#/lib/utils";

export const Route = createFileRoute("/(app)/agents/$agentId")({
	// Return ONLY serializable fields. The full ModeConfig carries `icon` (a
	// React forward_ref component) and `buildInstructions`/`resolveTools`
	// functions, which Seroval can't serialize — returning it here made
	// prerender 500 on every `/agents/<id>` page (`SerovalUnsupportedTypeError:
	// Symbol(react.forward_ref)`). The component re-resolves the config itself.
	loader: ({ params }) => {
		const mode = getModeConfig(params.agentId);
		if (!mode) throw notFound();
		return {
			id: mode.id,
			name: mode.name,
			tagline: mode.tagline,
			description: mode.description,
		};
	},
	// Per-agent SSG/SEO head — the pre-rendered HTML carries this page's own
	// title + description instead of the generic site defaults.
	head: ({ loaderData }) => {
		const name = loaderData?.name ?? "Agent";
		const tagline = loaderData?.tagline ?? "";
		const desc = loaderData?.description ?? "";
		return {
			meta: [
				{ title: `${name} - ${tagline} | ${site.name}` },
				{ name: "description", content: desc },
				{ property: "og:title", content: `${name} - ${tagline}` },
				{ property: "og:description", content: desc },
				{ property: "og:type", content: "profile" },
				{ name: "twitter:title", content: `${name} - ${tagline}` },
				{ name: "twitter:description", content: desc },
			],
		};
	},
	component: AgentDetailPage,
});

function AgentDetailPage() {
	const { agentId } = Route.useParams();
	// Re-resolve the full config on the client (loader only carries serializable
	// strings) — `getModeConfig` is pure data, safe in the client bundle.
	const mode = getModeConfig(agentId);
	// Every hook must run before this early return — bailing out first made the
	// hook order conditional on whether the agent exists (useHookAtTopLevel).
	const user = useUserStore((s) => s.user);
	// Country detected at the edge on sign-in; offered as the "auto" option's
	// real value so the form can show what it would pick.
	const setSelectedMode = useChatStore((s) => s.setSelectedMode);
	const navigate = useNavigate();
	// Scheduled runs are an infra feature: subscription only, not credit-gated.
	const isSubscriber = useIsSubscriber();
	const isAnon = !user || user.anon;
	const schedulable = mode?.capabilities?.schedule?.schedulable === true;

	const { data, update, del } = useAgentSchedules(agentId);

	// Required connections gate every way into a chat — the button, the
	// suggestion chips, and the schedule form. Checking only on send meant the
	// user typed a prompt, waited, and then got an error; the page knew the
	// connection was missing the whole time. The server still enforces it (a
	// stale tab can slip past), but this is the surface that should have said so.
	const mcpServers = useMcpStore((s) => s.servers);
	const gate = useConnectionGate();
	const requiredConnections = mode?.capabilities?.connections ?? [];
	const connectedIds = new Set(
		mcpServers.filter((s) => s.isEnabled).map((s) => s.catalogId ?? ""),
	);
	// Connected but switched off is a different problem from never connected:
	// the user has already done the hard part and needs a toggle, not a setup
	// flow. Naming it wrong sends them to re-add a server they already have.
	const connectedButOff = new Set(
		mcpServers.filter((s) => !s.isEnabled).map((s) => s.catalogId ?? ""),
	);
	const missingConnections = requiredConnections.filter((id) => !connectedIds.has(id));
	const disabledConnections = requiredConnections.filter(
		(id) => connectedButOff.has(id) && !connectedIds.has(id),
	);

	if (!mode) return null;

	const startChat = () => {
		if (gate.blocked(mode)) return;
		setSelectedMode(mode.id);
		goTo("/c/new");
	};

	/** Open a new chat with the prompt pre-filled and auto-sent. */
	const tryPrompt = (prompt: string) => {
		if (gate.blocked(mode)) return;
		setSelectedMode(mode.id);
		const id = crypto.randomUUID();
		const title = prompt.length > 50 ? prompt.slice(0, 47) + "..." : prompt;
		goToThread({ threadId: id, title, pendingMessage: { text: prompt } });
	};

	return (
		<div className="mx-auto w-full max-w-3xl px-4 py-8">
			<Link
				to="/agents"
				className={cn(
					buttonVariants({ variant: "ghost", size: "sm" }),
					"-ml-2 mb-6",
				)}
			>
				<ArrowLeft className="size-4" />
				All agents
			</Link>

			{/* Hero */}
			<header className="mb-6 flex flex-wrap items-start justify-between gap-4">
				<div className="flex min-w-0 items-start gap-3 sm:gap-4">
					<span
						aria-hidden
						className={`flex size-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br sm:size-14 ${mode.gradient} text-foreground`}
					>
						<mode.icon className="size-6 sm:size-7" />
					</span>
					{/* min-w-0 + wrap: "Chess Reviewer" plus a category and a Scheduled
              badge needs ~344px, and the text column is only ~216px at 320px. */}
					<div className="min-w-0">
						<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
							<h1 className="text-xl font-semibold tracking-tight break-words sm:text-2xl">
								{mode.name}
							</h1>
							<Badge variant="secondary" className="shrink-0 rounded-full">
								{MODE_CATEGORY_LABEL[mode.category]}
							</Badge>
							{schedulable && (
								<Badge variant="outline" className="shrink-0 rounded-full">
									<CalendarClock className="mr-1 size-3" aria-hidden />
									Scheduled
								</Badge>
							)}
						</div>
						<p className="mt-1 text-sm text-muted-foreground">{mode.tagline}</p>
					</div>
				</div>
			</header>

			{/* Description — the SEO body copy. */}
			<p className="text-sm leading-relaxed text-muted-foreground">
				{mode.description}
			</p>

			{/* Try this prompt — each chip opens a new chat with the prompt pre-filled
          and auto-sent, so one click demonstrates the agent. */}
			{mode.suggestions.length > 0 && (
				<div className="mt-5">
					<p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
						Try this prompt
					</p>
					<div className="flex flex-wrap gap-2">
						{mode.suggestions.map((s) => (
							<button
								key={s}
								type="button"
								onClick={() => tryPrompt(s)}
								className="tap-44 group flex h-11 items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-3 text-xs text-muted-foreground transition-colors hover:border-[var(--lagoon)]/60 hover:text-foreground md:h-8"
							>
								<span className="truncate">{s}</span>
								<ArrowUpRight
									className="size-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-60"
									aria-hidden
								/>
							</button>
						))}
					</div>
				</div>
			)}

			{/* Required connections — the agent refuses to run without these, so
          say so here rather than letting the user find out from a failed send.
          Read from the same store the Apps page uses, so it reflects a
          connection made in another tab after a refresh. */}
			{mode.capabilities?.connections?.length ? (
				<RequiredConnections
					mode={mode}
					missing={missingConnections}
					disabled={disabledConnections}
					onConnect={() => gate.blocked(mode)}
				/>
			) : null}

			{/* Primary actions */}
			{/* Full-width primary on mobile: "Chat as Chess Reviewer" plus Schedule
          is ~300px of content in a 288px column at 320px. */}
			<div className="mt-7 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
				<Button onClick={startChat} className="w-full gap-1.5 sm:w-auto">
					<Play className="size-4" aria-hidden />
					<span className="truncate">Chat as {mode.name}</span>
				</Button>

				{schedulable && (
					<Button
						variant="outline"
						onClick={() => {
							// One gate, one path. The button is never disabled: a disabled
							// control explains nothing, and "sign in" and "subscribe" need
							// different destinations. The server enforces the same rule
							// (hasSubscription), so this is only the friendly surface.
							if (isAnon) {
								useAuthModal.getState().open();
							} else if (!isSubscriber) {
								goTo("/pricing");
							} else {
								navigate({
									to: "/agents/$agentId/schedule",
									params: { agentId: mode.id },
									search: { id: undefined },
								});
							}
						}}
						className="h-11 w-full gap-1.5 sm:h-9 sm:w-auto"
					>
						<CalendarClock className="size-4" aria-hidden />
						Schedule
						{!isAnon && !isSubscriber && (
							<span className="text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
								Pro
							</span>
						)}
					</Button>
				)}
			</div>

			{/* Schedule management — schedulable + signed-in only. Editing happens on
          its own page (/agents/$agentId/schedule): a dialog is the wrong shape
          for a setup form on a phone. */}
			{schedulable && !isAnon && (
				<ScheduleBlock
					mode={mode}
					data={data}
					onOpenCreate={() =>
						navigate({
							to: "/agents/$agentId/schedule",
							params: { agentId: mode.id },
							search: { id: undefined },
						})
					}
					onOpenEdit={(s) =>
						navigate({
							to: "/agents/$agentId/schedule",
							params: { agentId: mode.id },
							search: { id: s.id },
						})
					}
					onDelete={async (s) => {
						if (window.confirm("Delete this schedule and its run history?")) {
							const res = await del(s.id);
							if (res.ok) toast.success("Schedule deleted");
							else toast.error(res.error ?? "Could not delete schedule");
						}
					}}
					onToggle={(s, on) => update(s.id, { enabled: on })}
				/>
			)}

			{/* The requirement dialog, opened by any blocked start on this page. */}
			{gate.dialog}
		</div>
	);
}

/** Shows which connectors the agent requires and whether they are usable. */
function RequiredConnections({
	mode,
	missing,
	disabled,
	onConnect,
}: {
	mode: NonNullable<ReturnType<typeof getModeConfig>>;
	missing: string[];
	disabled: string[];
	onConnect: () => void;
}) {
	const required = mode.capabilities?.connections ?? [];
	const allDisabled = missing.length > 0 && disabled.length === missing.length;

	/** "Connected · on", "Connected · off", or nothing. */
	const state = (id: string) => {
		if (missing.includes(id)) return disabled.includes(id) ? " · off" : "";
		return " · on";
	};

	return (
		<Card
			className={cn(
				"mt-5",
				missing.length > 0 ? "border-[var(--lagoon)]/40 bg-[var(--lagoon)]/5" : undefined,
			)}
		>
			<CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
				<div className="min-w-0">
					<p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-medium">
						<Plug className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
						{required.length === 1 ? "Needs one connection" : "Needs connections"}
						{required.map((id) => (
							<Badge
								key={id}
								variant={missing.includes(id) ? "outline" : "secondary"}
								className="shrink-0 rounded-full font-normal"
							>
								{getCatalogItem(id)?.name ?? id}
								{state(id)}
							</Badge>
						))}
					</p>
					<p className="mt-1 text-xs text-muted-foreground">
						{missing.length === 0
							? "Connected and on. This agent can read from it."
							: allDisabled
								? "It is connected but switched off. Turn it on and the agent can run."
								: `${mode.name} reads from it directly. Without it the agent will not run — it cannot do its job on guesses.`}
					</p>
				</div>
				{missing.length > 0 && (
					<button
						type="button"
						onClick={onConnect}
						className={cn(
							buttonVariants({ variant: "outline", size: "sm" }),
							"h-11 w-full shrink-0 gap-1.5 sm:h-9 sm:w-auto",
						)}
					>
						<Plug className="size-3.5" aria-hidden />
						{allDisabled ? "Turn on" : "Connect"}
					</button>
				)}
			</CardContent>
		</Card>
	);
}

function ScheduleBlock({
	mode,
	data,
	onOpenCreate,
	onOpenEdit,
	onDelete,
	onToggle,
}: {
	mode: NonNullable<ReturnType<typeof getModeConfig>>;
	data: ReturnType<typeof useAgentSchedules>["data"];
	onOpenCreate: () => void;
	onOpenEdit: (s: ScheduleRowView) => void;
	onDelete: (s: ScheduleRowView) => void;
	onToggle: (s: ScheduleRowView, on: boolean) => void;
}) {
	return (
		<section className="mt-8">
			<div className="mb-3 flex items-center justify-between">
				<h2 className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
					<CalendarClock className="size-3.5" aria-hidden />
					Schedules
				</h2>
				{data && data.cap > 0 && (
					<span className="text-xs text-muted-foreground">
						{data.usedToday}/{data.cap} used today
					</span>
				)}
			</div>

			{data?.schedules && data.schedules.length > 0 ? (
				<div className="space-y-2">
					{data.schedules.map((s) => (
						<ScheduleCard
							key={s.id}
							schedule={s}
							onEdit={() => onOpenEdit(s)}
							onDelete={() => onDelete(s)}
							onToggle={(on) => onToggle(s, on)}
						/>
					))}
				</div>
			) : (
				<Card className="border-dashed">
					<CardContent className="flex flex-col items-center gap-3 py-8 text-center">
						<CalendarClock
							className="size-6 text-muted-foreground/60"
							aria-hidden
						/>
						<div>
							<p className="text-sm font-medium">No schedule yet</p>
							<p className="mt-1 text-xs text-muted-foreground">
								Set a recurring run for {mode.name}.
							</p>
						</div>
						<Button size="sm" onClick={onOpenCreate}>
							Create schedule
						</Button>
					</CardContent>
				</Card>
			)}

			{data?.runs && data.runs.length > 0 && (
				<section className="mt-6">
					<h3 className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
						<History className="size-3.5" aria-hidden />
						Recent runs
					</h3>
					<div className="space-y-2">
						{data.runs.map((r) => (
							<RunRow key={r.id} run={r} />
						))}
					</div>
				</section>
			)}
		</section>
	);
}

function ScheduleCard({
	schedule,
	onEdit,
	onDelete,
	onToggle,
}: {
	schedule: ScheduleRowView;
	onEdit: () => void;
	onDelete: () => void;
	onToggle: (on: boolean) => void;
}) {
	const held = schedule.lastStatus === "held";
	const next = new Date(schedule.nextRunAt).toLocaleString(undefined, {
		weekday: "short",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
	return (
		<Card className={held ? "border-destructive/50" : undefined}>
			{/* Mobile: header stacked, actions on their own row. Desktop: side by
          side. A plain `flex` here overflowed a 320px card — the four controls
          need ~278px inside ~240px of card content. */}
			<CardContent className="flex flex-col gap-3 py-4 md:flex-row md:flex-wrap md:items-center md:justify-between">
				<div className="min-w-0">
					<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
						<p className="font-medium capitalize">{schedule.cadence}</p>
						<span className="shrink-0 text-muted-foreground text-sm">
							{schedule.timeLocal}
						</span>
						{held && (
							<Badge variant="destructive" className="shrink-0 rounded-full">
								Held
							</Badge>
						)}
						{!schedule.enabled && !held && (
							<Badge variant="outline" className="shrink-0 rounded-full">
								Paused
							</Badge>
						)}
					</div>
					<p className="mt-1 text-xs text-muted-foreground">
						Next run: {next} ({schedule.timezone})
					</p>
					<p className="mt-0.5 text-xs break-words text-muted-foreground">
						Model:{" "}
						{schedule.model
							? (getPublicModelBySlug(schedule.model)?.label ?? schedule.model)
							: "agent default"}
					</p>
					{held && (
						<p className="mt-1 text-xs text-destructive">
							This schedule paused itself after a failed run. Toggle it back on
							to resume.
						</p>
					)}
				</div>
				<div className="flex flex-wrap items-center gap-2 md:flex-nowrap">
					<div className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
						<span>Active</span>
						<Switch
							checked={schedule.enabled}
							onCheckedChange={onToggle}
							aria-label="Toggle schedule"
						/>
					</div>
					<Button
						variant="ghost"
						size="sm"
						className="h-11 flex-1 gap-1.5 sm:flex-none md:h-8"
						onClick={onEdit}
					>
						<Pencil className="size-3.5" aria-hidden />
						Edit
					</Button>
					<Button
						variant="ghost"
						size="sm"
						className="h-11 flex-1 gap-1.5 text-destructive hover:bg-destructive/10 hover:text-destructive sm:flex-none md:h-8"
						onClick={onDelete}
					>
						<Trash2 className="size-3.5" aria-hidden />
						Delete
					</Button>
				</div>
			</CardContent>
		</Card>
	);
}
