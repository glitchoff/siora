import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";

const pills = [
	{ label: "Start a chat", to: "/c/$id" as const, params: { id: "new" } },
	{ label: "Read the journal", to: "/blog" as const },
] as const;

const legal = [
	{ label: "Terms", to: "/terms" },
	{ label: "Privacy", to: "/privacy" },
	{ label: "Refund policy", to: "/refund" },
	{ label: "Contact", to: "/contact" },
] as const;

export function SiteFooter() {
	return (
		<>
			<footer className="footer-field relative isolate overflow-hidden">
				<div className="flex min-h-[240px] w-full flex-col px-4 pt-8 sm:min-h-[320px] sm:px-6 sm:pt-12">
					<div className="flex flex-col items-start text-left">
						<nav className="flex flex-wrap items-center gap-x-6 gap-y-2">
							{pills.map((pill) => (
								<Link
									key={pill.label}
									to={pill.to}
									/* The $id segment only resolves when its params are
									   passed; omitting them rendered /c/undefined. */
									params={"params" in pill ? pill.params : undefined}
									className="group/link inline-flex items-center gap-1.5 text-base font-semibold underline decoration-2 underline-offset-[6px] transition-colors focus-visible:ring-[3px] focus-visible:outline-none focus-visible:ring-[var(--footer-btn-border)]"
								>
									{pill.label}
									<ArrowUpRight className="size-4 transition-transform group-hover/link:translate-x-0.5 group-hover/link:-translate-y-0.5" />
								</Link>
							))}
						</nav>
					</div>

					<div className="mt-auto mx-auto w-full max-w-6xl">
						<p aria-hidden="true" className="footer-wordmark">
							Siora AI
						</p>
					</div>
				</div>
			</footer>

			<div className="border-t border-[var(--line)]">
				<div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
					<p>© {new Date().getFullYear()} Siora AI</p>
					<nav className="flex flex-wrap gap-x-5 gap-y-2">
						{legal.map((link) => (
							<Link
								key={link.to}
								to={link.to}
								className="transition-colors hover:text-foreground"
							>
								{link.label}
							</Link>
						))}
					</nav>
				</div>
			</div>
		</>
	);
}
