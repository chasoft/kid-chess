import { describe, expect, it } from 'vitest';
import { GomokuGame, gomokuCoords, gomokuLabel } from './gomoku.js';

function playAll(g: GomokuGame, moves: string[]) {
	for (const m of moves) expect(g.play(m), m).not.toBeNull();
}

describe('gomoku rules', () => {
	it('starts with Black to move on an empty 15×15 board', () => {
		const g = new GomokuGame();
		expect(g.turn()).toBe('w');
		expect(g.legalMoves()).toHaveLength(225);
		expect(g.status().over).toBe(false);
	});

	it('rejects an occupied intersection and moves after the game ends', () => {
		const g = new GomokuGame();
		playAll(g, ['h7', 'h7'.replace('h7', 'a0')]);
		expect(g.play('h7')).toBeNull();
		expect(g.play('z3')).toBeNull();
		expect(g.play('a15')).toBeNull();
	});

	it('Black wins with five in a row horizontally', () => {
		const g = new GomokuGame();
		playAll(g, ['c3', 'c4', 'd3', 'd4', 'e3', 'e4', 'f3', 'f4', 'g3']);
		expect(g.status()).toEqual({ over: true, winner: 'w', reason: 'five-in-a-row', check: false });
		expect(g.winningLine()).toEqual(['c3', 'd3', 'e3', 'f3', 'g3']);
		expect(g.play('a0')).toBeNull();
		expect(g.legalMoves()).toHaveLength(0);
	});

	it('White wins with five in a row vertically', () => {
		const g = new GomokuGame();
		playAll(g, ['a0', 'h7', 'b0', 'h8', 'c0', 'h9', 'd0', 'h10', 'o14', 'h11']);
		expect(g.status().winner).toBe('b');
		expect(g.winningLine()).toEqual(['h7', 'h8', 'h9', 'h10', 'h11']);
	});

	it('wins on both diagonals', () => {
		const up = new GomokuGame();
		playAll(up, ['a0', 'a1', 'b1', 'b2', 'c2', 'c3', 'd3', 'd4', 'e4']);
		expect(up.status().winner).toBe('w');
		const down = new GomokuGame();
		playAll(down, ['a4', 'a10', 'b3', 'b10', 'c2', 'c10', 'd1', 'd10', 'e0']);
		expect(down.status().winner).toBe('w');
		expect(down.winningLine()).toEqual(['a4', 'b3', 'c2', 'd1', 'e0']);
	});

	it('counts a win made in the middle of a line', () => {
		const g = new GomokuGame();
		playAll(g, ['c3', 'a0', 'd3', 'b0', 'f3', 'a1', 'g3', 'b1', 'e3']);
		expect(g.status().winner).toBe('w');
	});

	it('freestyle: six in a row (overline) also wins', () => {
		const g = new GomokuGame();
		// Black builds ●●●_●● and fills the gap.
		playAll(g, ['c3', 'c4', 'd3', 'd4', 'e3', 'e4', 'g3', 'g4', 'h3', 'h4', 'f3']);
		expect(g.status().winner).toBe('w');
		expect(g.winningLine()).toHaveLength(6);
	});

	it('four in a row is not a win, and a gap breaks the line', () => {
		const g = new GomokuGame();
		playAll(g, ['c3', 'c4', 'd3', 'd4', 'e3', 'e4', 'f3', 'f4']);
		expect(g.status().over).toBe(false);
		const gap = new GomokuGame();
		playAll(gap, ['c3', 'a8', 'd3', 'b8', 'e3', 'c8', 'g3', 'e8', 'h3', 'b9']);
		expect(gap.status().over).toBe(false);
	});

	it('does not join stones of different colours', () => {
		const g = new GomokuGame();
		playAll(g, ['c3', 'g3', 'd3', 'h3', 'e3', 'i3', 'f3', 'j3']);
		expect(g.status().over).toBe(false);
	});

	it('undo takes back the last stone and reopens a finished game', () => {
		const g = new GomokuGame();
		playAll(g, ['c3', 'c4', 'd3', 'd4', 'e3', 'e4', 'f3', 'f4', 'g3']);
		expect(g.undo()?.uci).toBe('g3');
		expect(g.status().over).toBe(false);
		expect(g.winningLine()).toEqual([]);
		expect(g.turn()).toBe('w');
		expect(g.pieceAt('g3')).toBeNull();
	});

	it('fen lists moves in order and the side to move', () => {
		const g = new GomokuGame();
		expect(g.fen()).toBe('w');
		playAll(g, ['h7', 'h8']);
		expect(g.fen()).toBe('h7 h8 w');
	});

	it('names squares and labels', () => {
		expect(gomokuCoords('o14')).toEqual({ file: 14, rank: 14 });
		expect(gomokuCoords('p0')).toBeNull();
		expect(gomokuLabel('h7')).toBe('H8');
		expect(gomokuLabel('a10')).toBe('A11');
	});
});
