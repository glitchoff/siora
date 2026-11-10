"use client";

import { getStarterModes } from "#/lib/modes/catalog";
import { touchRecentAgent } from "#/lib/modes/recent-agents";
import { goToThread } from "#/lib/router";
import { useChatStore } from "#/lib/stores/chat";

/**
 * The first screen's entry points.
 *
 * `/c/new` used to offer a greeting and an empty composer, which asked a
 * visitor to invent the use case. These rows are the answer: each one is a
 * real job with a prompt already written, and clicking it starts that chat
 * immediately — the same `pendingMessage` path the composer and the agent page
 * already use, so there is nothing new between here and a running model.
 *
 * Deliberately not a card grid: a list of five short promises reads as a menu
 * of things you can have, where a grid of tiles reads as a feature catalogue.
 */
export function StarterAgents() {
	const setSelectedMode = useChatStore((s) => s.setSelectedMode);
	const modes = getStarterModes();

	if (modes.length === 0) return null;

	function start(modeId: string, prompt: string) {
		setSelectedMode(modeId);
		touchRecentAgent(modeId);
		const title = prompt.length > 50 ? `${prompt.slice(0, 47)}...` : prompt;
		goToThread({
			threadId: crypto.randomUUID(),
			title,
			pendingMessage: { text: prompt },
		});
	}

	return (
		<section className="w-full" aria-labelledby="starter-agents-heading">
			<h2
				id="starter-agents-heading"
				className="mb-2 text-center text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground/70"
			>
				Or start with one of these
			</h2>
			<ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
				{modes.map((mode) => (
					<li key={mode.id} className="min-w-0">
						<button
							type="button"
							onClick={() => start(mode.id, mode.starterPrompt ?? "")}
							className="tap-44 group flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
						>
							<span
								aria-hidden
								className={`flex size-7 shrink-0 items-center justify-center rounded-md bg-gradient-to-br ${mode.gradient} text-foreground`}
							>
								<mode.icon className="size-3.5" />
							</span>
							<span className="min-w-0 flex-1">
								<span className="block truncate text-[13px] font-medium text-foreground">
									{mode.name}
								</span>
								<span className="block truncate text-[12px] text-muted-foreground">
									{mode.tagline}
								</span>
							</span>
						</button>
					</li>
				))}
			</ul>
		</section>
	);
}
