import { en, type MessageKey } from './en.js';
import { vi } from './vi.js';
import { DEFAULT_LOCALE, LOCALE_KEY, LOCALES, isLocale, type Locale } from './types.js';

export { DEFAULT_LOCALE, LOCALE_KEY, LOCALES, isLocale, type Locale, type MessageKey };

const MESSAGES: Record<Locale, Record<MessageKey, string>> = { vi, en };

export const LOCALES_INFO: { id: Locale; label: string }[] = [
	{ id: 'vi', label: 'Tiếng Việt' },
	{ id: 'en', label: 'English' }
];

class I18nState {
	locale = $state<Locale>(DEFAULT_LOCALE);
}

export const i18n = new I18nState();

export function normalizeLocale(value: unknown): Locale {
	return isLocale(value) ? value : DEFAULT_LOCALE;
}

export function readStoredLocale(storage: Pick<Storage, 'getItem'> | undefined): Locale {
	try {
		return normalizeLocale(storage?.getItem(LOCALE_KEY));
	} catch {
		return DEFAULT_LOCALE;
	}
}

/** Apply a locale: update reactive state, <html lang>, and localStorage. */
export function applyLocale(
	locale: unknown,
	root: HTMLElement | undefined = typeof document === 'undefined'
		? undefined
		: document.documentElement,
	storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage
): Locale {
	const next = normalizeLocale(locale);
	i18n.locale = next;
	root?.setAttribute('lang', next);
	try {
		storage?.setItem(LOCALE_KEY, next);
	} catch {
		// Storage can be unavailable; the locale still applies for this visit.
	}
	return next;
}

export type Vars = Record<string, string | number>;

/** Translate a key in the current locale, replacing `{name}` placeholders. */
export function t(key: MessageKey, vars?: Vars): string {
	const text = MESSAGES[i18n.locale][key] ?? en[key] ?? key;
	if (!vars) return text;
	return text.replace(/\{(\w+)\}/g, (m, name: string) => (name in vars ? String(vars[name]) : m));
}

/** Look up a dynamic key (e.g. built from an id); returns the fallback when unknown. */
export function tDynamic(key: string, fallback = key): string {
	return key in en ? t(key as MessageKey) : fallback;
}

/** Translate a message into text and structured values, keeping the locale's word order. */
export function tParts<T extends object>(
	key: MessageKey,
	vars: Record<string, string | number | T>
): ({ text: string } | { move: T })[] {
	const template = MESSAGES[i18n.locale][key] ?? en[key] ?? key;
	const parts: ({ text: string } | { move: T })[] = [];
	let last = 0;
	const add = (text: string) => {
		if (!text) return;
		const prev = parts[parts.length - 1];
		if (prev && 'text' in prev) prev.text += text;
		else parts.push({ text });
	};
	for (const match of template.matchAll(/\{(\w+)\}/g)) {
		const index = match.index ?? 0;
		add(template.slice(last, index));
		const name = match[1];
		if (name in vars) {
			const value = vars[name];
			if (typeof value === 'object') parts.push({ move: value });
			else add(String(value));
		} else add(match[0]);
		last = index + match[0].length;
	}
	add(template.slice(last));
	return parts;
}
