import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "#/lib/utils";
import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ConnectDialog } from "#/components/ai-elements/mcp/connect-dialog.tsx";
import { CustomServerDialog } from "#/components/ai-elements/mcp/custom-server-dialog.tsx";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { Switch } from "#/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "#/components/ui/tabs";
import {
	AUTH_LABELS,
	CATALOG,
	CATEGORIES,
	type CatalogItem,
	type CategoryId,
	FEATURED_IDS,
	faviconUrl,
	TRANSPORT_LABELS,
} from "#/lib/mcp/catalogue";
import { type McpServerInfo, useMcpStore } from "#/lib/mcp/store";
import { site } from "#/lib/seo";

export const Route = createFileRoute("/(app)/apps/")({
	head: () => ({
		meta: [
			{ title: `Apps - ${site.name}` },
			{
				name: "description",
				content: `Connect ${site.name} to your favorite tools over MCP — GitHub, Dropbox, Slack, and more.`,
			},
			{ property: "og:title", content: `Apps - ${site.name}` },
			{
				property: "og:description",
				content: `Connect ${site.name} to your favorite tools over MCP.`,
			},
			{ property: "og:image", content: `${site.url}/og/apps` },
			{ name: "twitter:card", content: "summary_large_image" },
			{ name: "twitter:image", content: `${site.url}/og/apps` },
		],
	}),
	component: AppsPage,
});

interface TestResult {
	status: "testing" | "done";
	ok: boolean;
	reachable: boolean;
	hardDead: boolean;
	protocol: string | null;
	sessionDependence: string;
	toolCount: number | null;
	tools: string[];
	message: string;
	needsAuth: boolean;
}

type AuthBadge = "none" | "apiKey" | "oauth";

const authLabel = (a: AuthBadge) =>
	AUTH_LABELS[a === "apiKey" ? "apikey" : a === "none" ? "open" : "oauth"];

