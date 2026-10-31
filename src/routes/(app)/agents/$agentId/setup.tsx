import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, Check, Loader2Icon } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
	ModeInputsForm,
	missingRequired,
	withDefaults,
} from "#/components/agents/mode-inputs-form";
import { Badge } from "#/components/ui/badge";
import { Button, buttonVariants } from "#/components/ui/button";
import { Card, CardContent } from "#/components/ui/card";
import { getModeConfig } from "#/lib/modes/catalog";
import { goToThread } from "#/lib/router";
import { site } from "#/lib/seo";
import { useAuthModal } from "#/lib/stores/auth-modal";
import { useChatStore } from "#/lib/stores/chat";
import { useUserStore } from "#/lib/use-user";
import { cn } from "#/lib/utils";

/**
 * The agent's setup form, as a page.
 *
 * It used to live in a dialog on the agent page, which is the wrong shape: these
 * are the first choices a user has to make before the agent will do anything
 * useful, and on a phone a dialog means a cramped, scrolling box with the
 * keyboard covering half of it. A page gives every field a full-width row and
 * leaves room for the description under it.
 */
export const Route = createFileRoute("/(app)/agents/$agentId/setup")({
	loader: ({ params }) => {
		const mode = getModeConfig(params.agentId);
		if (!mode) throw notFound();
		return { id: mode.id, name: mode.name, tagline: mode.tagline };
	},
	head: ({ loaderData }) => {
		const name = loaderData?.name ?? "Agent";
		return {
			meta: [{ title: `Set up ${name} | ${site.name}` }],
		};
	},
	component: AgentSetupPage,
});

function AgentSetupPage() {
	const { agentId } = Route.useParams();
	const mode = getModeConfig(agentId);

	const user = useUserStore((s) => s.user);
	const detectedCountry = useUserStore((s) => s.country);
	const setSelectedMode = useChatStore((s) => s.setSelectedMode);
	const isAnon = !user || user.anon;

	const specs = mode?.capabilities?.inputs ?? [];

	// Seeded once from the defaults; the form owns the state after that.
	const [values, setValues] = useState(() =>
		withDefaults(specs, detectedCountry ? { country: detectedCountry } : {}),
	);
	const [starting, setStarting] = useState(false);

	const missing = useMemo(
		() => missingRequired(specs, values),
		[specs, values],
	);
	const ready = missing.length === 0;

	if (!mode) return null;

	if (isAnon) {
		return (
			<div className="mx-auto w-full max-w-2xl px-4 py-10">
				<Card>
					<CardContent className="flex flex-col items-start gap-3 py-6">
						<p className="text-sm text-muted-foreground">
							Sign in to set up this agent.
						</p>
						<Button size="sm" onClick={() => useAuthModal.getState().open()}>
							Sign in
						</Button>
					</CardContent>
				</Card>
			</div>
		);
	}

	/** Open a chat with the agent selected and its setup already applied. */
	const start = async () => {
		if (!ready) {
			toast.error(`Fill in ${missing.map((m) => m.label).join(", ")} first.`);
			return;
		}
		setStarting(true);
		setSelectedMode(mode.id);
		const id = crypto.randomUUID();
		// The setup travels as the opening message so the model gets it as context
		// rather than as hidden state it cannot see.
		const lines = specs
			.map((s) => {
				const v = values[s.key];
				return v ? `${s.label}: ${v}` : null;
			})
			.filter(Boolean);
		goToThread({
			threadId: id,
			title: mode.name,
			pendingMessage: {
				text: `Set this up and give me the first one.\n\n` + lines.join("\n"),
			},
		});
		setStarting(false);
	};

	return (
		<div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-10">
			<Link
				to="/agents/$agentId"
				params={{ agentId: mode.id }}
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
					Set up {mode.name}
				</h1>
				<p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">
					{mode.tagline}. These choices are used every time it runs — you can
					change them later.
				</p>
			</header>

			<div className="space-y-8">
				<section>
					<ModeInputsForm
						specs={specs}
						values={values}
						onChange={setValues}
						detectedCountry={detectedCountry ?? undefined}
					/>
				</section>

				<section className="border-t border-border/60 pt-6">
					{missing.length > 0 && (
						<p className="mb-3 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
							Still needed:
							{missing.map((m) => (
								<Badge key={m.key} variant="secondary" className="rounded-full">
									{m.label}
								</Badge>
							))}
						</p>
					)}
					<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
						<Link
							to="/agents/$agentId"
							params={{ agentId: mode.id }}
							className={cn(
								buttonVariants({ variant: "ghost" }),
								"h-11 justify-center sm:h-10 sm:w-auto",
							)}
						>
							Cancel
						</Link>
						<Button
							className="h-11 gap-1.5 sm:h-10"
							onClick={start}
							disabled={starting || !ready}
						>
							{starting ? (
								<Loader2Icon className="size-4 animate-spin" aria-hidden />
							) : (
								<Check className="size-4" aria-hidden />
							)}
							Save and start
						</Button>
					</div>
				</section>
			</div>
		</div>
	);
}
