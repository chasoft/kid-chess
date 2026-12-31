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
}

export const GAMES: readonly GameInfo[] = [
	{ type: 'chess', name: 'game.chess', icon: 'chess', tagline: 'chooser.chessTag', isNew: false },
	{
		type: 'xiangqi',
		name: 'game.xiangqi',
		icon: 'xiangqi',
		tagline: 'chooser.xiangqiTag',
		isNew: false
	},
	{ type: 'jieqi', name: 'game.jieqi', icon: 'jieqi', tagline: 'chooser.jieqiTag', isNew: false },
	{
		type: 'gomoku',
		name: 'game.gomoku',
		icon: 'gomoku',
		tagline: 'chooser.gomokuTag',
		isNew: true
	},
	{
		type: 'checkers',
		name: 'game.checkers',
		icon: 'checkers',
		tagline: 'chooser.checkersTag',
		isNew: true
	},
	{
		type: 'go',
		name: 'game.go',
		icon: 'go',
		tagline: 'chooser.goTag',
		isNew: true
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
	coords: ['gomoku', 'go'],
	threats: ['chess', 'xiangqi'],
	idea: ['chess', 'xiangqi', 'jieqi', 'checkers'],
	boardBackground: ['gomoku', 'go'],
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
