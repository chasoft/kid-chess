import { describe, expect, it } from 'vitest';
import { ChessGame } from '#lib/game/chess.js';
import { XiangqiGame } from '#lib/game/xiangqi.js';
import type { GameAdapter } from '#lib/game/types.js';
import { findCapturableSquares } from './capture-targets.js';

function targetsOf(g: GameAdapter, from: string) {
	const seen = new Map<string, boolean>();
	for (const m of g.legalMovesFrom(from)) seen.set(m.to, m.capture);
	return [...seen].map(([to, capture]) => ({ to, capture }));
}

function capturable(g: GameAdapter, from: string | null) {
	return findCapturableSquares(g.gameType, g.pieces(), from, from ? targetsOf(g, from) : []);
}

describe('findCapturableSquares', () => {
	it('returns nothing when no piece is selected', () => {
		expect(capturable(new ChessGame(), null)).toEqual([]);
	});

	it('chess: quiet pawn moves have no capturable pieces', () => {
		const g = new ChessGame();
		expect(targetsOf(g, 'e2').every((t) => !t.capture)).toBe(true);
		expect(capturable(g, 'e2')).toEqual([]);
	});

	it('chess: marks the enemy pawn after 1. e4 d5', () => {
		const g = new ChessGame();
		g.play('e2e4');
		g.play('d7d5');
		expect(capturable(g, 'e4')).toEqual(['d5']);
		expect(capturable(g, 'd5')).toEqual([]);
	});

	it('chess: marks the en passant pawn beside the landing square', () => {
		const g = new ChessGame();
		for (const m of ['e2e4', 'a7a6', 'e4e5', 'd7d5']) g.play(m);
		const targets = targetsOf(g, 'e5');
		expect(targets).toContainEqual({ to: 'd6', capture: true });
		expect(g.pieceAt('d6')).toBeNull();
		expect(capturable(g, 'e5')).toEqual(['d5']);
	});

	it('chess: lists every capturable piece for a queen', () => {
		const g = new ChessGame('k7/8/8/3p4/4Q3/8/8/4K3 w - - 0 1');
		expect(capturable(g, 'e4')).toEqual(['d5']);
	});

	it('xiangqi: quiet soldier move has no capturable pieces', () => {
		const g = new XiangqiGame();
		expect(targetsOf(g, 'a3').every((t) => !t.capture)).toBe(true);
		expect(capturable(g, 'a3')).toEqual([]);
	});

	it('xiangqi: starting cannon can capture the horse over the enemy cannon', () => {
		expect(capturable(new XiangqiGame(), 'h2')).toEqual(['h9']);
	});

	it('xiangqi: cannon captures the soldier by jumping one screen', () => {
		const g = new XiangqiGame();
		g.play('h2e2');
		g.play('h9g7');
		expect(targetsOf(g, 'e2')).toContainEqual({ to: 'e6', capture: true });
		expect(capturable(g, 'e2')).toEqual(['e6']);
	});

	it('xiangqi: chariot captures along a file', () => {
		const g = new XiangqiGame('4k4/9/9/9/4p4/9/9/9/4R4/4K4 w - - 0 1');
		expect(capturable(g, 'e1')).toEqual(['e5']);
	});

	it('xiangqi: horse captures an enemy piece', () => {
		const g = new XiangqiGame('3k5/9/9/9/9/9/9/3p5/1N7/4K4 w - - 0 1');
		expect(capturable(g, 'b1')).toContain('d2');
	});
});
