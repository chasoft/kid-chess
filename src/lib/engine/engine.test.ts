import { describe, expect, it } from 'vitest';
import { gameAccuracy, judgeMove } from './coach.js';
import { LEVELS, getLevel } from './levels.js';
import { hangingPieces } from './threats.js';
import {
	evalShare,
	formatScore,
	parseBestMove,
	parseInfo,
	coachHintOptions,
	collectMultiPvLines,
	multiPvOptions,
	scoreToCp,
	toFirstPov
} from './types.js';

describe('engine line parsing', () => {
	it('parses UCI info score cp and mate', () => {
		const cp = parseInfo('info depth 12 seldepth 16 multipv 1 score cp 143 nodes 10 pv e2e4 e7e5');
		expect(cp).toEqual({
			depth: 12,
			multipv: 1,
			score: { type: 'cp', value: 143 },
			pv: ['e2e4', 'e7e5']
		});
		const mate = parseInfo('info depth 5 multipv 2 score mate -3 pv h2e2');
		expect(mate?.score).toEqual({ type: 'mate', value: -3 });
		expect(mate?.multipv).toBe(2);
	});

	it('ignores bound scores and non-info lines', () => {
		expect(parseInfo('info depth 3 score cp 20 lowerbound')).toBeNull();
		expect(parseInfo('bestmove e2e4')).toBeNull();
	});

	it('parses bestmove for UCI and UCCI', () => {
		expect(parseBestMove('bestmove e2e4 ponder e7e5')).toBe('e2e4');
		expect(parseBestMove('bestmove h2e2')).toBe('h2e2');
		expect(parseBestMove('bestmove (none)')).toBeNull();
		expect(parseBestMove('info depth 1')).toBeUndefined();
	});

	it('normalizes scores to White/Red point of view', () => {
		expect(toFirstPov({ type: 'cp', value: 80 }, 'w')).toEqual({ type: 'cp', value: 80 });
		expect(toFirstPov({ type: 'cp', value: 80 }, 'b')).toEqual({ type: 'cp', value: -80 });
		expect(toFirstPov({ type: 'mate', value: 2 }, 'b')).toEqual({ type: 'mate', value: -2 });
	});

	it('formats compact eval labels and bar share', () => {
		expect(formatScore({ type: 'cp', value: 140 })).toBe('+1.4');
		expect(formatScore({ type: 'cp', value: -30 })).toBe('-0.3');
		expect(formatScore({ type: 'mate', value: 3 })).toBe('M3');
		expect(formatScore({ type: 'mate', value: -2 })).toBe('-M2');
		expect(evalShare({ type: 'cp', value: 0 })).toBeCloseTo(0.5);
		expect(evalShare({ type: 'mate', value: 1 })).toBe(1);
		expect(scoreToCp({ type: 'mate', value: 1 })).toBeGreaterThan(5000);
	});
});

describe('coach', () => {
	const cp = (value: number) => ({ type: 'cp' as const, value });

	it('classifies move quality from eval drop', () => {
		expect(judgeMove(cp(20), cp(20), { playedBest: true, sacrifice: true }).quality).toBe(
			'brilliant'
		);
		expect(judgeMove(cp(20), cp(15), { playedBest: true }).quality).toBe('great');
		expect(judgeMove(cp(20), cp(-10)).quality).toBe('good');
		expect(judgeMove(cp(20), cp(-60)).quality).toBe('inaccuracy');
		expect(judgeMove(cp(20), cp(-200)).quality).toBe('mistake');
		expect(judgeMove(cp(20), cp(-500)).quality).toBe('blunder');
		expect(judgeMove(cp(20), cp(-500)).badge).toContain('Blunder');
	});

	it('computes accuracy percent', () => {
		expect(judgeMove(cp(0), cp(0)).accuracy).toBe(100);
		const bad = judgeMove(cp(0), cp(-600)).accuracy;
		expect(bad).toBeLessThan(40);
		expect(gameAccuracy([])).toBeNull();
		expect(gameAccuracy([100, 80, 60])).toBe(80);
		expect(gameAccuracy([100, 100])).toBe(100);
	});
});

