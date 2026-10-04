"use client";

import {
	ExternalLink,
	Link2,
	MessageSquareText,
	ShieldAlert,
} from "lucide-react";
/**
 * ElicitationCard — surfaces MCP elicitation requests inline in the chat.
 *
 * The server pushes `chat:elicitation` frames over the WebSocket; this card
 * renders as a normal (non-modal) card in the message list. Three modes:
 * approval (Deny / Allow once / Allow always), form (schema fields), and URL
 * (consent + open). The answer is sent back over the same WebSocket via
 * `answerElicitation`.
 */
import { useEffect, useMemo, useState } from "react";
import { Button } from "#/components/ui/button";
import { Checkbox } from "#/components/ui/checkbox";
import { Input } from "#/components/ui/input";
import { Label } from "#/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "#/components/ui/select";
import { Textarea } from "#/components/ui/textarea";
import { cn } from "#/lib/utils";
import type { ActiveElicitation } from "./use-chat-controller";

type FormValue = string | number | boolean | string[];

type ElicitParams = {
	approval?: boolean;
	mode?: string;
	message?: string;
	url?: string;
	tool?: {
		serverName?: string;
		toolName?: string;
		args?: Record<string, unknown>;
	};
	requestedSchema?: JsonSchema;
};

export function ElicitationCard({
	active,
	position,
	total,
	onAnswer,
}: {
	active: ActiveElicitation;
	position: number;
	total: number;
	onAnswer: (
		id: string,
		action: "accept" | "decline" | "cancel",
		content?: Record<string, FormValue>,
	) => void;
}) {
	const [values, setValues] = useState<Record<string, FormValue>>({});
	const [urlConsent, setUrlConsent] = useState(false);
	const [urlOpened, setUrlOpened] = useState(false);
	const [submitting, setSubmitting] = useState(false);

	const params = active.request.params as ElicitParams | undefined;
	const isApprovalMode = params?.approval === true;
	const isUrlMode = !isApprovalMode && params?.mode === "url";
	const isFormMode = !isApprovalMode && !isUrlMode && !!params?.requestedSchema;

	// Prefill defaults when a new request arrives.
	useEffect(() => {
		setValues(prefillDefaults(params?.requestedSchema));
		setUrlConsent(false);
		setUrlOpened(false);
		setSubmitting(false);
	}, [active.id]); // eslint-disable-line react-hooks/exhaustive-deps

	const fields = useMemo(
		() =>
			isFormMode
				? buildFields(params.requestedSchema, values, (n, v) =>
						setValues((p) => ({ ...p, [n]: v })),
					)
				: null,
		[isFormMode, params, values], // eslint-disable-line react-hooks/exhaustive-deps
	);

	function answer(
		action: "accept" | "decline" | "cancel",
		content?: Record<string, FormValue>,
	) {
		setSubmitting(true);
		onAnswer(active.id, action, content);
	}

	function submitForm() {
		if (!isFormMode) return;
		const schema = params.requestedSchema;
		const required = schema?.required ?? [];
		const content: Record<string, FormValue> = {};
		for (const [name, value] of Object.entries(values)) {
			if (value === undefined || value === "") continue;
			content[name] = value;
		}
		if (required.some((k: string) => content[k] === undefined)) {
			void answer("decline");
			return;
		}
		void answer("accept", content);
	}

	function openUrl() {
		if (!isUrlMode || !urlConsent) return;
		window.open(params.url, "_blank", "noopener,noreferrer");
		setUrlOpened(true);
	}

	function approve(decision: "allow-once" | "allow-always") {
		void answer("accept", { decision });
	}

	const approvalTool = params?.tool;
	const title = isApprovalMode
		? "Approve tool call?"
		: isUrlMode
			? "Open external link?"
			: "Additional input required";
	const Icon = isApprovalMode
		? ShieldAlert
		: isUrlMode
			? Link2
			: MessageSquareText;

	return (
		<div className="w-full rounded-xl border border-border bg-card p-4 shadow-sm">
			<div className="flex items-start gap-2.5">
				<Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
				<div className="min-w-0 flex-1">
					<div className="flex items-center justify-between gap-2">
						<div className="flex items-center gap-2">
							<h3 className="text-sm font-semibold">{title}</h3>
							{total > 1 && (
								<span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-muted-foreground">
									{position} / {total}
								</span>
							)}
						</div>
						<div className="flex items-center gap-2">
							{isApprovalMode && approvalTool && (
								<div className="flex items-center gap-2 text-xs text-muted-foreground">
									<span>{approvalTool.serverName}</span>
									<code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px]">
										{approvalTool.toolName}
									</code>
								</div>
							)}
						</div>
					</div>
					<p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
						{params?.message}
					</p>

					{isApprovalMode &&
						approvalTool?.args &&
						Object.keys(approvalTool.args).length > 0 && (
							<details className="group mt-2">
								<summary className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">
									Input
								</summary>
								<pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-muted/40 p-3 font-mono text-[11px] text-muted-foreground">
									{JSON.stringify(approvalTool.args, null, 2)}
								</pre>
							</details>
						)}

					{isApprovalMode && (
						<p className="mt-2 text-xs text-muted-foreground">
							&quot;Allow always&quot; saves a policy so this tool won&apos;t
							ask again — change it anytime in Settings → MCP Policies.
						</p>
					)}

					{isFormMode && <div className="mt-3">{fields}</div>}

					{isUrlMode && params?.url && (
						<div className="mt-3 space-y-3">
							<div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm">
								<ExternalLink className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
								<span className="break-all font-mono text-xs text-muted-foreground">
									{params.url}
								</span>
							</div>
							<label
								htmlFor={`elicitation-url-${active.id}`}
								className="flex cursor-pointer items-start gap-2 text-sm"
							>
								<Checkbox
									id={`elicitation-url-${active.id}`}
									checked={urlConsent}
									onCheckedChange={(c) => setUrlConsent(!!c)}
								/>
								<span>
									I understand this opens in a new tab on{" "}
									<strong>{safeHost(params.url)}</strong> and I will finish the
									action there.
								</span>
							</label>
						</div>
					)}
				</div>
			</div>

			<div className={cn("mt-3 flex flex-wrap items-center justify-end gap-2")}>
				<Button
					variant="outline"
					disabled={submitting}
					onClick={() => void answer("decline")}
				>
					{isApprovalMode ? "Deny" : "Decline"}
				</Button>
				{isApprovalMode && (
					<>
						<Button
							variant="secondary"
							disabled={submitting}
							onClick={() => approve("allow-once")}
						>
							Allow once
						</Button>
						<Button
							disabled={submitting}
							onClick={() => approve("allow-always")}
						>
							Allow always
						</Button>
					</>
				)}
				{isFormMode && (
					<Button disabled={submitting} onClick={submitForm}>
						Submit
					</Button>
				)}
				{isUrlMode &&
					(!urlOpened ? (
						<Button disabled={submitting || !urlConsent} onClick={openUrl}>
							Open URL
						</Button>
					) : (
						<Button disabled={submitting} onClick={() => void answer("accept")}>
							I&apos;ve completed it
						</Button>
					))}
			</div>
		</div>
	);
}