function AppsPage() {
	const [query, setQuery] = useState("");
	const [category, setCategory] = useState<CategoryId>("all");
	const [tab, setTab] = useState("browse");
	const [customOpen, setCustomOpen] = useState(false);
	const servers = useMcpStore((s) => s.servers);
	const refresh = useMcpStore((s) => s.refresh);
	const setOauthNotice = useMcpStore((s) => s.setOauthNotice);
	const oauthNotice = useMcpStore((s) => s.oauthNotice);

	useEffect(() => {
		void refresh();
	}, [refresh]);

	// Consume the OAuth callback redirect (`?mcpOauth=success|error&message=`):
	// surface it once as a notice, then strip it so a reload doesn't repeat it.
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const status = params.get("mcpOauth");
		if (status !== "success" && status !== "error") return;
		setOauthNotice({
			status,
			message:
				status === "error" ? (params.get("message") ?? undefined) : undefined,
		});
		const next = new URL(window.location.href);
		next.searchParams.delete("mcpOauth");
		next.searchParams.delete("message");
		window.history.replaceState(null, "", next.toString());
	}, [setOauthNotice]);

	const byId = useMemo(
		() => new Map(servers.map((s) => [s.catalogId ?? s.url, s])),
		[servers],
	);
	const filtered = useMemo(
		() => CATALOG.filter(matches(query, category)),
		[query, category],
	);
	const featured = useMemo(
		() =>
			FEATURED_IDS.map((id) => CATALOG.find((c) => c.id === id)).filter(
				Boolean,
			) as CatalogItem[],
		[],
	);

	return (
		<div className="mx-auto w-full max-w-6xl px-4 py-10">
			<header className="mb-8">
				<h1 className="text-3xl font-semibold tracking-tight">Apps</h1>
				<p className="text-muted-foreground mt-1.5 text-sm">
					Connect the tools you use and let Siora work with them.
				</p>
			</header>

			{oauthNotice && (
<div
            aria-live="polite"
            className={cn(
						"mb-6 flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm",
						oauthNotice.status === "success"
							? "border-success/30 bg-success/5 text-success"
							: "border-destructive/30 bg-destructive/5 text-destructive",
					)}
				>
					<span>
						{oauthNotice.status === "success"
							? "App authorised successfully."
							: oauthNotice.message || "App authorisation failed."}
					</span>
					<button
						type="button"
						onClick={() => setOauthNotice(null)}
						aria-label="Dismiss"
						className="shrink-0 opacity-70 transition-opacity hover:opacity-100"
					>
						<X className="size-4" />
					</button>
				</div>
			)}

			<Tabs value={tab} onValueChange={setTab}>
				<TabsList className="mb-8">
					<TabsTrigger value="browse">Discover</TabsTrigger>
					<TabsTrigger value="mine">
						My Apps
						{servers.length > 0 && (
							<span className="ml-1.5 rounded-full bg-muted px-2 py-0.5 text-[11px] tabular-nums">
								{servers.length}
							</span>
						)}
					</TabsTrigger>
				</TabsList>

				<TabsContent value="browse" className="space-y-8">
					{featured.length > 0 && (
						<section>
							<h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted-foreground">
								Featured
							</h2>
							<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
								{featured.map((item) => (
									<CatalogueCard
										key={item.id}
										item={item}
										server={byId.get(item.id) ?? null}
										large
									/>
								))}
							</div>
						</section>
					)}

					<section>
						<div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
							<Input
								value={query}
								onChange={(e) => setQuery(e.target.value)}
								placeholder="Search apps…"
								className="h-9 sm:max-w-xs"
							/>
							<div className="flex flex-wrap gap-1.5">
								{CATEGORIES.filter(
									(c) =>
										c.id === "all" || CATALOG.some((i) => i.category === c.id),
								).map((c) => (
									<button
										key={c.id}
										onClick={() => setCategory(c.id)}
										className={`rounded-full px-3 py-1.5 text-xs transition-colors ${
											category === c.id
												? "bg-foreground text-background"
												: "bg-muted text-muted-foreground hover:bg-muted/70"
										}`}
									>
										{c.label}
									</button>
								))}
							</div>
						</div>

						<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
							{filtered.map((item) => (
								<CatalogueCard
									key={item.id}
									item={item}
									server={byId.get(item.id) ?? null}
								/>
							))}
						</div>
						{filtered.length === 0 && (
							<p className="text-muted-foreground py-14 text-center text-sm">
								Nothing matches “{query}”.
							</p>
						)}
					</section>
				</TabsContent>

				<TabsContent value="mine" className="space-y-3">
					<div className="flex items-center justify-between">
						<p className="text-sm text-muted-foreground">
							{servers.length}{" "}
							{servers.length === 1 ? "connection" : "connections"}
						</p>
						<Button
							size="sm"
							variant="outline"
							onClick={() => setCustomOpen(true)}
						>
							+ Add custom server
						</Button>
					</div>
					{servers.length === 0 ? (
						<EmptyMyApps onBrowse={() => setTab("browse")} />
					) : (
						servers.map((server) => (
							<SavedServerCard key={server.id} server={server} />
						))
					)}
				</TabsContent>
			</Tabs>

			<CustomServerDialog open={customOpen} onOpenChange={setCustomOpen} />
		</div>
	);
}

function matches(
	query: string,
	category: CategoryId,
): (item: CatalogItem) => boolean {
	const q = query.trim().toLowerCase();
	return (item) => {
		if (category !== "all" && item.category !== category) return false;
		if (!q) return true;
		return (
			item.name.toLowerCase().includes(q) ||
			item.description.toLowerCase().includes(q) ||
			item.maintainer.toLowerCase().includes(q)
		);
	};
}

function AppIcon({ item, size = 40 }: { item: CatalogItem; size?: number }) {
	return (
		<div
			className="flex shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-background"
			style={{ width: size, height: size }}
		>
			<img
				src={faviconUrl(item.url, 64)}
				alt=""
				loading="lazy"
				className="size-full object-contain p-1.5"
			/>
		</div>
	);
}

function EmptyMyApps({ onBrowse }: { onBrowse: () => void }) {
	return (
		<div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed py-16 text-center">
			<p className="text-4xl">🛠️</p>
			<div>
				<p className="font-medium">No apps connected yet</p>
				<p className="text-muted-foreground mt-1 text-sm">
					Connect a tool to give Siora access to it.
				</p>
			</div>
			<Button size="sm" variant="outline" onClick={onBrowse}>
				Browse the catalogue
			</Button>
		</div>
	);
}