describe('beat dad ladder', () => {
	it('has six kid-friendly levels from Tiny Chick to Grandmaster', () => {
		expect(LEVELS.map((l) => l.name)).toEqual([
			'Tiny Chick',
			'Clever Fox',
			'Wise Owl',
			'Brave Lion',
			'Dad Mode',
			'Grandmaster'
		]);
		expect(LEVELS[0].slipChance).toBeGreaterThan(0);
		expect(LEVELS[5].skill).toBe(20);
		expect(getLevel(99).level).toBe(6);
		for (let i = 1; i < LEVELS.length; i++) {
			expect(LEVELS[i].skill).toBeGreaterThan(LEVELS[i - 1].skill);
			expect(LEVELS[i].depth).toBeGreaterThan(LEVELS[i - 1].depth);
		}
	});
});

describe('hanging pieces', () => {
	it('flags an undefended attacked chess piece', () => {
		// Black rook on d4 attacks the undefended white queen on d1? Use a clear case:
		// white queen on d4 attacked by black pawn on c5, queen undefended.
		const fen = '4k3/8/8/2p5/3Q4/8/8/4K3 w - - 0 1';
		expect(hangingPieces('chess', fen, 'w')).toContain('d4');
	});

	it('does not flag a defended piece attacked by a more valuable piece', () => {
		// White knight on c3 defended by pawn b2, attacked by black queen on c6.
		const fen = '4k3/8/2q5/8/8/2N5/1P6/4K3 w - - 0 1';
		expect(hangingPieces('chess', fen, 'w')).not.toContain('c3');
	});

	it('flags an undefended xiangqi piece', () => {
		// Red chariot on e5 attacked by black chariot on e8, nothing defends e5.
		const fen = '4k4/4r4/9/9/4R4/9/9/9/9/4K4 w - - 0 1';
		expect(hangingPieces('xiangqi', fen, 'w')).toContain('e5');
	});

	it('start positions have no hanging pieces', () => {
		expect(
			hangingPieces('chess', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'w')
		).toEqual([]);
		expect(
			hangingPieces(
				'xiangqi',
				'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
				'w'
			)
		).toEqual([]);
	});
});

describe('multi-pv and strong coach options', () => {
	it('collects deepest MultiPV lines sorted by rank', () => {
		const infos = [
			parseInfo('info depth 6 multipv 1 score cp 35 pv e2e4 e7e5'),
			parseInfo('info depth 6 multipv 2 score cp 20 pv d2d4 d7d5'),
			parseInfo('info depth 10 multipv 1 score cp 42 pv e2e4 c7c5 g1f3'),
			parseInfo('info depth 10 multipv 2 score cp 28 pv d2d4 g8f6'),
			parseInfo('info depth 10 multipv 3 score cp 15 pv g1f3 d7d5')
		].filter((x): x is NonNullable<typeof x> => x !== null);
		const lines = collectMultiPvLines(infos);
		expect(lines).toHaveLength(3);
		expect(lines[0]).toMatchObject({ multipv: 1, move: 'e2e4', pv: ['e2e4', 'c7c5', 'g1f3'] });
		expect(lines[1]).toMatchObject({ multipv: 2, move: 'd2d4' });
		expect(lines[2]).toMatchObject({ multipv: 3, move: 'g1f3' });
	});

	it('uses stronger depth for coach hints than casual bot presets', () => {
		const chessHint = coachHintOptions('chess');
		const xqHint = coachHintOptions('xiangqi');
		expect(chessHint.depth).toBeGreaterThan(getLevel(4).depth);
		expect(xqHint.depth).toBeGreaterThan(getLevel(4).depth);
		expect(multiPvOptions('chess').multiPV).toBe(3);
		expect(multiPvOptions('xiangqi').multiPV).toBe(3);
	});
});
