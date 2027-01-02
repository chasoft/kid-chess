import type { EvalPoint, MoveCounts } from '#lib/analytics/analytics.js';
import type { PieceStyleId } from '#lib/board/pieces.js';
import type { XiangqiBoardStyleId, XiangqiPieceStyleId } from '#lib/board/xiangqi-styles.js';
import type { ColorMode } from '#lib/color-mode.js';
import type { Locale } from '#lib/i18n/types.js';
import { PALETTE_IDS } from '#lib/theme-palettes.js';

export const THEME_IDS = [
	'classic-wood',
	'sunny-meadow',
	'ocean-splash',
	'space-explorer',
	'dark-neon',
	...PALETTE_IDS
] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const GAME_TYPES = [
	'chess',
	'xiangqi',
	'jieqi',
	'gomoku',
	'checkers',
	'go',
	'othello',
	'shogi',
	'backgammon'
] as const;
export type GameType = (typeof GAME_TYPES)[number];

/** Stands in for a profile id while a guest plays; nothing under it reaches storage. */
export const GUEST_ID = 'guest';
export const GUEST_AVATAR = '👋';

export interface Profile {
	id: string;
	name: string;
	avatar: string;
	theme: ThemeId;
	/** Chess piece style; missing on older profiles means the Classic default. */
	pieceStyle?: PieceStyleId;
	/** Xiangqi piece style; missing means Classic Wood. */
	xiangqiPieceStyle?: XiangqiPieceStyleId;
	/** Xiangqi board style; missing means Classic Frame. */
	xiangqiBoardStyle?: XiangqiBoardStyleId;
	/** UI language; missing means the device setting (Vietnamese by default). */
	locale?: Locale;
	/** Light / dark / system appearance; missing means the device setting. */
	colorMode?: ColorMode;
	preferredGame: GameType;
	soundEnabled: boolean;
	pinHash?: string;
	pinSalt?: string;
	createdAt: string;
	updatedAt: string;
}

export type GameMode = 'bot' | 'local';

export interface Game {
	id: string;
	profileId: string;
	gameType: GameType;
	/** `win` / `draw` / `loss` from the kid's side (vs Bot) or White/Red (2 Players). */
	result: string;
	/** Space-separated UCI/UCCI moves. */
	moves: string;
	accuracy: number | null;
	mode: GameMode;
	/** Beat Dad level 1–6 when mode is `bot`, otherwise null. */
	botLevel: number | null;
	/** The kid's side vs Bot, or `w` (White/Red) for 2 Players. */
	playerSide: 'w' | 'b';
	/** Per-ply evaluations of the judged moves (the kid's moves vs Bot). */
	evals: EvalPoint[];
	moveCounts: MoveCounts;
	createdAt: string;
	updatedAt: string;
	/** Board annotations per position. */
	notes?: import('#lib/annotate/model.js').NoteBook;
	/** Cờ Úp: the hidden starting shuffle, so the replay shows the same reveals. */
	setup?: unknown;
}

export const AVATARS = ['🦊', '🐼', '🦁', '🐸', '🦄', '🐯', '🐧', '🐙', '🤖', '🚀'] as const;

export function isThemeId(value: unknown): value is ThemeId {
	return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export function isGameType(value: unknown): value is GameType {
	return typeof value === 'string' && (GAME_TYPES as readonly string[]).includes(value);
}
