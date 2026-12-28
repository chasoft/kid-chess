import { describe, expect, it } from 'vitest';
import {
	DEFAULT_THEME,
	THEMES,
	THEME_KEY,
	applyTheme,
	isThemeId,
	normalizeTheme,
	readStoredTheme
} from '#lib/themes.js';

describe('themes', () => {
	it('offers five distinct themes', () => {
		expect(THEMES.map((t) => t.id)).toEqual([
			'classic-wood',
			'sunny-meadow',
			'ocean-splash',
			'space-explorer',
			'dark-neon'
		]);
	});

	it('validates and normalizes theme ids', () => {
		expect(isThemeId('dark-neon')).toBe(true);
		expect(isThemeId('hotdog')).toBe(false);
		expect(normalizeTheme('ocean-splash')).toBe('ocean-splash');
		expect(normalizeTheme(null)).toBe(DEFAULT_THEME);
	});

	it('reads the stored theme safely', () => {
		expect(readStoredTheme({ getItem: () => 'classic-wood' })).toBe('classic-wood');
		expect(readStoredTheme({ getItem: () => 'bogus' })).toBe(DEFAULT_THEME);
		expect(readStoredTheme(undefined)).toBe(DEFAULT_THEME);
		expect(
			readStoredTheme({
				getItem: () => {
					throw new Error('blocked');
				}
			})
		).toBe(DEFAULT_THEME);
	});

	it('applies a theme to the root and persists it', () => {
		const attrs: Record<string, string> = {};
		const store: Record<string, string> = {};
		const root = {
			setAttribute: (k: string, v: string) => (attrs[k] = v)
		} as unknown as HTMLElement;
		applyTheme('space-explorer', root, { setItem: (k, v) => (store[k] = v) });
		expect(attrs['data-theme']).toBe('space-explorer');
		expect(store[THEME_KEY]).toBe('space-explorer');
	});
});