function CatalogueCard({
	item,
	server,
	large = false,
}: {
	item: CatalogItem;
	server: McpServerInfo | null;
	large?: boolean;
}) {
	const [dialogOpen, setDialogOpen] = useState(false);

	// "Connected" means the row exists AND auth is actually present.
	const hasCredential =
		server != null &&
		(server.authType !== "oauth" || server.oauthConnected === true);
	// "Pending" = a row exists but OAuth hasn't produced a token yet.
	const pending =
		server != null &&
		server.authType === "oauth" &&
		server.oauthConnected !== true;

	const action = pending
		? "Authorize"
		: item.auth === "oauth"
			? "Connect"
			: "Add";

	return (
		<div
			className={`group flex min-w-0 flex-col gap-3 rounded-2xl border bg-card p-4 transition-shadow hover:shadow-sm ${
				large ? "sm:p-5" : ""
			}`}
		>
			<div className="flex items-start gap-3">
				<AppIcon item={item} size={large ? 48 : 40} />
				<div className="min-w-0 flex-1">
					<div className="flex items-center gap-1.5">
						{/* The card title links to the connector's guide page. This is also
                  what puts those pages into the prerender crawl — `crawlLinks`
                  follows anchors, so an unlinked route is never prerendered. */}
						<h3 className="truncate font-medium">
							<Link
								to="/apps/$slug"
								params={{ slug: item.id }}
								className="hover:underline"
							>
								{item.name}
							</Link>
						</h3>
						{FEATURED_IDS.includes(item.id) && (
							<span className="text-amber-500" title="Featured">
								★
							</span>
						)}
					</div>
					<p className="text-muted-foreground line-clamp-2 text-xs">
						{item.description}
					</p>
				</div>
				{hasCredential && (
					<Badge variant="secondary" className="shrink-0">
						Connected
					</Badge>
				)}
				{pending && (
					<Badge
						variant="outline"
						className="shrink-0 border-amber-500/40 text-amber-600 dark:text-amber-400"
					>
						Pending auth
					</Badge>
				)}
			</div>

			<div className="flex flex-wrap gap-1.5">
				<Badge variant="outline" className="font-normal">
					{authLabel(item.auth as AuthBadge)}
				</Badge>
				<Badge variant="outline" className="font-normal">
					{TRANSPORT_LABELS[item.transport]}
				</Badge>
			</div>

			<div className="mt-auto flex items-center justify-end gap-2 pt-1">
				<Button
					size="sm"
					disabled={hasCredential}
					onClick={() => setDialogOpen(true)}
				>
					{hasCredential ? "Connected ✓" : action}
				</Button>
			</div>

			<ConnectDialog
				item={item}
				server={server}
				open={dialogOpen}
				onOpenChange={setDialogOpen}
			/>
		</div>
	);
}

function TestResultPanel({ result }: { result: TestResult }) {
	if (result.ok) {
		return (
			<div className="rounded-xl bg-muted/50 px-3 py-2.5 text-xs">
				<div className="flex flex-wrap items-center gap-x-2">
					<span className="font-medium text-green-600 dark:text-green-400">
						Connected
					</span>
					<span className="text-muted-foreground">
						{result.toolCount} tools · {result.protocol} ·{" "}
						{result.sessionDependence}
					</span>
				</div>
				{result.tools.length > 0 && (
					<ul className="text-muted-foreground mt-1.5 max-h-24 space-y-0.5 overflow-hidden">
						{result.tools.slice(0, 6).map((t) => (
							<li key={t} className="truncate font-mono text-[11px]">
								{t}
							</li>
						))}
						{result.tools.length > 6 && (
							<li className="text-[11px]">+{result.tools.length - 6} more</li>
						)}
					</ul>
				)}
			</div>
		);
	}
	if (result.hardDead)
		return (
			<p className="text-destructive rounded-xl bg-destructive/5 px-3 py-2 text-xs">
				Gone — {result.message}
			</p>
		);
	if (result.needsAuth)
		return (
			<p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
				Reachable, but needs a credential. {result.message}
			</p>
		);
	return (
		<p className="text-destructive rounded-xl bg-destructive/5 px-3 py-2 text-xs">
			{result.message}
		</p>
	);
}

