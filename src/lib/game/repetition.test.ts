import { describe, expect, it } from 'vitest';
import { ChessGame } from './chess.js';
import { CheckersGame } from './checkers.js';
import { GoGame } from './go.js';
import { JieqiGame } from './jieqi.js';
import { XiangqiGame } from './xiangqi.js';

const playAll = (g: { play(uci: string): unknown }, moves: string[]) => {
	for (const m of moves) expect(g.play(m), m).not.toBeNull();
};

/** Red chariot checks from d and e while the black general steps between d9 and e9. */
const CHECKS = '4k4/9/9/9/9/9/9/9/3R5/5K3 w - - 0 1';
const CHECK_CYCLE = ['d1e1', 'e9d9', 'e1d1', 'd9e9'];

describe('xiangqi repetition', () => {
	it('forbids the checking move that would repeat a third time, and the game goes on', () => {
		const g = new XiangqiGame(CHECKS);
		playAll(g, [...CHECK_CYCLE, ...CHECK_CYCLE]);
		expect(g.status().over).toBe(false);
		expect(g.drawWatch().forcing).toBe('w');
		expect(g.bannedMoves()).toEqual([
			expect.objectContaining({ uci: 'd1e1', rule: 'perpetual-check' })
		]);
		expect(g.legalMovesFrom('d1').map((m) => m.uci)).not.toContain('d1e1');
		expect(g.play('d1e1')).toBeNull();
		playAll(g, ['d1d5']);
		expect(g.status().over).toBe(false);
		expect(g.bannedMoves()).toEqual([]);
	});

	it('lifts the ban when the moves are taken back', () => {
		const g = new XiangqiGame(CHECKS);
		playAll(g, [...CHECK_CYCLE, ...CHECK_CYCLE]);
		g.undo();
		expect(g.bannedMoves()).toEqual([]);
		playAll(g, ['d9e9']);
		expect(g.bannedMoves()).toHaveLength(1);
	});

	it('forbids chasing the same unprotected piece over and over', () => {
		// The red chariot follows a black horse that hops between a6 and c7.
		const g = new XiangqiGame('4k4/9/9/n8/9/9/9/9/1R7/5K3 w - - 0 1');
		playAll(g, ['b1a1', 'a6c7', 'a1c1', 'c7a6', 'c1a1', 'a6c7', 'a1c1', 'c7a6']);
		expect(g.status().over).toBe(false);
		expect(g.bannedMoves()).toEqual([
			expect.objectContaining({ uci: 'c1a1', rule: 'perpetual-chase' })
		]);
	});

	it('draws when both sides only move back and forth', () => {
		const g = new XiangqiGame();
		const quiet = ['b0c2', 'b9c7', 'c2b0', 'c7b9'];
		playAll(g, quiet);
		expect(g.drawWatch()).toMatchObject({ repeats: 2, forcing: null });
		playAll(g, quiet);
		expect(g.status()).toMatchObject({ over: true, winner: 'draw', reason: 'repetition' });
	});

	it('counts down to the 60-move draw', () => {
		const g = new XiangqiGame('4k4/9/9/9/9/9/9/9/3R5/5K3 w - - 118 90');
		expect(g.drawWatch().pliesLeft).toBe(2);
		playAll(g, ['d1d2', 'e9e8']);
		expect(g.status()).toMatchObject({ over: true, winner: 'draw', reason: 'sixty-move' });
	});
});

describe('jieqi draws', () => {
	const setup = {
		pieces: {
			d0: { side: 'w', role: 'king' },
			e9: { side: 'b', role: 'king' }
		}
	} as const;

	it('draws a quiet threefold repetition', () => {
		const g = new JieqiGame(setup);
		const quiet = ['d0d1', 'e9e8', 'd1d0', 'e8e9'];
		playAll(g, quiet);
		expect(g.drawWatch()).toMatchObject({ repeats: 2, pliesLeft: 116 });
		playAll(g, quiet);
		expect(g.status()).toMatchObject({ over: true, winner: 'draw', reason: 'repetition' });
		g.undo();
		expect(g.status().over).toBe(false);
	});
});

describe('jieqi perpetual check', () => {
	it('forbids the third repetition by check', () => {
		const g = new JieqiGame({
			pieces: {
				f0: { side: 'w', role: 'king' },
				e9: { side: 'b', role: 'king' },
				a0: { side: 'w', role: 'rook' }
			}
		});
		playAll(g, ['a0a1', 'e9d9', 'a1d1', 'd9e9']);
		// From here the chariot checks on every move.
		playAll(g, ['d1e1', 'e9d9', 'e1d1', 'd9e9', 'd1e1', 'e9d9']);
		expect(g.status().over).toBe(false);
		expect(g.bannedMoves()).toEqual([
			expect.objectContaining({ uci: 'e1d1', rule: 'perpetual-check' })
		]);
		expect(g.play('e1d1')).toBeNull();
	});
});

describe('draw countdowns', () => {
	it('chess counts down the 50-move rule', () => {
		const g = new ChessGame('4k3/8/8/8/8/8/8/R3K3 w - - 97 80');
		expect(g.drawWatch()).toMatchObject({ pliesLeft: 3, repeats: 1 });
		playAll(g, ['a1a2', 'e8d8', 'a2a3']);
		expect(g.status()).toMatchObject({ over: true, reason: 'fifty-move' });
	});

	it('checkers counts quiet moves', () => {
		const g = new CheckersGame('8');
		expect(g.drawWatch()).toEqual({ pliesLeft: 80, repeats: 1, forcing: null });
		g.play(g.legalMoves()[0].uci);
		expect(g.drawWatch().pliesLeft).toBe(80);
	});

	it('go names the ko point', () => {
		const g = new GoGame(9);
		// A classic ko: Black takes one stone and White may not take straight back.
		playAll(g, ['b0', 'c0', 'a1', 'd1', 'b2', 'c2', 'c1', 'b1']);
		expect(g.bannedMoves()).toEqual([expect.objectContaining({ uci: 'c1', rule: 'ko' })]);
	});
});
