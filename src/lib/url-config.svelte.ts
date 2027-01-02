import { goto } from '$app/navigation';
import { SvelteURLSearchParams } from 'svelte/reactivity';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { app } from '#lib/app.svelte.js';
import {
	clearConfig,
	CONFIG_KEYS,
	readParam,
	resolveConfig,
	withParams,
	writeConfig,
	setGameParam,
	isFocusMode,
	dropGameParam,
	type Config,
	type ConfigKey
} from '#lib/url-config.js';
import type { GameType } from '#lib/types.js';

/**
 * Config keys changed via `setConfig` during this session. `setConfig` uses `replaceState`,
 * so earlier browser history entries still carry the old query params; on `popstate` (Back/Forward),
 * these values win over the stale popped entry and are synced back into the URL.
 */
let sessionPatch: Partial<Config> = {};
let popstatePatch = $state.raw<Partial<Config> | null>(null);

function resolved(): Config {
	const base = resolveConfig(page.url.searchParams, app.fallbackConfig);
	return popstatePatch ? { ...base, ...popstatePatch } : base;
}

/** Resolved app config. The URL is the source of truth; stored/profile settings are the fallback. */
export const config: Config = {
	get game() {
		return resolved().game;
	},
	get play() {
		return resolved().play;
	},
	get level() {
		return resolved().level;
	},
	get side() {
		return resolved().side;
	},
	get flip() {
		return resolved().flip;
	},
	get mirror() {
		return resolved().mirror;
	},
	get threats() {
		return resolved().threats;
	},
	get think() {
		return resolved().think;
	},
	get sound() {
		return resolved().sound;
	},
	get theme() {
		return resolved().theme;
	},
	get pieces() {
		return resolved().pieces;
	},
	get xqpieces() {
		return resolved().xqpieces;
	},
	get xqboard() {
		return resolved().xqboard;
	},
	get lang() {
		return resolved().lang;
	},
	get scheme() {
		return resolved().scheme;
	},
	get updates() {
		return resolved().updates;
	},
	get annotate() {
		return resolved().annotate;
	},
	get human() {
		return resolved().human;
	},
	get talk() {
		return resolved().talk;
	},
	get rules() {
		return resolved().rules;
	},
	get size() {
		return resolved().size;
	},
	get kanji() {
		return resolved().kanji;
	},
	get hands() {
		return resolved().hands;
	},
	get bgcheckers() {
		return resolved().bgcheckers;
	},
	get bgdice() {
		return resolved().bgdice;
	},
	get othellodiscs() {
		return resolved().othellodiscs;
	},
	get checkerspieces() {
		return resolved().checkerspieces;
	},
	get gostones() {
		return resolved().gostones;
	},
	get coords() {
		return resolved().coords;
	},
	get boardbg() {
		return resolved().boardbg;
	},
	get evalbar() {
		return resolved().evalbar;
	}
};

/** Focus mode is on when the URL says mode=focus. */
export const focusMode = {
	get on() {
		return isFocusMode(page.url.searchParams);
	}
};

/** Enter or leave focus mode without adding history entries or resetting the page. */
export function setFocusMode(on: boolean): Promise<void> {
	const params = new SvelteURLSearchParams(page.url.searchParams.toString());
	if (on) params.set('mode', 'focus');
	else if (params.get('mode') === 'focus') params.delete('mode');
	return goto(resolve(withParams(page.url.pathname, params) as '/'), {
		replaceState: true,
		reset: false
	});
}

/** Update config in the URL without adding history entries. */
export function setConfig(patch: Partial<Config>): Promise<void> {
	for (const key of CONFIG_KEYS) {
		if (patch[key] !== undefined) {
			(sessionPatch as Record<ConfigKey, unknown>)[key] = patch[key];
		}
	}
	const params = writeConfig(page.url.searchParams, patch, app.fallbackConfig);
	// Replace the current history entry; query-only change keeps focus and scroll.
	return goto(resolve(withParams(page.url.pathname, params) as '/'), {
		replaceState: true,
		reset: false
	});
}

/** Hold session config overrides across a popstate so stale history URLs never flash. */
export function preparePopstateConfig(): void {
	if (Object.keys(sessionPatch).length === 0) return;
	popstatePatch = { ...sessionPatch };
}

/**
 * After popstate, rewrite the popped history entry so it reflects any settings changed via
 * `setConfig` since that entry was visited. On normal navigations, drop any session override
 * that the destination URL intentionally replaced.
 */
export async function syncConfigAfterNavigate(type: string): Promise<void> {
	if (type === 'popstate') {
		const token = popstatePatch ?? (Object.keys(sessionPatch).length ? { ...sessionPatch } : null);
		if (!token) return;
		const params = writeConfig(page.url.searchParams, token, app.fallbackConfig);
		if (params.toString() !== page.url.searchParams.toString()) {
			try {
				await goto(resolve(withParams(page.url.pathname, params) as '/'), {
					replaceState: true,
					reset: false
				});
			} finally {
				if (popstatePatch === token) popstatePatch = null;
			}
		} else if (popstatePatch === token) {
			popstatePatch = null;
		}
		return;
	}
	popstatePatch = null;
	if (Object.keys(sessionPatch).length === 0) return;
	for (const key of CONFIG_KEYS) {
		if (sessionPatch[key] === undefined) continue;
		const urlVal = readParam(page.url.searchParams, key);
		if (urlVal !== undefined && urlVal !== sessionPatch[key]) {
			delete sessionPatch[key];
		}
	}
}

/** Drop config params so the active profile's saved settings become the fallback again. */
export function resetConfigParams(): Promise<void> {
	sessionPatch = {};
	popstatePatch = null;
	const params = clearConfig(page.url.searchParams);
	if (params.toString() === page.url.searchParams.toString()) return Promise.resolve();
	// Replace the current history entry; query-only change keeps focus and scroll.
	return goto(resolve(withParams(page.url.pathname, params) as '/'), {
		replaceState: true,
		reset: false
	});
}

/** In-app link that carries the current query string along. */
export function keepParams(href: string): string {
	return withParams(href, page.url.searchParams);
}

/** Open a game from the chooser and keep a history entry so Back returns there. */
export async function chooseGame(game: GameType): Promise<void> {
	// Mark this history entry as the chooser so Back is not auto-redirected to the saved game.
	const chooser = dropGameParam(page.url.searchParams);
	await goto(resolve(withParams(page.url.pathname, chooser) as '/'), {
		replaceState: true,
		reset: false
	});
	const params = setGameParam(chooser, game);
	await goto(resolve(withParams(page.url.pathname, params) as '/'), {
		reset: false
	});
}

/** Switch games while already on the board, always keeping the game param. */
export function setGame(game: GameType): Promise<void> {
	const params = setGameParam(page.url.searchParams, game);
	return goto(resolve(withParams(page.url.pathname, params) as '/'), {
		replaceState: true,
		reset: false
	});
}

/** Home link: drop the game param so the chooser shows, keep the other params. */
export function chooserHref(): string {
	return withParams(resolve('/'), dropGameParam(page.url.searchParams));
}
