import { describe, expect, it } from 'vitest';
import { OthelloGame, othelloFromFen, parseOthelloBoard } from './othello.js';
import { edaxBoard, finalRows, pickEdaxMove } from '#lib/engine/edax.js';
import { replayFrames } from '#lib/analytics/analytics.js';

const board = (g: OthelloGame) => OthelloGame.boardOf(g.fen());

describe('Othello rules', () => {
	it('starts with four discs, Black to move, four legal moves', () => {
		const g = new OthelloGame();
		expect(g.turn()).toBe('w');
		expect(g.counts()).toEqual({ black: 2, white: 2 });
		expect(
			g
				.legalMoves()
				.map((m) => m.uci)
				.sort()
		).toEqual(['c4', 'd3', 'e6', 'f5']);
		expect(board(g)).toBe('---------------------------OX------XO--------------------------- X');
	});

	it('flips the trapped discs and rejects illegal squares', () => {
		const g = new OthelloGame();
		expect(g.play('d3')).not.toBeNull();
		expect(g.counts()).toEqual({ black: 4, white: 1 });
		expect(g.pieceAt('d4')?.side).toBe('w');
		expect(g.turn()).toBe('b');
		expect(g.play('d4')).toBeNull();
		expect(g.play('a1')).toBeNull();
	});

	it('undo takes back a placement', () => {
		const g = new OthelloGame();
		g.play('d3');
		g.undo();
		expect(g.counts()).toEqual({ black: 2, white: 2 });
		expect(g.turn()).toBe('w');
	});

	it('ends when neither side can move, with the winner by disc count', () => {
		const g = new OthelloGame();
		let guard = 0;
		while (!g.status().over && guard++ < 200) {
			const moves = g.legalMoves();
			expect(moves.length).toBeGreaterThan(0);
			g.play(moves[(guard * 7) % moves.length].uci);
		}
		expect(g.status().over).toBe(true);
		expect(g.status().reason).toBe('discs');
		const { black, white } = g.counts();
		expect(g.status().winner).toBe(black === white ? 'draw' : black > white ? 'w' : 'b');
		expect(g.legalMoves()).toEqual([]);
	});
	it('makes the stuck side pass as its own move, and replays it', () => {
		const g = new OthelloGame();
		let guard = 0;
		// Prefer moves that leave the opponent without a reply.
		while (!g.mustPass() && !g.status().over && guard++ < 200) g.play(g.legalMoves().at(-1)!.uci);
		expect(g.mustPass()).toBe(true);
		const stuck = g.turn();
		expect(g.legalMoves().map((m) => m.uci)).toEqual(['pass']);
		expect(g.play('pass')).toMatchObject({ uci: 'pass', side: stuck });
		expect(g.turn()).not.toBe(stuck);
		expect(g.passedLast()).toBe(stuck);

		const moves = g.history().map((m) => m.uci);
		const again = new OthelloGame();
		for (const m of moves) expect(again.play(m), m).not.toBeNull();
		expect(again.fen()).toBe(g.fen());
		expect(othelloFromFen(g.fen()).fen()).toBe(g.fen());
		expect(replayFrames('othello', moves.join(' ')).frames).toHaveLength(moves.length + 1);

		expect(g.undo()?.uci).toBe('pass');
		expect(g.turn()).toBe(stuck);
		expect(g.mustPass()).toBe(true);
	});

	it('rejects a pass while a disc can be placed', () => {
		expect(new OthelloGame().play('pass')).toBeNull();
	});
});

describe('Edax position round-trip', () => {
	it('sends the real board and side to move', () => {
		const g = new OthelloGame();
		for (const m of ['f5', 'd6', 'c5']) g.play(m);
		const fen = g.fen();
		const sent = edaxBoard(fen);
		const parsed = parseOthelloBoard(sent)!;
		expect(parsed.turn).toBe(g.turn());
		let black = 0;
		let white = 0;
		for (const ch of parsed.cells) {
			if (ch === 'X') black++;
			else if (ch === 'O') white++;
		}
		expect({ black, white }).toEqual(g.counts());
		// a1 is the first cell, h8 the last; the position is not the start position.
		expect(sent).not.toBe(board(new OthelloGame()));
		expect(board(othelloFromFen(fen))).toBe(sent);
	});

	it('refuses a fen whose board does not match its moves', () => {
		const g = new OthelloGame();
		g.play('f5');
		const bad = board(new OthelloGame()) + '|' + g.fen().split('|')[1];
		expect(() => edaxBoard(bad)).toThrow();
	});

	it('picks from the deepest rows, within the level slack', () => {
		const rows = [
			{ move: 'd3', score: -4, depth: 2 },
			{ move: 'd3', score: 2, depth: 6 },
			{ move: 'c4', score: 0, depth: 6 },
			{ move: 'f5', score: -5, depth: 6 }
		];
		expect(finalRows(rows).map((r) => r.move)).toEqual(['d3', 'c4', 'f5']);
		expect(pickEdaxMove(rows, 0)?.move).toBe('d3');
		expect(pickEdaxMove(rows, 3, () => 0.99)?.move).toBe('c4');
	});
});
