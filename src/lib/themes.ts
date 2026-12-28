import { THEME_IDS, isThemeId, type ThemeId } from '#lib/types.js';

export const THEME_KEY = 'kid-chess-theme';
export const DEFAULT_THEME: ThemeId = 'classic-wood';

export interface ThemeInfo {
	id: ThemeId;
	name: string;
	tagline: string;
	/** [background, light square, dark square, accent] for the gallery preview */
	swatches: [string, string, string, string];
}

export const THEMES: ThemeInfo[] = [
	{
		id: 'classic-wood',
		name: 'Classic Wood',
		tagline: 'Warm maple & walnut',
		swatches: ['#f5f2ec', '#f0d9b5', '#b58863', '#8b5a2b']
	},
	{
		id: 'sunny-meadow',
		name: 'Sunny Meadow',
		tagline: 'Tournament sage & cream',
		swatches: ['#f3f5f0', '#eeeed2', '#769656', '#4d7c3f']
	},
	{
		id: 'ocean-splash',
		name: 'Ocean Splash',
		tagline: 'Crisp ice & slate blue',
		swatches: ['#f0f5f9', '#dee3e6', '#8ca2ad', '#0284c7']
	},
	{
		id: 'space-explorer',
		name: 'Space Explorer',
		tagline: 'Starlight & midnight indigo',
		swatches: ['#111528', '#e2e8f0', '#64748b', '#f59e0b']
	},
	{
		id: 'dark-neon',
		name: 'Dark Neon',
		tagline: 'Charcoal & electric emerald',
		swatches: ['#14171f', '#cbd5e1', '#475569', '#10b981']
	}
];

export { THEME_IDS, isThemeId };

export function normalizeTheme(value: unknown): ThemeId {
	return isThemeId(value) ? value : DEFAULT_THEME;
}

export function readStoredTheme(storage: Pick<Storage, 'getItem'> | undefined): ThemeId {
	try {
		return normalizeTheme(storage?.getItem(THEME_KEY));
	} catch {
		return DEFAULT_THEME;
	}
}

export function applyTheme(
	theme: ThemeId,
	root: HTMLElement = document.documentElement,
	storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage
): void {
	root.setAttribute('data-theme', theme);
	const info = THEMES.find((t) => t.id === theme);
	if (info && typeof document !== 'undefined') {
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute('content', info.swatches[3]);
	}
	try {
		storage?.setItem(THEME_KEY, theme);
	} catch {
		// Storage can be unavailable (private mode); the theme still applies for this visit.
	}
}
