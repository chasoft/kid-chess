import { describe, expect, it } from 'vitest';
import type { Game } from '#lib/types.js';
import { detectOpening, openingLabel } from './openings.js';
import { buildSkillProfile } from './profile.js';

let seq = 0;
function makeGame(over: Partial<Game> = {}): Game {
	seq++;
	return {
		id: `sp-${seq}`,
		profileId: 'p1',
		gameType: 'chess',
		result: 'win',
		moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5',
		accuracy: 82,
		mode: 'bot',
		botLevel: 2,
		playerSide: 'w',
		evals: [],
		moveCounts: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
		createdAt: `2026-04-${String((seq % 28) + 1).padStart(2, '0')}T10:00:00.000Z`,
		updatedAt: '2026-04-01T10:00:00.000Z',
		...over
	};
}

describe('detectOpening', () => {
	it('picks the longest matching Chess ECO line', () => {
		const gp = detectOpening('chess', 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3');
		expect(gp).toMatchObject({ code: 'C50', en: 'Giuoco Piano' });
		expect(openingLabel(gp!, 'en')).toBe('C50 Giuoco Piano');

		const ck = detectOpening('chess', 'e2e4 c7c6 d2d4 d7d5 b1c3');
		expect(ck).toMatchObject({ code: 'B12', en: 'Caro-Kann Defense' });
		expect(openingLabel(ck!, 'vi')).toBe('B12 Phòng thủ Caro-Kann');
	});

	it('identifies Xiangqi openings without showing internal XQ codes', () => {
		const xq = detectOpening('xiangqi', 'h2e2 h9g7 h0g2 b9c7');
		expect(xq).toMatchObject({ code: 'XQ4', vi: 'Pháo đầu đối Bình phong mã' });
		expect(openingLabel(xq!, 'vi')).toBe('Pháo đầu đối Bình phong mã');
	});

	it('returns null for unsupported variants or too few moves', () => {
		expect(detectOpening('chess', 'e2e4')).toBeNull();
		expect(detectOpening('go', 'a1 b2 c3')).toBeNull();
	});
});

describe('buildSkillProfile', () => {
	it('marks jieqi and gomoku as unsupported', () => {
		const p = buildSkillProfile([makeGame({ gameType: 'gomoku' })], 'gomoku');
		expect(p.supported).toBe(false);
		expect(p.totalGames).toBe(1);
		expect(p.analyzedGames).toBe(0);
	});

	it('computes 3-phase accuracy, advantage conversion, and 6-axis scores', () => {
		// Opening (plies 1..20) + transition into a Rook+Pawn endgame by trading queens/minors.
		const italianWin = makeGame({
			result: 'win',
			playerSide: 'w',
			moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5',
			evals: [
				{ ply: 0, cp: 0 },
				{ ply: 1, cp: 25, quality: 'best', accuracy: 96, bestMove: 'e2e4' },
				{ ply: 2, cp: 20 },
				{ ply: 3, cp: 35, quality: 'best', accuracy: 94, bestMove: 'g1f3' },
				{ ply: 4, cp: 40 },
				{ ply: 5, cp: 340, quality: 'good', accuracy: 88, bestMove: 'f1c4' }
			]
		});
		const italianWin2 = makeGame({
			result: 'win',
			playerSide: 'w',
			moves: 'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5',
			evals: [
				{ ply: 0, cp: 0 },
				{ ply: 1, cp: 25, quality: 'best', accuracy: 92, bestMove: 'e2e4' },
				{ ply: 2, cp: 20 },
				{ ply: 3, cp: 35, quality: 'good', accuracy: 86, bestMove: 'g1f3' },
				{ ply: 4, cp: 40 },
				{ ply: 5, cp: 320, quality: 'best', accuracy: 95, bestMove: 'f1c4' }
			]
		});
		// A game where kid had +400 cp and still lost -> hurts conversion & adds conversionSlip.
		const blownLead = makeGame({
			result: 'loss',
			playerSide: 'w',
			moves: 'e2e4 e7e5 g1f3 b8c6',
			evals: [
				{ ply: 0, cp: 0 },
				{ ply: 1, cp: 420, quality: 'best', accuracy: 95, bestMove: 'e2e4' },
				{ ply: 2, cp: 400 },
				{ ply: 3, cp: -350, quality: 'blunder', accuracy: 15, bestMove: 'f1c4' }
			]
		});

		const profile = buildSkillProfile([italianWin, italianWin2, blownLead], 'chess');
		expect(profile.supported).toBe(true);
		expect(profile.totalGames).toBe(3);
		expect(profile.analyzedGames).toBe(3);
		expect(profile.winningGames).toBe(3);
		expect(profile.convertedWins).toBe(2);
		expect(profile.conversionRate).toBe(67);
		expect(profile.blunders).toBe(1);
		expect(profile.bestMoves).toBe(5);
		expect(profile.phases.opening.moves).toBe(8);
		expect(profile.phases.opening.accuracy).toBeGreaterThan(75);
		expect(profile.axes.find((a) => a.key === 'conversion')?.score).toBe(67);
		expect(profile.axes.find((a) => a.key === 'opening')?.score).toBeGreaterThan(75);

		// Italian opening (played twice as White, 100% score) should show up in Top Strengths.
		expect(profile.strengths.some((s) => s.kind === 'opening' && s.opening?.code === 'C50')).toBe(
			true
		);
		// Blown lead should surface conversionSlip weakness with example pointing to ply 3.
		const convWeak = profile.weaknesses.find((w) => w.key === 'conversionSlip');
		expect(convWeak).toBeDefined();
		expect(convWeak?.examples[0]).toMatchObject({ gameId: blownLead.id, ply: 3 });
	});

	it('detects hanging pieces and missed checkmate in Chess', () => {
		// 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 (hangs f7? no, next move White plays Qf3 instead of Qxf7#? Wait: 3... g6 -> 4. Qf3)
		// Better: 1. e4 e5 2. Bc4 Nc6 3. Qh5 d6 (now Qxf7 is mate in 1!) -> White plays 4. Nf3? (missedMate)
		// And Black plays 4... Bg4? -> White plays 5. Ng5?? (hangs nothing? Let's hang Queen: 4. Qa5? illegal; 4. Qh6?? hangs Queen to g7 or Nxh6!)
		const g = makeGame({
			result: 'loss',
			playerSide: 'w',
			moves: 'e2e4 e7e5 f1c4 b8c6 d1h5 d7d6 h5g6',
			evals: [
				{ ply: 0, cp: 0 },
				{ ply: 6, cp: 0, mate: 1 },
				// Ply 7: White plays Qg6?? missing Qxf7# AND hanging Queen to f7/h7 pawns!
				{ ply: 7, cp: -900, quality: 'blunder', accuracy: 5, bestMove: 'h5f7' }
			]
		});
		const profile = buildSkillProfile([g], 'chess');
		const keys = profile.weaknesses.map((w) => w.key);
		expect(keys).toContain('missedMate');
		expect(keys).toContain('hangingPiece');
		expect(profile.reviewQueue).toHaveLength(1);
		expect(profile.reviewQueue[0]).toMatchObject({ gameId: g.id, ply: 7, bestMove: 'h5f7' });
	});

	it('works cleanly for Xiangqi games and detects openings', () => {
		const xq1 = makeGame({
			gameType: 'xiangqi',
			result: 'win',
			playerSide: 'w',
			moves: 'h2e2 h9g7 h0g2 b9c7',
			evals: [
				{ ply: 0, cp: 0 },
				{ ply: 1, cp: 30, quality: 'best', accuracy: 95, bestMove: 'h2e2' },
				{ ply: 2, cp: 20 },
				{ ply: 3, cp: 40, quality: 'good', accuracy: 88, bestMove: 'h0g2' }
			]
		});
		const xq2 = makeGame({
			gameType: 'xiangqi',
			result: 'win',
			playerSide: 'w',
			moves: 'h2e2 h9g7 h0g2 b9c7',
			evals: [
				{ ply: 0, cp: 0 },
				{ ply: 1, cp: 30, quality: 'best', accuracy: 91, bestMove: 'h2e2' },
				{ ply: 2, cp: 20 },
				{ ply: 3, cp: -220, quality: 'mistake', accuracy: 42, bestMove: 'i0h0' }
			]
		});
		const profile = buildSkillProfile([xq1, xq2], 'xiangqi');
		expect(profile.supported).toBe(true);
		expect(profile.analyzedGames).toBe(2);
		expect(profile.strengths.some((s) => s.kind === 'opening' && s.opening?.code === 'XQ4')).toBe(
			true
		);
		expect(profile.phases.opening.moves).toBe(4);
		expect(profile.weaknesses.some((w) => w.key === 'openingSlip')).toBe(true);
	});
});
