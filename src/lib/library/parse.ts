import { playRecorded } from './position.js';
import type { GameType } from '#lib/types.js';
import { listCbl, readCbl, type MoveLabeler } from './cbl.js';
import { BookError, type GameInfo, type LibGame } from './model.js';
import { listPgn, readPgn } from './pgn.js';

const xiangqiLabeler: MoveLabeler = (startFen) => {
	const make = (fen: string | null) => ({
		play: (uci: string) => {
			const step = playRecorded('xiangqi', fen, uci);
			if (step) fen = step.fen;
			return step?.move.label ?? null;
		},
		clone: () => make(fen)
	});
	return make(startFen);
};

export function listBook(game: GameType, bytes: Uint8Array): GameInfo[] {
	return game === 'chess' ? listPgn(bytes) : listCbl(bytes).games;
}

export function readBookGame(game: GameType, bytes: Uint8Array, index: number): LibGame {
	if (game === 'chess') return readPgn(bytes, index);
	try {
		return readCbl(bytes, index, xiangqiLabeler);
	} catch (e) {
		if (e instanceof BookError) throw e;
		throw new BookError('broken');
	}
}
