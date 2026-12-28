export const COLOR_MODES = ['light', 'dark', 'system'] as const;
export type ColorMode = (typeof COLOR_MODES)[number];
export type ResolvedMode = 'light' | 'dark';

export const COLOR_MODE_KEY = 'kid-chess-color-mode';
export const DEFAULT_COLOR_MODE: ColorMode = 'system';

/** Chrome surface colour per resolved mode, used for <meta name="theme-color">. */
export const MODE_SURFACE: Record<ResolvedMode, string> = {
	light: '#ffffff',
	dark: '#1b202b'
};

export function isColorMode(value: unknown): value is ColorMode {
	return typeof value === 'string' && (COLOR_MODES as readonly string[]).includes(value);
}

let current: ColorMode = DEFAULT_COLOR_MODE;

/** The colour mode most recently applied. */
export function currentColorMode(): ColorMode {
	return current;
}

export function normalizeColorMode(value: unknown): ColorMode {
	return isColorMode(value) ? value : DEFAULT_COLOR_MODE;
}

export function resolveColorMode(mode: ColorMode, prefersDark: boolean): ResolvedMode {
	return mode === 'system' ? (prefersDark ? 'dark' : 'light') : mode;
}

export function readStoredColorMode(storage: Pick<Storage, 'getItem'> | undefined): ColorMode {
	try {
		return normalizeColorMode(storage?.getItem(COLOR_MODE_KEY));
	} catch {
		return DEFAULT_COLOR_MODE;
	}
}

function systemPrefersDark(): boolean {
	return (
		typeof window !== 'undefined' &&
		typeof window.matchMedia === 'function' &&
		window.matchMedia('(prefers-color-scheme: dark)').matches
	);
}

/** Apply a colour mode: set data attributes, theme-color meta, and localStorage. */
export function applyColorMode(
	mode: unknown,
	root: HTMLElement | undefined = typeof document === 'undefined'
		? undefined
		: document.documentElement,
	storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage
): ColorMode {
	const next = normalizeColorMode(mode);
	current = next;
	const resolved = resolveColorMode(next, systemPrefersDark());
	if (root) {
		root.setAttribute('data-color-mode', next);
		root.setAttribute('data-resolved-mode', resolved);
	}
	if (typeof document !== 'undefined') {
		const meta = document.querySelector('meta[name="theme-color"]');
		if (meta) meta.setAttribute('content', MODE_SURFACE[resolved]);
	}
	try {
		storage?.setItem(COLOR_MODE_KEY, next);
	} catch {
		// Storage can be unavailable; the mode still applies for this visit.
	}
	return next;
}

/** Re-resolve when the OS scheme changes while the mode is `system`. */
export function watchSystemColorMode(current: () => ColorMode): () => void {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
	const mq = window.matchMedia('(prefers-color-scheme: dark)');
	const onChange = () => {
		if (current() === 'system') applyColorMode('system');
	};
	mq.addEventListener('change', onChange);
	return () => mq.removeEventListener('change', onChange);
}
