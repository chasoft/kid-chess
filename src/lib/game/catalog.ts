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
