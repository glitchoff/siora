/**
 * The agent schedule editor.
 *
 * Extracted from the agent route so both the inline card and the full-page
 * route (`/agents/$agentId/schedule`) share one implementation. It owns its own
 * submitting state; the caller supplies persistence via `onSubmit`.
 */

import { Loader2Icon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
	ModeInputsForm,
	missingRequired,
	withDefaults,
} from "#/components/agents/mode-inputs-form";
import { Button } from "#/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "#/components/ui/card";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { Switch } from "#/components/ui/switch";
import { Textarea } from "#/components/ui/textarea";
import { publicModels } from "#/lib/ai/model";
import { accessPlanFromBilling, canAccess } from "#/lib/ai/pricing";
import type { ModeInputSpec } from "#/lib/modes/types";
import type { ScheduleRowView } from "#/lib/use-schedules";
import { useBilling } from "#/lib/use-user";

export function ScheduleEditor({
	modeName,
	defaultModel,
	actions,
	inputs,
	schedule,
	defaultTimezone,
	detectedCountry,
	atScheduleLimit = false,
	scheduleCap,
	onSubmit,
	onCancel,
}: {
	modeName: string;
	/** The agent's own model — the default when the schedule has none yet. */
	defaultModel?: string;
	actions: string[];
	// The real spec type — a hand-rolled subset silently dropped `kind` and
	// `autoDetect`, so the newspaper's form rendered as generic text inputs.
	inputs: ModeInputSpec[];
	schedule: ScheduleRowView | null;
	defaultTimezone: string;
	/** Detected country, shown on the "detect automatically" option. */
	detectedCountry?: string;
	/**
	 * The user already holds the maximum number of enabled schedules. Only
	 * blocks *creating* — editing an existing one is always allowed, since it
	 * does not add a timer.
	 */
	atScheduleLimit?: boolean;
	/** The cap itself, for the message. */
	scheduleCap?: number;
	onSubmit: (body: {
		trigger: {
			cadence: "daily" | "weekly";
			timeLocal: string;
			weekday?: number;
			timezone: string;
			country?: string;
		};
		action: { type: string; prompt?: string; params?: Record<string, unknown> };
		model: string;
		inputs?: Record<string, unknown>;
		keepHistory?: boolean;
	}) => Promise<void>;
	onCancel: () => void;
}) {
	const billing = useBilling();
	// Mirrors the server's model-access rule (subscription OR positive balance),
	// so the list only offers models the run will actually be allowed to use.
	const accessPlan = accessPlanFromBilling(billing);
	const usableModels = publicModels.filter((m) =>
		canAccess(m.tier, accessPlan),
	);

	const [cadence, setCadence] = useState<"daily" | "weekly">(
		schedule?.cadence ?? "daily",
	);
	const [weekday, setWeekday] = useState(schedule?.weekday ?? 0);
	const [timeLocal, setTimeLocal] = useState(schedule?.timeLocal ?? "08:00");
	const [timezone, setTimezone] = useState(
		schedule?.timezone ?? defaultTimezone,
	);
	// A scheduled run has no user at run time to pick a model (ask.md A-6), so
	// the model is chosen here and stored on the schedule. Falls back to the
	// agent's own model, then to the first model the user can actually access.
	// An existing schedule can hold a model the user has since lost access to
	// (cancelled + spent the balance), so it is only adopted if still usable —
	// otherwise the picker would render blank and silently save it back.
	const [model, setModel] = useState(() => {
		const stored = schedule?.model;
		if (stored && usableModels.some((m) => m.value === stored)) return stored;
		return defaultModel ?? usableModels[0]?.value ?? "";
	});
	const [actionType, setActionType] = useState(
		schedule?.action?.type ?? actions[0] ?? "prompt",
	);
	const [prompt, setPrompt] = useState(schedule?.action?.prompt ?? "");
	const [keepHistory, setKeepHistory] = useState(
		schedule?.keepHistory ?? false,
	);
	const [fieldValues, setFieldValues] = useState<Record<string, string>>(() =>
		schedule?.inputs
			? Object.fromEntries(
					Object.entries(schedule.inputs).map(([k, v]) => [k, String(v)]),
				)
			: {},
	);
	const [submitting, setSubmitting] = useState(false);

	const actionLabel = (a: string) =>
		a.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

	async function handleSubmit() {
		// Require every input marked `required` to have a value before submitting.
		const missing = missingRequired(inputs, fieldValues);
		if (missing.length > 0) {
			toast.error(`Please fill in: ${missing.map((m) => m.label).join(", ")}`);
			return;
		}
		setSubmitting(true);
		try {
			await onSubmit({
				trigger: {
					cadence,
					timeLocal,
					weekday: cadence === "weekly" ? weekday : undefined,
					timezone,
				},
				action:
					actionType === "prompt"
						? { type: "prompt", prompt: prompt || `Run ${modeName}` }
						: { type: actionType },
				// Always sent: the run resolves this model, never the chat default.
				model,
				// Always include select-with-options inputs, defaulting to their first
				// option when untouched — so a schedule created before an input spec
				// existed still stores a deterministic value (e.g. platform).
				inputs:
					inputs.length > 0 ? withDefaults(inputs, fieldValues) : undefined,
				keepHistory,
			});
		} finally {
			setSubmitting(false);
		}
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>{schedule ? "Edit schedule" : "New schedule"}</CardTitle>
				<CardDescription>
					{schedule
						? "Update the recurring run for"
						: "Set a recurring run for"}{" "}
					{modeName}.
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-5">
				{inputs.length > 0 && (
					<div className="space-y-2">
						<Label>Setup</Label>
						<ModeInputsForm
							specs={inputs}
							values={fieldValues}
							onChange={setFieldValues}
							detectedCountry={detectedCountry}
						/>
					</div>
				)}

				<div>
					<Label htmlFor="schedule-model">Model</Label>
					<p className="mt-0.5 text-xs text-muted-foreground">
						Used for every run. Scheduled runs always cost 1 credit plus the
						model's usage.
					</p>
					<Select value={model} onValueChange={(v) => setModel(v ?? "")}>
						<SelectTrigger id="schedule-model" className="mt-1 w-full">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{usableModels.map((m) => (
								<SelectItem key={m.value} value={m.value}>
									{m.label}
									{m.tier === "pro" ? " · Pro" : ""}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>

				<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div>
						<Label>Frequency</Label>
						<Select
							value={cadence}
							onValueChange={(v) => setCadence(v as "daily" | "weekly")}
						>
							<SelectTrigger className="mt-1 w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="daily">Daily</SelectItem>
								<SelectItem value="weekly">Weekly</SelectItem>
							</SelectContent>
						</Select>
					</div>
					<div>
						<Label>Time</Label>
						<Input
							type="time"
							className="mt-1"
							value={timeLocal}
							onChange={(e) => setTimeLocal(e.target.value)}
						/>
					</div>
				</div>

				{cadence === "weekly" && (
					<div>
						<Label>Day of week</Label>
						<Select
							value={String(weekday)}
							onValueChange={(v) => setWeekday(Number(v))}
						>
							<SelectTrigger className="mt-1 w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{[
									"Sunday",
									"Monday",
									"Tuesday",
									"Wednesday",
									"Thursday",
									"Friday",
									"Saturday",
								].map((d, i) => (
									<SelectItem key={d} value={String(i)}>
										{d}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
				)}

				<div>
					<Label>Timezone</Label>
					<Input
						className="mt-1"
						value={timezone}
						onChange={(e) => setTimezone(e.target.value)}
					/>
				</div>

				<div className="space-y-3">
					<Label>What to run</Label>
					{actions.length > 0 && (
						<Select
							value={actionType}
							onValueChange={(v) => setActionType(v ?? "prompt")}
						>
							<SelectTrigger className="mt-1 w-full">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{actions.map((a) => (
									<SelectItem key={a} value={a}>
										{actionLabel(a)}
									</SelectItem>
								))}
								<SelectItem value="prompt">Custom prompt</SelectItem>
							</SelectContent>
						</Select>
					)}
					{actionType === "prompt" && (
						<Textarea
							placeholder="e.g. Review my last game and give one thing to focus on…"
							value={prompt}
							onChange={(e) => setPrompt(e.target.value)}
						/>
					)}
				</div>

				<div className="flex items-center justify-between gap-3 rounded-lg border bg-muted/30 px-3 py-2.5">
					<div>
						<p className="text-sm font-medium">Keep run history</p>
						<p className="text-xs text-muted-foreground">
							Reuse one thread across runs so {modeName} remembers past reviews
							and your replies.
						</p>
					</div>
					<Switch
						checked={keepHistory}
						onCheckedChange={setKeepHistory}
						aria-label="Keep run history"
					/>
				</div>

				<div className="flex items-center justify-end gap-2 pt-2">
					{/* Creating a new schedule at the cap is refused up front — the
					    server enforces the same limit, so this is a courtesy, not the
					    guard. Editing is always allowed: it adds no timer. */}
					{!schedule && atScheduleLimit ? (
						<p className="mr-auto text-xs text-muted-foreground">
							{scheduleCap ?? 5} active schedules is the limit. Pause or delete one
							first.
						</p>
					) : null}
					<Button variant="ghost" size="sm" onClick={onCancel}>
						Cancel
					</Button>
					<Button
						size="sm"
						onClick={handleSubmit}
						disabled={submitting || (!schedule && atScheduleLimit)}
					>
						{submitting ? (
							<Loader2Icon size={14} className="animate-spin" aria-hidden />
						) : null}
						{schedule ? "Save changes" : "Create schedule"}
					</Button>
				</div>
			</CardContent>
		</Card>
	);
}
