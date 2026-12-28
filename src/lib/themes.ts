import { THEME_IDS, isThemeId, type ThemeId } from '#lib/types.js';

export const THEME_KEY = 'kid-chess-theme';
export const DEFAULT_THEME: ThemeId = 'sunny-meadow';

export interface ThemeInfo {
	id: ThemeId;
	name: string;
	emoji: string;
	/** [background, light square, dark square, accent] for the gallery preview */
	swatches: [string, string, string, string];
}

export const THEMES: ThemeInfo[] = [
	{
		id: 'classic-wood',
		name: 'Classic Wood',
		emoji: '🪵',
		swatches: ['#f6efe4', '#f4e4cc', '#c5986e', '#8a4b1f']
	},
	{
		id: 'sunny-meadow',
		name: 'Sunny Meadow',
		emoji: '🌻',
		swatches: ['#f4fbdc', '#f3f7df', '#8db874', '#3d8b2f']
	},
	{
		id: 'ocean-splash',
		name: 'Ocean Splash',
		emoji: '🌊',
		swatches: ['#e6f7ff', '#e8f6fc', '#76b3cf', '#0077b6']
	},
	{
		id: 'space-explorer',
		name: 'Space Explorer',
		emoji: '🪐',
		swatches: ['#0e1230', '#dce3ff', '#7d8ec9', '#ffd166']
	},
	{
		id: 'dark-neon',
		name: 'Dark Neon',
		emoji: '🌈',
		swatches: ['#09090f', '#9ea8c4', '#525c7a', '#39ff14']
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
	try {
		storage?.setItem(THEME_KEY, theme);
	} catch {
		// Storage can be unavailable (private mode); the theme still applies for this visit.
	}
}
