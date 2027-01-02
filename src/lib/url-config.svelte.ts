import { goto } from '$app/navigation';
import { SvelteURLSearchParams } from 'svelte/reactivity';
import { resolve } from '$app/paths';
import { page } from '$app/state';
import { app } from '#lib/app.svelte.js';
import {
	clearConfig,
	resolveConfig,
	withParams,
	writeConfig,
	setGameParam,
	isFocusMode,
	dropGameParam,
	type Config
} from '#lib/url-config.js';
import type { GameType } from '#lib/types.js';

/** Resolved app config. The URL is the source of truth; stored/profile settings are the fallback. */
export const config: Config = {
	get game() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).game;
	},
	get play() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).play;
	},
	get level() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).level;
	},
	get side() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).side;
	},
	get flip() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).flip;
	},
	get mirror() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).mirror;
	},
	get threats() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).threats;
	},
	get think() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).think;
	},
	get sound() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).sound;
	},
	get theme() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).theme;
	},
	get pieces() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).pieces;
	},
	get xqpieces() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).xqpieces;
	},
	get xqboard() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).xqboard;
	},
	get lang() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).lang;
	},
	get scheme() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).scheme;
	},
	get updates() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).updates;
	},
	get annotate() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).annotate;
	},
	get human() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).human;
	},
	get talk() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).talk;
	},
	get rules() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).rules;
	},
	get size() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).size;
	},
	get kanji() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).kanji;
	},
	get hands() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).hands;
	},
	get bgcheckers() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).bgcheckers;
	},
	get bgdice() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).bgdice;
	},
	get othellodiscs() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).othellodiscs;
	},
	get checkerspieces() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).checkerspieces;
	},
	get gostones() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).gostones;
	},
	get coords() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).coords;
	},
	get boardbg() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).boardbg;
	},
	get evalbar() {
		return resolveConfig(page.url.searchParams, app.fallbackConfig).evalbar;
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
	const params = writeConfig(page.url.searchParams, patch, app.fallbackConfig);
	// Replace the current history entry; query-only change keeps focus and scroll.
	return goto(resolve(withParams(page.url.pathname, params) as '/'), {
		replaceState: true,
		reset: false
	});
}

/** Drop config params so the active profile's saved settings become the fallback again. */
export function resetConfigParams(): Promise<void> {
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
