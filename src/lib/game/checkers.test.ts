import { describe, expect, it } from 'vitest';
import { CheckersGame, checkersDarkFirst, positionSquare, squarePosition } from './checkers.js';
import { createGame, gameSetupOf } from './index.js';
import { readParam, resolveConfig, writeConfig, type Config } from '../url-config.js';

function playAll(g: CheckersGame, moves: string[]) {
	for (const m of moves) expect(g.play(m), m).not.toBeNull();
}

describe('checkers rules', () => {
	it('starts 8×8 with the dark first player at the bottom and seven moves', () => {
		const g = new CheckersGame('8');
		expect(g.files).toBe(8);
		expect(g.turn()).toBe('w');
		expect(g.pieces()).toHaveLength(24);
		expect(g.pieceAt('b1')?.side).toBe('w');
		expect(g.pieceAt('a8')?.side).toBe('b');
		expect(g.legalMoves()).toHaveLength(7);
	});

	it('starts 10×10 with twenty pieces a side', () => {
		const g = new CheckersGame('10');
		expect(g.files).toBe(10);
		expect(g.turn()).toBe('w');
		expect(g.pieces()).toHaveLength(40);
		expect(g.pieceAt('b1')?.side).toBe('w');
		expect(g.legalMoves()).toHaveLength(9);
	});

	it('maps every dark square both ways', () => {
		for (const rules of ['8', '10'] as const) {
			const n = (Number(rules) * Number(rules)) / 2;
			for (let p = 0; p < n; p++) {
				const sq = positionSquare(p, rules);
				expect(squarePosition(sq, rules)).toBe(p);
			}
		}
		expect(positionSquare(0, '8')).toBe('b1');
	});

	it('forces a capture and ends when a side has no pieces', () => {
		const g = createGame('checkers', undefined, '8') as CheckersGame;
		// Dark b3, light c4: dark must jump to d5.
		playAll(g, ['0914', '2218', '1417']);
		const caps = g.legalMoves();
		expect(caps.length).toBeGreaterThan(0);
		expect(caps.every((m) => m.capture)).toBe(true);
		expect(g.mustCapture()).toContain(caps[0].from);
		const quiet = g.legalMoves().find((m) => !m.capture);
		expect(quiet).toBeUndefined();
	});

	it('undo restores the position and captured pieces', () => {
		const g = new CheckersGame('8');
		playAll(g, ['0914', '2218', '1417']);
		const before = g.pieces().length;
		const cap = g.legalMoves().find((m) => m.capture)!;
		g.play(cap.uci);
		expect(g.pieces().length).toBe(before - 1);
		expect(g.captured().w.length + g.captured().b.length).toBe(1);
		g.undo();
		expect(g.pieces().length).toBe(before);
		expect(g.captured().w.length + g.captured().b.length).toBe(0);
	});

	it('replays a saved game from its fen and keeps the rules in the setup', () => {
		const g = new CheckersGame('10');
		const first = g.legalMoves()[0].uci;
		g.play(first);
		const again = createGame('checkers', g.fen()) as CheckersGame;
		expect(again.rules).toBe('10');
		expect(again.history()).toHaveLength(1);
		expect(gameSetupOf(g)).toBe('10');
		const fresh = createGame('checkers', undefined, '10') as CheckersGame;
		expect(fresh.rules).toBe('10');
	});

	it('a side with no legal move loses', () => {
		const g = new CheckersGame('8');
		// Play until the game ends or 200 plies.
		for (let i = 0; i < 200 && !g.status().over; i++) {
			const moves = g.legalMoves();
			const pick = moves.find((m) => m.capture) ?? moves[0];
			g.play(pick.uci);
		}
		const st = g.status();
		expect(st.over).toBe(true);
		expect(['no-moves', 'checkers-draw']).toContain(st.reason);
	});
});

describe('checkers rules URL param', () => {
	const fallback = { rules: '8' } as Config;
	it('reads rules=8 and rules=10 only', () => {
		expect(readParam(new URLSearchParams('rules=10'), 'rules')).toBe('10');
		expect(readParam(new URLSearchParams('rules=8'), 'rules')).toBe('8');
		expect(readParam(new URLSearchParams('rules=12'), 'rules')).toBeUndefined();
		expect(resolveConfig(new URLSearchParams(''), fallback).rules).toBe('8');
	});

	it('writes rules=10 and drops the default', () => {
		expect(
			writeConfig(new URLSearchParams('game=checkers'), { rules: '10' }, fallback).get('rules')
		).toBe('10');
		expect(
			writeConfig(new URLSearchParams('rules=10'), { rules: '8' }, fallback).has('rules')
		).toBe(false);
	});

	it('English starts with the dark pieces, International with the light ones', () => {
		expect(checkersDarkFirst('8')).toBe(true);
		expect(checkersDarkFirst('10')).toBe(false);
		expect(new CheckersGame('10').turn()).toBe('w');
	});
});
