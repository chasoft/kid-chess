import type { GameType } from '#lib/types.js';
import { ChessGame } from './chess.js';
import { JieqiAdapter, isJieqiSetup } from './jieqi-adapter.js';
import type { JieqiSetup } from './jieqi.js';
import type { GameAdapter } from './types.js';
import { XiangqiGame } from './xiangqi.js';
import { GomokuGame } from './gomoku.js';

export function createGame(type: GameType, fen?: string, setup?: unknown): GameAdapter {
	if (type === 'jieqi') return new JieqiAdapter(isJieqiSetup(setup) ? setup : undefined);
	if (type === 'gomoku') return new GomokuGame();
	return type === 'xiangqi' ? new XiangqiGame(fen) : new ChessGame(fen);
}

/** Hidden Cờ Úp setup of a game, to save with it; undefined for other games. */
export function jieqiSetupOf(game: GameAdapter): JieqiSetup | undefined {
	return game instanceof JieqiAdapter ? game.setup : undefined;
}

export { ChessGame } from './chess.js';
export { XiangqiGame } from './xiangqi.js';
export type * from './types.js';
