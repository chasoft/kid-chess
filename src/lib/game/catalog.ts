import type { GameType } from '#lib/types.js';
import type { MessageKey } from '#lib/i18n/index.svelte.js';

/** Every game the app offers, in display order. Pickers read this list. */
export interface GameInfo {
	type: GameType;
	name: MessageKey;
	icon: GameType;
	tagline: MessageKey;
	/** Shown with a "new" mark in game pickers. */
	isNew: boolean;
	/** Strong chip colour in light mode. */
	color: string;
	/** Strong chip colour in dark mode. */
	colorDark: string;
}

export const GAMES: readonly GameInfo[] = [
	{
		type: 'chess',
		name: 'game.chess',
		icon: 'chess',
		tagline: 'chooser.chessTag',
		isNew: false,
		color: '#1d4ed8',
		colorDark: '#93c5fd'
	},
	{
		type: 'xiangqi',
		name: 'game.xiangqi',
		icon: 'xiangqi',
		tagline: 'chooser.xiangqiTag',
		isNew: false,
		color: '#9f1239',
		colorDark: '#fda4af'
	},
	{
		type: 'jieqi',
		name: 'game.jieqi',
		icon: 'jieqi',
		tagline: 'chooser.jieqiTag',
		isNew: false,
		color: '#7e22ce',
		colorDark: '#d8b4fe'
	},
	{
		type: 'gomoku',
		name: 'game.gomoku',
		icon: 'gomoku',
		tagline: 'chooser.gomokuTag',
		isNew: true,
		color: '#115e59',
		colorDark: '#5eead4'
	},
	{
		type: 'checkers',
		name: 'game.checkers',
		icon: 'checkers',
		tagline: 'chooser.checkersTag',
		isNew: true,
		color: '#9a3412',
		colorDark: '#fdba74'
	},
	{
		type: 'go',
		name: 'game.go',
		icon: 'go',
		tagline: 'chooser.goTag',
		isNew: true,
		color: '#7c4a1e',
		colorDark: '#e7c39a'
	},
	{
		type: 'othello',
		name: 'game.othello',
		icon: 'othello',
		tagline: 'chooser.othelloTag',
		isNew: true,
		color: '#166534',
		colorDark: '#86efac'
	},
	{
		type: 'shogi',
		name: 'game.shogi',
		icon: 'shogi',
		tagline: 'chooser.shogiTag',
		isNew: true,
		color: '#854d0e',
		colorDark: '#fde047'
	},
	{
		type: 'backgammon',
		name: 'game.backgammon',
		icon: 'backgammon',
		tagline: 'chooser.backgammonTag',
		isNew: true,
		color: '#7c2d12',
		colorDark: '#fdba74'
	}
];

export const gameInfo = (type: GameType): GameInfo =>
	GAMES.find((g) => g.type === type) ?? GAMES[0];

/** Which installed games a settings option applies to. "all" means every game. */
export const SETTING_GAMES = {
	language: 'all',
	sound: 'all',
	checkersRules: ['checkers'],
	goSize: ['go'],
	coords: ['gomoku', 'go', 'othello'],
	threats: ['chess', 'xiangqi'],
	evalbar: ['chess', 'xiangqi', 'checkers', 'go', 'othello'],
	idea: ['chess', 'xiangqi', 'jieqi', 'checkers'],
	boardBackground: ['gomoku', 'go'],
	kanji: ['shogi'],
	shogiHands: ['shogi'],
	backgammonCheckers: ['backgammon'],
	backgammonDice: ['backgammon'],
	othelloDiscs: ['othello'],
	checkersPieces: ['checkers'],
	goStones: ['go'],
	updates: 'all',
	chooser: 'all',
	install: 'all',
	appearance: 'all',
	theme: 'all',
	chessPieces: ['chess'],
	xiangqiPieces: ['xiangqi', 'jieqi'],
	xiangqiBoard: ['xiangqi', 'jieqi'],
	engines: 'all'
} as const satisfies Record<string, 'all' | readonly GameType[]>;

export type SettingId = keyof typeof SETTING_GAMES;

export function settingApplies(id: SettingId): boolean {
	const spec = SETTING_GAMES[id];
	return spec === 'all' || GAMES.some((g) => (spec as readonly GameType[]).includes(g.type));
}
