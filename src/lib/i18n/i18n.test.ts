import { describe, expect, it } from 'vitest';
import { en } from './en.js';
import { vi } from './vi.js';
import {
	DEFAULT_LOCALE,
	LOCALE_KEY,
	applyLocale,
	i18n,
	normalizeLocale,
	readStoredLocale,
	t
} from './index.svelte.js';

describe('i18n', () => {
	it('has exactly the same keys in vi and en, with no empty strings', () => {
		const enKeys = Object.keys(en).sort();
		const viKeys = Object.keys(vi).sort();
		expect(viKeys).toEqual(enKeys);
		for (const k of enKeys) {
			expect(en[k as keyof typeof en].trim().length).toBeGreaterThan(0);
			expect(vi[k as keyof typeof en].trim().length).toBeGreaterThan(0);
		}
	});

	it('keeps the same {placeholders} in both locales', () => {
		const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
		for (const k of Object.keys(en) as (keyof typeof en)[]) {
			expect(vars(vi[k]), k).toEqual(vars(en[k]));
		}
	});

	it('defaults to Vietnamese', () => {
		expect(DEFAULT_LOCALE).toBe('vi');
		expect(normalizeLocale(undefined)).toBe('vi');
		expect(normalizeLocale('fr')).toBe('vi');
		expect(normalizeLocale('en')).toBe('en');
		expect(readStoredLocale(undefined)).toBe('vi');
		expect(readStoredLocale({ getItem: () => null })).toBe('vi');
		expect(readStoredLocale({ getItem: () => 'en' })).toBe('en');
	});

	it('translates and interpolates in the active locale', () => {
		i18n.locale = 'vi';
		expect(t('play.thinking')).toBe('Đang nghĩ');
		expect(t('engine.download', { loaded: 4, total: 12 })).toBe('Đang tải máy cờ: 4/12 MB');
		i18n.locale = 'en';
		expect(t('play.thinking')).toBe('Thinking');
		expect(t('engine.download', { loaded: 4, total: 12 })).toBe(
			'Downloading the engine: 4 of 12 MB'
		);
		i18n.locale = 'vi';
	});

	it('applies the locale to <html lang> and localStorage', () => {
		const attrs: Record<string, string> = {};
		const store: Record<string, string> = {};
		const root = {
			setAttribute: (k: string, v: string) => (attrs[k] = v)
		} as unknown as HTMLElement;
		const storage = { setItem: (k: string, v: string) => (store[k] = v) };
		expect(applyLocale('en', root, storage)).toBe('en');
		expect(attrs.lang).toBe('en');
		expect(store[LOCALE_KEY]).toBe('en');
		expect(i18n.locale).toBe('en');
		expect(applyLocale('bogus', root, storage)).toBe('vi');
		expect(attrs.lang).toBe('vi');
	});
});
