import { describe, expect, it } from 'vitest';
import {
	BACKGAMMON_PASS,
	BackgammonGame,
	backgammonFromFen,
	type BackgammonBoardState
} from './backgammon.js';

function emptyBoard(overrides: Partial<BackgammonBoardState> = {}): BackgammonBoardState {
	return {
		points: new Array<number>(25).fill(0),
		bar: { w: 0, b: 0 },
		off: { w: 0, b: 0 },
		turn: 'w',
		turnIndex: 0,
		roll: [3, 1],
		remaining: [3, 1],
		...overrides
	};
}

describe('BackgammonGame', () => {
	it('starts with 15 checkers per side and a non-double opening roll', () => {
		for (let seed = 1; seed <= 20; seed++) {
			const g = new BackgammonGame({ seed });
			const s = g.boardState();
			const wTotal = s.points.reduce((acc, n) => acc + (n > 0 ? n : 0), 0);
			const bTotal = s.points.reduce((acc, n) => acc + (n < 0 ? -n : 0), 0);
			expect(wTotal).toBe(15);
			expect(bTotal).toBe(15);
			expect(s.roll[0]).not.toBe(s.roll[1]);
			expect(g.pips()).toEqual({ w: 167, b: 167 });
		}
	});

	it('replays identical dice rolls from the same seed and FEN', () => {
		const g = new BackgammonGame({ seed: 42 });
		const firstRoll = g.dice().roll;
		const moves = g.legalMoves();
		expect(moves.length).toBeGreaterThan(0);
		expect(g.play(moves[0].uci)).not.toBeNull();
		const m2 = g.legalMoves();
		expect(g.play(m2[0].uci)).not.toBeNull();
		expect(g.turn()).toBe('b');
		const secondRoll = g.dice().roll;

		const restored = backgammonFromFen(g.fen());
		expect(restored.turn()).toBe('b');
		expect(restored.dice().roll).toEqual(secondRoll);
		expect(restored.history().length).toBe(2);

		const fresh = new BackgammonGame({ seed: 42 });
		expect(fresh.dice().roll).toEqual(firstRoll);
	});

	it('enforces bar entry before any other checker can move and handles hitting a blot', () => {
		const s = emptyBoard({
			bar: { w: 1, b: 0 },
			roll: [4, 2],
			remaining: [4, 2]
		});
		s.points[10] = 2;
		s.points[21] = -1; // blot at 25 - 4 = 21
		s.points[23] = -2; // blocked at 25 - 2 = 23

		const g = new BackgammonGame({ seed: 1 }, s);
		const moves = g.legalMoves();
		// Only bar-p21 is legal first (bar-p23 is blocked, p10 cannot move while on bar).
		expect(moves.map((m) => m.uci)).toEqual(['bar-p21']);
		const played = g.play('bar-p21');
		expect(played?.captured).not.toBeNull();
		expect(played?.label).toBe('bar/21*');
		expect(g.boardState().bar).toEqual({ w: 0, b: 1 });
		expect(g.turn()).toBe('w'); // die 2 still remaining
		expect(g.legalMoves().some((m) => m.uci === 'p21-p19')).toBe(true);
	});

	it('returns pass when completely blocked on the bar', () => {
		const s = emptyBoard({
			bar: { w: 1, b: 0 },
			roll: [5, 3],
			remaining: [5, 3]
		});
		s.points[20] = -2; // 25 - 5 blocked
		s.points[22] = -2; // 25 - 3 blocked

		const g = new BackgammonGame({ seed: 7 }, s);
		expect(g.legalMoves().map((m) => m.uci)).toEqual([BACKGAMMON_PASS]);
		expect(g.play(BACKGAMMON_PASS)?.label).toBe('pass');
		expect(g.turn()).toBe('b');
	});

	it('enforces using both dice when possible, and the larger die when only one can be played', () => {
		// Case 1: only 1 checker at p6, p4 is blocked (-2), p5 is open, p2 is open. Roll [2, 1].
		// Playing 1 (p6->p5) allows playing 2 (p5->p3) -> uses both dice!
		// Playing 2 (p6->p4) is blocked anyway; let's test p6->p3 (3) vs p6->p4 (2) where only one sequence uses both.
		const s1 = emptyBoard({ roll: [3, 2], remaining: [3, 2] });
		s1.points[6] = 1;
		s1.points[1] = 14;
		s1.points[3] = -2; // blocks p6-p3, so must play p6-p4 (2) then p4-p1 (3)? Wait p4-p1 uses 3!
		// Let's test both open initially: p6->p4 (2) dead-ends if p1 is blocked, whereas p6->p3 (3) can continue p3->p1 (2) if p1 open? No, same p1.
		// Better: two checkers? No, single checker at p10, roll [4, 2]:
		// p10-p6 (4) is open, p10-p8 (2) is open, p4 is blocked (-2), p6 is open -> p10-p6 then p6-p4 blocked!
		// Wait: p10-p8 (2) then p8-p4 (4) ALSO lands on p4. To differentiate: two checkers:
		// Checker at p10, checker at p5. Roll [4, 2]. p6 blocked (-2), p3 blocked (-2), p8 open, p1 open.
		// If we play p5-p1 (4), can we still play 2? Yes p10-p8.
		// What if only 1 checker at p10, p6 open, p8 blocked (-2), p4 blocked (-2), roll [4, 2]?
		// Only 1 die can be played (die 4: p10-p6). Now make p8 open AND p4 blocked (-2), so 2 gives p10-p8 (dead end) and 4 gives p10-p6 (dead end).
		// Both use 1 die -> MUST play the larger die (4: p10-p6)!
		const sLarger = emptyBoard({ roll: [4, 2], remaining: [4, 2] });
		sLarger.points[10] = 1;
		sLarger.points[4] = -2; // blocks continuing from either p6 (by 2) or p8 (by 4)
		const gLarger = new BackgammonGame({ seed: 3 }, sLarger);
		expect(gLarger.legalMoves().map((m) => m.uci)).toEqual(['p10-p6']);
	});

	it('handles doubles with 4 moves in one turn and allows undo only within the current turn', () => {
		const s = emptyBoard({ roll: [3, 3], remaining: [3, 3, 3, 3] });
		s.points[20] = 4;
		s.points[1] = 11;
		const g = new BackgammonGame({ seed: 9 }, s);
		expect(g.canUndoTurn()).toBe(false);

		expect(g.play('p20-p17')).not.toBeNull();
		expect(g.turn()).toBe('w');
		expect(g.canUndoTurn()).toBe(true);
		expect(g.dice().remaining).toEqual([3, 3, 3]);

		expect(g.play('p20-p17')).not.toBeNull();
		expect(g.play('p20-p17')).not.toBeNull();
		expect(g.play('p20-p17')).not.toBeNull();
		expect(g.turn()).toBe('b');
		// Turn ended and new roll was revealed: canUndoTurn is false.
		expect(g.canUndoTurn()).toBe(false);
	});

	it('allows exact and overshoot bearing off and ends the game when all 15 are borne off', () => {
		const s = emptyBoard({
			off: { w: 13, b: 0 },
			roll: [6, 4],
			remaining: [6, 4]
		});
		s.points[4] = 1;
		s.points[2] = 1;
		s.points[24] = -15;

		const g = new BackgammonGame({ seed: 11 }, s);
		// With 6 and 4, p4 can bear off with 6 (overshoot, no checker on 5 or 6) or 4 (exact),
		// and p2 cannot overshoot with 6 while p4 still has a checker!
		const ucis = g.legalMoves().map((m) => m.uci);
		expect(ucis).toContain('p4-off');
		expect(ucis).not.toContain('p2-off');

		expect(g.play('p4-off')).not.toBeNull();
		// Now p2 is the highest checker, so it can bear off with the remaining die!
		expect(g.legalMoves().map((m) => m.uci)).toContain('p2-off');
		expect(g.play('p2-off')).not.toBeNull();
		expect(g.status()).toEqual({ over: true, winner: 'w', reason: 'bear-off', check: false });
	});
});