function safeHost(url: string): string {
	try {
		return new URL(url).host;
	} catch {
		return url;
	}
}

type JsonSchemaProp = {
	title?: string;
	description?: string;
	type?: string;
	format?: string;
	default?: unknown;
	enum?: unknown[];
	oneOf?: Array<{ const?: unknown; title?: string }>;
	items?: { enum?: unknown[] };
	properties?: Record<string, JsonSchemaProp>;
	required?: string[];
};

type JsonSchema = {
	properties?: Record<string, JsonSchemaProp>;
	required?: string[];
};

function prefillDefaults(schema: JsonSchema | undefined): Record<string, FormValue> {
	const out: Record<string, FormValue> = {};
	if (!schema?.properties) return out;
	for (const [name, prop] of Object.entries(schema.properties)) {
		if (prop.default !== undefined) {
			out[name] = Array.isArray(prop.default)
				? (prop.default as unknown[]).map((d) => d as string)
				: (prop.default as FormValue);
		}
	}
	return out;
}

function buildFields(
	schema: JsonSchema | undefined,
	values: Record<string, FormValue>,
	onChange: (name: string, value: FormValue) => void,
) {
	if (!schema?.properties) return null;
	const props = schema.properties;
	const order = schema.required ?? Object.keys(props);
	return (
		<div className="space-y-3">
			{order.map((name: string) =>
				props[name] ? (
					<FieldRenderer
						key={name}
						name={name}
						prop={props[name]}
						value={values[name]}
						onChange={onChange}
					/>
				) : null,
			)}
		</div>
	);
}