function SavedServerCard({ server }: { server: McpServerInfo }) {
	const [testing, setTesting] = useState(false);
	const [result, setResult] = useState<TestResult | null>(null);
	const [confirmRemove, setConfirmRemove] = useState(false);
	const [editOpen, setEditOpen] = useState(false);
	const [reAuthing, setReAuthing] = useState(false);
	const toggle = useMcpStore((s) => s.toggle);
	const remove = useMcpStore((s) => s.remove);
	const startOauth = useMcpStore((s) => s.startOauth);

	const catalogueItem = server.catalogId
		? CATALOG.find((c) => c.id === server.catalogId)
		: null;
	const protocol =
		server.negotiatedProtocolVersion ??
		(catalogueItem ? catalogueItem.protocol : null);

	async function runTest() {
		setTesting(true);
		setResult(null);
		try {
			const res = await fetch(`/api/mcp/servers/${server.id}/verify`, {
				method: "POST",
			});
			const data = (await res.json()) as TestResult & { toolNames?: string[] };
			setResult({ ...data, status: "done", tools: data.toolNames ?? [] });
		} catch (e) {
			setResult({
				status: "done",
				ok: false,
				reachable: false,
				hardDead: false,
				protocol: null,
				sessionDependence: "unknown",
				toolCount: null,
				tools: [],
				message: e instanceof Error ? e.message : "Request failed",
				needsAuth: false,
			});
		} finally {
			setTesting(false);
		}
	}

	async function handleReAuth() {
		setReAuthing(true);
		try {
			const authUrl = await startOauth(server.id);
			if (authUrl) window.open(authUrl, "_blank", "noopener");
		} finally {
			setReAuthing(false);
		}
	}

	return (
		<>
			<div className="rounded-2xl border bg-card p-4">
				<div className="flex items-center gap-3">
					{catalogueItem ? (
						<AppIcon item={catalogueItem} />
					) : (
						<div className="flex size-10 shrink-0 items-center justify-center rounded-lg border bg-muted font-medium">
							{server.name.charAt(0)}
						</div>
					)}

					<div className="min-w-0 flex-1">
						<div className="flex items-center gap-2">
							<h3 className="truncate font-medium">{server.name}</h3>
							<Badge variant="outline" className="font-normal">
								{authLabel(server.authType as AuthBadge)}
							</Badge>
							{protocol && (
								<Badge
									variant="outline"
									className="hidden font-normal sm:inline-flex"
								>
									{protocol}
								</Badge>
							)}
						</div>
						<p className="text-muted-foreground truncate text-xs">
							{server.url}
						</p>
					</div>

					<div className="flex shrink-0 items-center gap-2">
						<span className="text-xs font-medium text-muted-foreground">
							{server.isEnabled ? "On" : "Off"}
						</span>
						<Switch
							checked={server.isEnabled}
							onCheckedChange={(v) => void toggle(server.id, v)}
						/>
					</div>
				</div>

				{result?.status === "done" && result && (
					<div className="mt-3">
						<TestResultPanel result={result} />
					</div>
				)}

				{server.lastError && (
					<p className="text-destructive mt-2 truncate text-xs">
						· {server.lastError}
					</p>
				)}

				<div className="mt-3 flex flex-wrap items-center gap-1 border-t pt-3">
					<Button
						size="sm"
						variant="outline"
						onClick={runTest}
						disabled={testing}
					>
						{testing ? "Testing…" : "Test connection"}
					</Button>
					{!server.catalogId && (
						<Button
							size="sm"
							variant="outline"
							onClick={() => setEditOpen(true)}
						>
							Edit
						</Button>
					)}
					{server.authType === "oauth" && (
						<Button
							size="sm"
							variant="ghost"
							onClick={() => void handleReAuth()}
							disabled={reAuthing}
						>
							{reAuthing ? "Reconnecting…" : "Re-auth"}
						</Button>
					)}
					<div className="ml-auto">
						{confirmRemove ? (
							<div className="flex items-center gap-2">
								<span className="text-xs text-muted-foreground">Remove?</span>
								<Button
									size="sm"
									variant="destructive"
									onClick={() => void remove(server.id)}
								>
									Yes
								</Button>
								<Button
									size="sm"
									variant="ghost"
									onClick={() => setConfirmRemove(false)}
								>
									No
								</Button>
							</div>
						) : (
							<Button
								size="sm"
								variant="ghost"
								className="text-muted-foreground hover:text-destructive"
								onClick={() => setConfirmRemove(true)}
							>
								Remove
							</Button>
						)}
					</div>
				</div>
			</div>

			<CustomServerDialog
				open={editOpen}
				onOpenChange={setEditOpen}
				server={server}
			/>
		</>
	);
}
