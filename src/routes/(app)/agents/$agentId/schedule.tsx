import {
	createFileRoute,
	Link,
	notFound,
	useNavigate,
} from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import { ScheduleEditor } from "#/components/agents/schedule-editor";
import { buttonVariants } from "#/components/ui/button";
import { getModeConfig } from "#/lib/modes/catalog";
import { site } from "#/lib/seo";
import { useAuthModal } from "#/lib/stores/auth-modal";
import { type ScheduleRowView, useAgentSchedules } from "#/lib/use-schedules";
import { useUserStore } from "#/lib/use-user";
import { cn } from "#/lib/utils";

/**
 * The agent's schedule editor, as a page.
 *
 * It was a dialog on the agent page. On a phone that meant a max-h-[85vh]
 * scrolling box with the keyboard over half of it, wrapping a setup form that
 * is the whole point of the interaction. A page gives each field a full-width
 * row, which is also what `/schedules/new` already does for generic schedules.
 *
 * `?id=` edits an existing schedule; no id creates one.
 */
export const Route = createFileRoute("/(app)/agents/$agentId/schedule")({
	validateSearch: (search: Record<string, unknown>) => ({
		id: typeof search.id === "string" && search.id ? search.id : undefined,
	}),
	loader: ({ params }) => {
		const mode = getModeConfig(params.agentId);
		if (!mode) throw notFound();
		return { id: mode.id, name: mode.name };
	},
	head: ({ loaderData }) => ({
		meta: [{ title: `Schedule ${loaderData?.name ?? "agent"} | ${site.name}` }],
	}),
	component: AgentSchedulePage,
});

function AgentSchedulePage() {
	const { agentId } = Route.useParams();
	const { id: editingId } = Route.useSearch();
	const navigate = useNavigate();
	const mode = getModeConfig(agentId);

	const user = useUserStore((s) => s.user);
	const detectedCountry = useUserStore((s) => s.country);
	const isAnon = !user || user.anon;

	const { data, create, update } = useAgentSchedules(agentId);
	const editing = editingId
		? ((data?.schedules.find((s) => s.id === editingId) ??
				null) as ScheduleRowView | null)
		: null;

	if (!mode) return null;

	const backTo = {
		to: "/agents/$agentId" as const,
		params: { agentId: mode.id },
	};

	if (isAnon) {
		return (
			<div className="mx-auto w-full max-w-2xl px-4 py-10">
				<p className="text-sm text-muted-foreground">
					Sign in to schedule this agent.
				</p>
				<button
					type="button"
					onClick={() => useAuthModal.getState().open()}
					className={cn(buttonVariants({ size: "sm" }), "mt-3 h-11 sm:h-9")}
				>
					Sign in
				</button>
			</div>
		);
	}

	return (
		<div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-10">
			<Link
				to={backTo.to}
				params={backTo.params}
				className={cn(
					buttonVariants({ variant: "ghost", size: "sm" }),
					"-ml-2 mb-6",
				)}
			>
				<ArrowLeft className="size-4" aria-hidden />
				{mode.name}
			</Link>

			<header className="mb-8">
				<h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
					{editing ? "Edit schedule" : "Schedule"} {mode.name}
				</h1>
				<p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">
					{editing ? "Update the recurring run for" : "Set a recurring run for"}{" "}
					{mode.name}.
				</p>
			</header>

			<ScheduleEditor
				modeName={mode.name}
				defaultModel={mode.model}
				actions={mode.capabilities?.schedule?.actions ?? []}
				inputs={mode.capabilities?.inputs ?? []}
				schedule={editing}
				defaultTimezone={
					data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
				}
				detectedCountry={detectedCountry ?? undefined}
				atScheduleLimit={
					(data?.enabledSchedules ?? 0) >= (data?.scheduleCap ?? 5)
				}
				scheduleCap={data?.scheduleCap}
				onSubmit={async (body) => {
					const res = editing?.id
						? await update(editing.id, body)
						: await create(body);
					if (res.ok) {
						toast.success(
							editing?.id ? "Schedule updated" : "Schedule created",
						);
						navigate(backTo);
					} else {
						toast.error(res.error ?? "Could not save schedule");
					}
				}}
				onCancel={() => navigate(backTo)}
			/>
		</div>
	);
}
