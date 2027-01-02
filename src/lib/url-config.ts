import { isPieceStyleId, type PieceStyleId } from '#lib/board/pieces.js';
import {
	isXiangqiBoardStyleId,
	isXiangqiPieceStyleId,
	type XiangqiBoardStyleId,
	type XiangqiPieceStyleId
} from '#lib/board/xiangqi-styles.js';
import { isColorMode, type ColorMode } from '#lib/color-mode.js';
import { isLocale, type Locale } from '#lib/i18n/types.js';
import { isUpdateMode, type UpdateMode } from '#lib/pwa.svelte.js';
import { isGameType, isThemeId, type GameType, type ThemeId } from '#lib/types.js';
import { isCheckersRules, type CheckersRules } from '#lib/game/checkers.js';
import type { GoSize } from '#lib/game/go.js';

export type PlayMode = 'bot' | 'local';
export type PlaySide = 'w' | 'b';

/** Every configurable value, resolved (URL param if valid, otherwise the stored/profile fallback). */
export interface Config {
	game: GameType;
	play: PlayMode;
	level: number;
	side: PlaySide;
	flip: boolean;
	mirror: boolean;
	threats: boolean;
	think: boolean;
	sound: boolean;
	theme: ThemeId;
	pieces: PieceStyleId;
	xqpieces: XiangqiPieceStyleId;
	xqboard: XiangqiBoardStyleId;
	lang: Locale;
	scheme: ColorMode;
	updates: UpdateMode;
	annotate: boolean;
	human: boolean;
	talk: boolean;
	/** Checkers board: 8×8 English or 10×10 International. */
	rules: CheckersRules;
	/** Go board: 9×9 or 13×13. */
	size: GoSize;
	coords: boolean;
	/** Shogi pieces show kanji instead of how they move. */
	kanji: boolean;
	boardbg: boolean;
	evalbar: boolean;
}

export type ConfigKey = keyof Config;

export const CONFIG_KEYS: readonly ConfigKey[] = [
	'game',
	'play',
	'level',
	'side',
	'flip',
	'mirror',
	'threats',
	'think',
	'sound',
	'theme',
	'pieces',
	'xqpieces',
	'xqboard',
	'lang',
	'scheme',
	'updates',
	'annotate',
	'human',
	'talk',
	'rules',
	'size',
	'coords',
	'kanji',
	'boardbg',
	'evalbar'
];

type Parser<K extends ConfigKey> = (raw: string) => Config[K] | undefined;

const bool = (raw: string): boolean | undefined =>
	raw === '1' ? true : raw === '0' ? false : undefined;

/** Anything with get/toString, including SvelteKit's ReadonlyURLSearchParams. */
export type Params = Pick<URLSearchParams, 'get' | 'toString'>;
const pick =
	<T extends string>(ok: (v: unknown) => v is T) =>
	(raw: string): T | undefined =>
		ok(raw) ? raw : undefined;

const PARSERS: { [K in ConfigKey]: Parser<K> } = {
	game: pick(isGameType),
	play: pick((v): v is PlayMode => v === 'bot' || v === 'local'),
	level: (raw) => (/^[1-6]$/.test(raw) ? Number(raw) : undefined),
	side: pick((v): v is PlaySide => v === 'w' || v === 'b'),
	flip: bool,
	mirror: bool,
	threats: bool,
	think: bool,
	sound: bool,
	theme: pick(isThemeId),
	pieces: pick(isPieceStyleId),
	xqpieces: pick(isXiangqiPieceStyleId),
	xqboard: pick(isXiangqiBoardStyleId),
	lang: pick(isLocale),
	scheme: pick(isColorMode),
	updates: pick(isUpdateMode),
	annotate: bool,
	human: bool,
	talk: bool,
	rules: pick(isCheckersRules),
	size: (raw) => (raw === '9' || raw === '13' ? (Number(raw) as GoSize) : undefined),
	coords: bool,
	kanji: bool,
	boardbg: bool,
	evalbar: bool
};

export function serializeValue(value: Config[ConfigKey]): string {
	if (typeof value === 'boolean') return value ? '1' : '0';
	return String(value);
}

/** Valid URL value for a key, or undefined when missing/invalid. */
export function readParam<K extends ConfigKey>(params: Params, key: K): Config[K] | undefined {
	const raw = params.get(key);
	if (raw === null) return undefined;
	return (PARSERS[key] as (raw: string) => Config[K] | undefined)(raw);
}

/** Resolve the full config: a valid URL param wins, otherwise the fallback. */
export function resolveConfig(params: Params, fallback: Config): Config {
	const out = { ...fallback };
	for (const key of CONFIG_KEYS) {
		const v = readParam(params, key);
		if (v !== undefined) (out as Record<ConfigKey, unknown>)[key] = v;
	}
	return out;
}

/**
 * Return new params with the patch applied. A value equal to its fallback is removed
 * so URLs stay short; unrelated params are kept.
 */
export function writeConfig(
	params: Params,
	patch: Partial<Config>,
	fallback: Config
): URLSearchParams {
	const next = new URLSearchParams(params.toString());
	for (const key of CONFIG_KEYS) {
		const v = patch[key];
		if (v === undefined) continue;
		if (v === fallback[key]) next.delete(key);
		else next.set(key, serializeValue(v));
	}
	return next;
}

/**
 * Focus mode: mode=focus. Colour mode lives in scheme=light|dark|system.
 */
export function isFocusMode(params: Params): boolean {
	return params.get('mode') === 'focus';
}

/** Drop every config param (used when switching profiles so the profile's settings apply). */
export function clearConfig(params: Params): URLSearchParams {
	const next = new URLSearchParams(params.toString());
	for (const key of CONFIG_KEYS) next.delete(key);
	return next;
}

export function withParams(pathname: string, params: Params): string {
	const q = params.toString();
	return q ? pathname + '?' + q : pathname;
}

/** Always write the game, even when it equals the fallback, so the chooser stays skipped. */
export function setGameParam(params: Params, game: string): URLSearchParams {
	const next = new URLSearchParams(params.toString());
	next.set('game', game);
	next.delete('choose');
	return next;
}

/** Drop only the game param so home shows the chooser. */
export function dropGameParam(params: Params): URLSearchParams {
	const next = new URLSearchParams(params.toString());
	next.delete('game');
	next.set('choose', '1');
	return next;
}
