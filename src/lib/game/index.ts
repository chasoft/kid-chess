import type { GameType } from '#lib/types.js';
import { ChessGame } from './chess.js';
import type { GameAdapter } from './types.js';
import { XiangqiGame } from './xiangqi.js';

export function createGame(type: GameType, fen?: string): GameAdapter {
	return type === 'xiangqi' ? new XiangqiGame(fen) : new ChessGame(fen);
}

export { ChessGame } from './chess.js';
export { XiangqiGame } from './xiangqi.js';
export type * from './types.js';