function FieldRenderer({
	name,
	prop,
	value,
	onChange,
}: {
	name: string;
	prop: JsonSchemaProp;
	value: FormValue | undefined;
	onChange: (name: string, value: FormValue) => void;
}) {
	const title = prop.title ?? name;

	const label = (
		<Label className="mb-1 block text-xs font-medium">{title}</Label>
	);

	// Single-select enum.
	if (prop.enum && prop.type === "string") {
		return (
			<div>
				{label}
				<Select
					value={typeof value === "string" ? value : ""}
					onValueChange={(v) => v != null && onChange(name, v)}
				>
					<SelectTrigger className="w-full">
						<SelectValue placeholder="Choose…" />
					</SelectTrigger>
					<SelectContent>
						{prop.enum.map((opt) => (
							<SelectItem key={String(opt)} value={String(opt)}>
								{String(opt)}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
		);
	}

	// Single-select enum via oneOf consts.
	if (prop.oneOf && prop.type === "string") {
		const options = prop.oneOf.map((o) => ({
			value: String(o.const),
			label: String(o.title ?? o.const ?? ""),
		}));
		return (
			<div>
				{label}
				<Select
					value={typeof value === "string" ? value : ""}
					onValueChange={(v) => v != null && onChange(name, v)}
				>
					<SelectTrigger className="w-full">
						<SelectValue placeholder="Choose…" />
					</SelectTrigger>
					<SelectContent>
						{options.map((o: { value: string; label: string }) => (
							<SelectItem key={o.value} value={String(o.value)}>
								{o.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>
		);
	}

	// Multi-select enum (array of strings).
	if (prop.type === "array" && Array.isArray(prop.items?.enum)) {
		const current = Array.isArray(value) ? (value as string[]) : [];
		return (
			<div>
				{label}
				<div className="space-y-1.5">
					{prop.items.enum.map((opt) => (
						<label
							key={String(opt)}
							htmlFor={`${name}-${String(opt)}`}
							className="flex cursor-pointer items-center gap-2 text-sm"
						>
							<Checkbox
								id={`${name}-${String(opt)}`}
								checked={current.includes(String(opt))}
								onCheckedChange={(c) =>
									onChange(
										name,
										c
											? [...current, String(opt)]
											: current.filter((v) => v !== String(opt)),
									)
								}
							/>
							{String(opt)}
						</label>
					))}
				</div>
			</div>
		);
	}

	// Boolean.
	if (prop.type === "boolean") {
		return (
			<div>
				{label}
				<label
					htmlFor={`${name}-bool`}
					className="flex cursor-pointer items-center gap-2 text-sm"
				>
					<Checkbox
						id={`${name}-bool`}
						checked={value === true}
						onCheckedChange={(c) => onChange(name, c === true)}
					/>
					{prop.description ?? "Yes"}
				</label>
			</div>
		);
	}

	// Number / integer.
	if (prop.type === "number" || prop.type === "integer") {
		return (
			<div>
				{label}
				<Input
					type="number"
					placeholder={prop.description ?? ""}
					value={typeof value === "number" ? value : ((value as string) ?? "")}
					onChange={(e) =>
						onChange(
							name,
							e.target.value === ""
								? ("" as FormValue)
								: Number(e.target.value),
						)
					}
				/>
			</div>
		);
	}

	// String (or fallback).
	if (
		prop.type === "string" ||
		prop.format === "email" ||
		prop.format === "uri"
	) {
		return (
			<div>
				{label}
				{prop.format === "email" || prop.format === "uri" ? (
					<Input
						type={prop.format === "email" ? "email" : "url"}
						placeholder={prop.description ?? ""}
						value={(value as string) ?? ""}
						onChange={(e) => onChange(name, e.target.value)}
					/>
				) : (
					<Textarea
						rows={
							prop.description?.length && prop.description.length > 80 ? 3 : 2
						}
						placeholder={prop.description ?? ""}
						value={(value as string) ?? ""}
						onChange={(e) => onChange(name, e.target.value)}
					/>
				)}
			</div>
		);
	}

	return (
		<div>
			{label}
			<Input
				placeholder={prop.description ?? ""}
				value={(value as string) ?? ""}
				onChange={(e) => onChange(name, e.target.value)}
			/>
		</div>
	);
}
