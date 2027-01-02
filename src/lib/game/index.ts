import type { GameType } from '#lib/types.js';
import { ChessGame } from './chess.js';
import { JieqiAdapter, isJieqiSetup } from './jieqi-adapter.js';
import type { JieqiSetup } from './jieqi.js';
import type { GameAdapter } from './types.js';
import { XiangqiGame } from './xiangqi.js';
import { GomokuGame } from './gomoku.js';
import { CheckersGame, checkersRulesOf, parseCheckersFen } from './checkers.js';
import { GoGame, goSizeOf, parseGoFen } from './go.js';
import { othelloFromFen } from './othello.js';
import { shogiFromFen } from './shogi.js';
import { BackgammonGame, backgammonFromFen } from './backgammon.js';

export function createGame(type: GameType, fen?: string, setup?: unknown): GameAdapter {
	if (type === 'jieqi') return new JieqiAdapter(isJieqiSetup(setup) ? setup : undefined);
	if (type === 'gomoku') return new GomokuGame();
	if (type === 'go') {
		const parsed = parseGoFen(fen);
		const g = new GoGame(fen ? parsed.size : goSizeOf(setup));
		for (const m of parsed.moves) g.play(m);
		return g;
	}
	if (type === 'othello') return othelloFromFen(fen);
	if (type === 'shogi') return shogiFromFen(fen);
	if (type === 'backgammon') return backgammonFromFen(fen, setup);
	if (type === 'checkers') {
		const parsed = parseCheckersFen(fen);
		const rules = fen ? parsed.rules : checkersRulesOf(setup);
		const g = new CheckersGame(rules);
		for (const m of parsed.moves) g.play(m);
		return g;
	}
	return type === 'xiangqi' ? new XiangqiGame(fen) : new ChessGame(fen);
}

/** Hidden Cờ Úp setup of a game, to save with it; undefined for other games. */
export function jieqiSetupOf(game: GameAdapter): JieqiSetup | undefined {
	return game instanceof JieqiAdapter ? game.setup : undefined;
}

/** Setup saved with a game: the Cờ Úp shuffle, or the Checkers rules. */
export function gameSetupOf(game: GameAdapter): unknown {
	if (game instanceof CheckersGame) return game.rules;
	if (game instanceof GoGame) return game.size;
	if (game instanceof BackgammonGame) return game.setup;
	return jieqiSetupOf(game);
}

export { ChessGame } from './chess.js';
export { XiangqiGame } from './xiangqi.js';
export type * from './types.js';
