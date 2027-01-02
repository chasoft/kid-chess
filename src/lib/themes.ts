import type { ResolvedMode } from '#lib/color-mode.js';
import { PALETTE_THEMES } from '#lib/theme-palettes.js';
import { THEME_IDS, isThemeId, type ThemeId } from '#lib/types.js';

export const THEME_KEY = 'kid-chess-theme';
export const DEFAULT_THEME: ThemeId = 'classic-wood';

export interface ThemeInfo {
	id: ThemeId;
	name: string;
	/** [background, light square, dark square, accent] for the gallery preview */
	swatches: [string, string, string, string];
	/** Light/dark modes this theme has its own colours for. */
	modes: ResolvedMode[];
}

/** The original themes. Their names and taglines are translated. */
export const CLASSIC_THEMES: ThemeInfo[] = [
	{
		id: 'classic-wood',
		name: 'Classic Wood',
		swatches: ['#f5f2ec', '#f0d9b5', '#b58863', '#8b5a2b'],
		modes: ['light', 'dark']
	},
	{
		id: 'sunny-meadow',
		name: 'Sunny Meadow',
		swatches: ['#f3f5f0', '#eeeed2', '#769656', '#4d7c3f'],
		modes: ['light', 'dark']
	},
	{
		id: 'ocean-splash',
		name: 'Ocean Splash',
		swatches: ['#f0f5f9', '#dee3e6', '#8ca2ad', '#0284c7'],
		modes: ['light', 'dark']
	},
	{
		id: 'space-explorer',
		name: 'Space Explorer',
		swatches: ['#111528', '#e2e8f0', '#64748b', '#f59e0b'],
		modes: ['light', 'dark']
	},
	{
		id: 'dark-neon',
		name: 'Dark Neon',
		swatches: ['#14171f', '#cbd5e1', '#475569', '#10b981'],
		modes: ['light', 'dark']
	}
];

const paletteThemes: ThemeInfo[] = PALETTE_THEMES.map(({ id, name, swatches }) => ({
	id,
	name,
	swatches: (swatches.light ?? swatches.dark)!,
	modes: (['light', 'dark'] as const).filter((mode) => swatches[mode])
}));

export const THEMES: ThemeInfo[] = [...CLASSIC_THEMES, ...paletteThemes];

export function themeInfo(id: ThemeId): ThemeInfo {
	return THEMES.find((theme) => theme.id === id) ?? CLASSIC_THEMES[0];
}

export function isClassicTheme(id: ThemeId): boolean {
	return CLASSIC_THEMES.some((theme) => theme.id === id);
}

/** Preview colours in `mode`, falling back to the theme's own. */
export function themeSwatches(theme: ThemeInfo, mode?: ResolvedMode): ThemeInfo['swatches'] {
	const palette = PALETTE_THEMES.find((entry) => entry.id === theme.id);
	return (mode && palette?.swatches[mode]) || theme.swatches;
}

/** Themes matching a name search and a light/dark filter. */
export function filterThemes(
	themes: ThemeInfo[],
	query: string,
	mode: ResolvedMode | 'all',
	nameOf: (theme: ThemeInfo) => string = (theme) => theme.name
): ThemeInfo[] {
	const fold = (text: string) =>
		text
			.normalize('NFD')
			.replace(/\p{Diacritic}/gu, '')
			.replace(/đ/gi, 'd')
			.toLowerCase();
	const needle = fold(query.trim());
	return themes.filter(
		(theme) =>
			(mode === 'all' || theme.modes.includes(mode)) &&
			(fold(nameOf(theme)).includes(needle) || theme.id.includes(needle))
	);
}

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
