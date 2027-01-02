import { describe, expect, it } from 'vitest';
import { createGame } from './index.js';
import {
	addVariationMove,
	formatPvFromMoves,
	removeVariationBranch,
	replayToPly,
	type VariationBranch
} from './variations.js';

describe('variations', () => {
	it('replays to any past ply and into a variation branch without mutating main moves', () => {
		const g = createGame('chess');
		const m1 = g.play('e2e4')!;
		const m2 = g.play('e7e5')!;
		const m3 = g.play('g1f3')!;
		const main = [m1, m2, m3];

		const at1 = replayToPly('chess', main, 1);
		expect(at1.history()).toHaveLength(1);
		expect(at1.turn()).toBe('b');

		// Alternate reply 1... c5
		const alt1 = at1.play('c7c5')!;
		const res1 = addVariationMove([], 1, null, 0, alt1);
		expect(res1.branches).toHaveLength(1);
		expect(res1.branchStep).toBe(1);

		// Continue variation 2. d4
		const atVar1 = replayToPly('chess', main, 1, res1.branches[0], 1);
		const alt2 = atVar1.play('d2d4')!;
		const res2 = addVariationMove(res1.branches, 1, res1.activeBranchId, res1.branchStep, alt2);
		expect(res2.branches).toHaveLength(1);
		expect(res2.branches[0].moves.map((m) => m.uci)).toEqual(['c7c5', 'd2d4']);
		expect(res2.branchStep).toBe(2);

		// Forking from step 1 with a different move 2. Nf3 creates a second branch
		const alt2b = replayToPly('chess', main, 1, res2.branches[0], 1).play('g1f3')!;
		const res3 = addVariationMove(res2.branches, 1, res2.activeBranchId, 1, alt2b);
		expect(res3.branches).toHaveLength(2);
		expect(res3.branches[1].moves.map((m) => m.uci)).toEqual(['c7c5', 'g1f3']);

		// Removing a branch leaves the other intact
		const trimmed: VariationBranch[] = removeVariationBranch(res3.branches, res3.branches[0].id);
		expect(trimmed).toHaveLength(1);
		expect(trimmed[0].id).toBe(res3.branches[1].id);
	});

	it('formats UCI PV sequences into readable SAN and Xiangqi notation', () => {
		const chessPv = formatPvFromMoves('chess', [], ['e2e4', 'e7e5', 'g1f3', 'b8c6'], 4);
		expect(chessPv.map((s) => s.label)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);

		const xqPv = formatPvFromMoves('xiangqi', [], ['h2e2', 'h9g7'], 2);
		expect(xqPv).toHaveLength(2);
		expect(xqPv[0].label).toBe('炮二平五');
	});

	it('keeps two-character Reversi moves in a variation', () => {
		const base = createGame('othello');
		const first = base.play('d3')!;
		const pv = formatPvFromMoves('othello', [first], ['c5'], 6);
		expect(pv.map((s) => s.label)).toEqual(['c5']);
	});
});
