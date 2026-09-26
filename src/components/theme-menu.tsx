import { cn } from "cn";
import { useEffect, useRef, useState } from "react";
import type { Theme } from "#/components/theme-provider";
import { THEMES, useTheme } from "#/components/theme-provider";

/**
 * Miniature of a theme, in the spirit of siora-chat's swatch: a background
 * fill, a dot standing in for the accent, and a rounded card. Reads as a tiny
 * UI rather than three colour stripes.
 */
function ThemeSwatch({
	swatch,
	size = 16,
}: {
	swatch: Theme["swatch"];
	size?: number;
}) {
	return (
		<svg
			aria-hidden="true"
			className="shrink-0 overflow-hidden rounded-[4px] border border-[var(--line)]"
			height={size}
			viewBox="0 0 20 20"
			width={size}
		>
			<rect fill={swatch[0]} height="20" width="20" />
			<circle cx="7" cy="10" fill={swatch[1]} r="4" />
			<rect fill={swatch[2]} height="8" rx="1.5" width="6" x="12" y="6" />
		</svg>
	);
}

/**
 * Single entry point for theming. Replaces the old palette button + sun/moon
 * toggle pair: light and dark are now just themes in one list, so this scales
 * to `THEMES.length` options with no structural change.
 */
export function ThemeMenu() {
	const { theme, setTheme } = useTheme();
	const [mounted, setMounted] = useState(false);
	const [open, setOpen] = useState(false);
	const containerRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		setMounted(true);
	}, []);

	useEffect(() => {
		if (!open) return;

		const onPointerDown = (e: MouseEvent) => {
			if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") setOpen(false);
		};

		document.addEventListener("mousedown", onPointerDown);
		document.addEventListener("keydown", onKey);
		return () => {
			document.removeEventListener("mousedown", onPointerDown);
			document.removeEventListener("keydown", onKey);
		};
	}, [open]);

	const current = THEMES.find((t) => t.name === theme) ?? THEMES[0];

	/* Before hydration the stored theme is unknown, so render a neutral shell
     rather than a swatch that would mismatch on the server. */
	if (!mounted) {
		return (
			<div
				aria-hidden="true"
        className="h-7 w-[22px] rounded-md bg-muted/40"
			/>
		);
	}

	return (
		<div className="relative" ref={containerRef}>
			<button
				type="button"
				onClick={() => setOpen((v) => !v)}
				aria-label={`Theme: ${current.label}`}
				aria-expanded={open}
				aria-haspopup="true"
        className={cn(
          'flex h-7 items-center rounded-md px-1.5 transition-all duration-200',
          'bg-muted/40 hover:bg-muted/70 text-muted-foreground hover:text-foreground',
          open && 'bg-muted/70 text-foreground',
        )}
			>
				<ThemeSwatch size={14} swatch={current.swatch} />
			</button>

			{open ? (
				<fieldset className="absolute top-full right-0 z-50 mt-2 w-44 animate-in fade-in-0 zoom-in-95 rounded-xl border border-[var(--line)] bg-[var(--surface-strong)] p-1.5 shadow-lg backdrop-blur-xl duration-150">
					<legend className="sr-only">Theme selection</legend>
					{THEMES.map((t) => {
						const isActive = theme === t.name;
						return (
							<label
								key={t.name}
								className={cn(
									"flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors duration-150",
									"has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[var(--lagoon)]",
									isActive
										? "bg-muted/60 text-foreground"
										: "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
								)}
							>
								<input
									checked={isActive}
									className="sr-only"
									name="theme"
									onChange={() => {
										setTheme(t.name);
										setOpen(false);
									}}
									type="radio"
									value={t.name}
								/>
								<ThemeSwatch size={18} swatch={t.swatch} />
								<span className="text-xs font-medium">{t.label}</span>
								{isActive ? (
									<span className="ml-auto size-1.5 shrink-0 rounded-full bg-[var(--primary)]" />
								) : null}
							</label>
						);
					})}
				</fieldset>
			) : null}
		</div>
	);
}
