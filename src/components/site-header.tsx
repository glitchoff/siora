import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { useState } from "react";
import { SioraMark } from "#/components/siora-mark";
import { ThemeMenu } from "#/components/theme-menu";
import { Button } from "#/components/ui/button";

const navLinks = [{ label: "About", to: "/about" }] as const;

export function SiteLogo() {
	return (
		<Link to="/c/$id" params={{ id: "new" }} className="flex items-center gap-2.5">
			<SioraMark className="h-7 w-auto text-[var(--lagoon)]" />
			<span className="text-lg font-bold tracking-tight text-foreground">
				Siora AI
			</span>
		</Link>
	);
}

export function SiteHeader({ showSignIn = true }: { showSignIn?: boolean }) {
	const [open, setOpen] = useState(false);

	return (
		<header className="sticky top-0 z-50 border-b border-[var(--line)] bg-[var(--header-bg)] backdrop-blur-xl">
			<div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
				<SiteLogo />

				<nav className="hidden items-center gap-1 md:flex">
					{navLinks.map((link) => (
						<Link
							key={link.to}
							to={link.to}
							className="rounded-full px-3.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-[var(--link-bg-hover)] hover:text-foreground"
							activeOptions={{ exact: true }}
						>
							{link.label}
						</Link>
					))}
				</nav>

				<div className="ml-auto flex items-center gap-1.5">
					<ThemeMenu />
					{showSignIn ? (
						<Button
							variant="ghost"
							size="sm"
							className="hidden rounded-full sm:inline-flex"
							render={<Link to="/login" />}
						>
							Sign in
						</Button>
					) : null}
					<Button
						size="sm"
						className="hidden rounded-full sm:inline-flex"
						render={<Link to="/c/$id" params={{ id: "new" }} />}
					>
						Get Started
						<ArrowUpRight className="size-4" />
					</Button>

					<Button
						variant="ghost"
						size="icon"
						aria-label={open ? "Close menu" : "Open menu"}
						className="md:hidden"
						onClick={() => setOpen((v) => !v)}
					>
						{open ? <X className="size-5" /> : <Menu className="size-5" />}
					</Button>
				</div>
			</div>

			{open ? (
				<div className="border-t border-[var(--line)] bg-[var(--header-bg)] px-4 pt-2 pb-4 backdrop-blur-xl md:hidden">
					<nav className="flex flex-col gap-1">
						{navLinks.map((link) => (
							<Link
								key={link.to}
								to={link.to}
								onClick={() => setOpen(false)}
								className="rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-[var(--link-bg-hover)] hover:text-foreground"
							>
								{link.label}
							</Link>
						))}
						{showSignIn ? (
							<Link
								to="/login"
								onClick={() => setOpen(false)}
								className="rounded-xl px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-[var(--link-bg-hover)] hover:text-foreground"
							>
								Sign in
							</Link>
						) : null}
						<Link
							to="/c/$id"
							params={{ id: "new" }}
							onClick={() => setOpen(false)}
							className="mt-1 rounded-xl bg-[var(--lagoon-deep)] px-3 py-2.5 text-center text-sm font-semibold text-white"
						>
							Get Started
						</Link>
					</nav>
				</div>
			) : null}
		</header>
	);
}
