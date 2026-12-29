// Parses library books off the main thread.
import type { GameType } from '#lib/types.js';
import { BookError } from './model.js';
import { listBook, readBookGame } from './parse.js';

export interface ParseRequest {
	id: number;
	op: 'list' | 'game';
	game: GameType;
	bytes: ArrayBuffer;
	index?: number;
}

self.onmessage = (event: MessageEvent<ParseRequest>) => {
	const { id, op, game, bytes, index = 0 } = event.data;
	try {
		const data = new Uint8Array(bytes);
		const result = op === 'list' ? listBook(game, data) : readBookGame(game, data, index);
		self.postMessage({ id, ok: true, result });
	} catch (e) {
		self.postMessage({ id, ok: false, code: e instanceof BookError ? e.code : 'broken' });
	}
};
