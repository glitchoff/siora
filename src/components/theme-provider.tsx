import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";

type Mode = "light" | "dark";

export type ThemeName = "ink-light" | "ink-dark";

export type Theme = {
	name: ThemeName;
	label: string;
	/** Drives the `.dark` class, so light/dark variants are just themes. */
	mode: Mode;
	/** [background, accent, surface] — drives the picker swatch. */
	swatch: [string, string, string];
};

/**
 * Adding a theme is two steps: a `[data-theme='<name>']` block in styles.css
 * and an entry here. Nothing else needs to change.
 */
export const THEMES: Theme[] = [
	{
		name: "ink-light",
		label: "Ink Light",
		mode: "light",
		swatch: ["#f6f8fb", "#4f46e5", "#ffffff"],
	},
	{
		name: "ink-dark",
		label: "Ink Dark",
		mode: "dark",
		swatch: ["#000000", "#818cf8", "#131316"],
	},
];

export const DEFAULT_THEME: ThemeName = "ink-light";

export function getTheme(name: string): Theme | undefined {
	return THEMES.find((t) => t.name === name);
}

type ThemeProviderProps = {
	children: React.ReactNode;
	defaultTheme?: ThemeName;
	storageKey?: string;
};

type ThemeProviderState = {
	theme: ThemeName;
	/** Derived from the active theme, not stored separately. */
	mode: Mode;
	setTheme: (theme: ThemeName) => void;
};

const ThemeProviderContext = createContext<ThemeProviderState | undefined>(
	undefined,
);

function readStored(key: string, allowed: string[]): string | undefined {
	if (typeof window === "undefined") return undefined;
	const stored = window.localStorage.getItem(key);
	if (stored && allowed.includes(stored)) return stored;
	return undefined;
}

export function ThemeProvider({
	children,
	defaultTheme = DEFAULT_THEME,
	storageKey = "siora-theme",
}: ThemeProviderProps) {
	const [theme, setThemeState] = useState<ThemeName>(defaultTheme);

	/* Adopt a stored theme on mount, falling back to the OS preference. The old
     `:mode` key is honoured too so existing visitors keep their choice. */
	useEffect(() => {
		const names = THEMES.map((t) => t.name);
		const stored = readStored(`${storageKey}:theme`, names);
		if (stored) {
			setThemeState(stored as ThemeName);
			return;
		}

		const legacyMode = readStored(`${storageKey}:mode`, ["light", "dark"]);
		const wantsDark =
			(legacyMode as Mode | undefined) ??
			(window.matchMedia("(prefers-color-scheme: dark)").matches
				? "dark"
				: "light");
		const match = THEMES.find((t) => t.mode === wantsDark);
		if (match) setThemeState(match.name);
	}, [storageKey]);

	const mode = getTheme(theme)?.mode ?? "light";

	useEffect(() => {
		const root = document.documentElement;
		root.dataset.theme = theme;
		root.classList.toggle("dark", mode === "dark");
	}, [theme, mode]);

	const setTheme = useCallback(
		(next: ThemeName) => {
			window.localStorage.setItem(`${storageKey}:theme`, next);
			setThemeState(next);
		},
		[storageKey],
	);

	const value = useMemo(
		() => ({ theme, mode, setTheme }),
		[theme, mode, setTheme],
	);

	return (
		<ThemeProviderContext.Provider value={value}>
			{children}
		</ThemeProviderContext.Provider>
	);
}

export function useTheme() {
	const context = useContext(ThemeProviderContext);
	if (!context) {
		throw new Error("useTheme must be used within a ThemeProvider");
	}
	return context;
}
