import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
	CLASSIC_THEMES,
	THEME_IDS,
	filterThemes,
	DEFAULT_THEME,
	THEMES,
	THEME_KEY,
	applyTheme,
	isThemeId,
	normalizeTheme,
	readStoredTheme
} from '#lib/themes.js';

describe('themes', () => {
	it('offers the five classic themes first', () => {
		expect(CLASSIC_THEMES.map((t) => t.id)).toEqual([
			'classic-wood',
			'sunny-meadow',
			'ocean-splash',
			'space-explorer',
			'dark-neon'
		]);
		expect(THEMES.slice(0, 5)).toEqual(CLASSIC_THEMES);
	});

	it('lists every theme id once, with styles and a pre-paint entry', () => {
		expect(THEMES.map((t) => t.id)).toEqual([...THEME_IDS]);
		expect(new Set(THEME_IDS).size).toBe(THEME_IDS.length);
		const css = readFileSync('src/routes/themes.css', 'utf8');
		const html = readFileSync('src/app.html', 'utf8');
		for (const { id } of THEMES.slice(CLASSIC_THEMES.length)) {
			expect(css).toContain(`html[data-theme='${id}'][data-resolved-mode='light']`);
			expect(css).toContain(`html[data-theme='${id}'][data-resolved-mode='dark']`);
			expect(html).toContain(`'${id}'`);
		}
	});

	it('searches by name without accents and filters by mode', () => {
		expect(filterThemes(THEMES, 'rose pine', 'all').map((t) => t.id)).toContain('rose-pine');
		expect(filterThemes(THEMES, 'han tu', 'all').map((t) => t.id)).toEqual(['han-tu']);
		expect(filterThemes(THEMES, 'dracula', 'light')).toEqual([]);
		expect(filterThemes(THEMES, 'dracula', 'dark')).toHaveLength(1);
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
