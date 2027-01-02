import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup } from '#lib/backup.js';
import { db } from '#lib/db.js';
import type { Game } from '#lib/types.js';
import {
	averageAccuracy,
	accuracyTrend,
	bucketQuality,
	countQualities,
	evalToY,
	formatEval,
	graphPoints,
	levelsBeaten,
	replayFrames,
	reviewStory,
	summarize,
	type EvalPoint
} from './analytics.js';

let n = 0;
const game = (over: Partial<Game> = {}): Game => ({
	id: `g-${++n}`,
	profileId: 'p1',
	gameType: 'chess',
	result: 'win',
	moves: 'e2e4 e7e5',
	accuracy: 80,
	mode: 'bot',
	botLevel: 1,
	playerSide: 'w',
	evals: [],
	moveCounts: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
	createdAt: `2026-01-${String(n).padStart(2, '0')}T00:00:00.000Z`,
	updatedAt: '2026-01-01T00:00:00.000Z',
	...over
});

beforeEach(async () => {
	await db.profiles.clear();
	await db.games.clear();
});

describe('stats aggregation', () => {
	it('counts W/D/L and averages accuracy', () => {
		const s = summarize([
			game({ result: 'win', accuracy: 90 }),
			game({ result: 'draw', accuracy: 70 }),
			game({ result: 'loss', accuracy: null }),
			game({ result: 'win', accuracy: 80 })
		]);
		expect(s).toMatchObject({ played: 4, wins: 2, draws: 1, losses: 1, avgAccuracy: 80 });
	});

	it('counts the current win streak from the newest game', () => {
		const games = [
			game({ result: 'win', createdAt: '2026-02-01T00:00:00.000Z' }),
			game({ result: 'loss', createdAt: '2026-02-02T00:00:00.000Z' }),
			game({ result: 'win', createdAt: '2026-02-03T00:00:00.000Z' }),
			game({ result: 'win', createdAt: '2026-02-04T00:00:00.000Z' })
		];
		expect(summarize(games).streak).toBe(2);
		expect(
			summarize([...games, game({ result: 'draw', createdAt: '2026-02-05T00:00:00.000Z' })]).streak
		).toBe(0);
		expect(summarize([]).avgAccuracy).toBeNull();
	});

	it('finds Beat Dad levels beaten per variant, ignoring losses and 2-player games', () => {
		const beaten = levelsBeaten([
			game({ gameType: 'chess', botLevel: 3, result: 'win' }),
			game({ gameType: 'chess', botLevel: 5, result: 'loss' }),
			game({ gameType: 'chess', botLevel: 2, result: 'win' }),
			game({ gameType: 'xiangqi', botLevel: 6, result: 'win' }),
			game({ gameType: 'xiangqi', mode: 'local', botLevel: null, result: 'win' })
		]);
		expect(beaten).toEqual({
			chess: 3,
			xiangqi: 6,
			jieqi: 0,
			gomoku: 0,
			checkers: 0,
			go: 0,
			othello: 0,
			shogi: 0,
			backgammon: 0
		});
	});

	it('builds an accuracy trend oldest first', () => {
		const t = accuracyTrend([
			game({ accuracy: 50, createdAt: '2026-03-01T00:00:00.000Z' }),
			game({ accuracy: 90, createdAt: '2026-03-03T00:00:00.000Z' }),
			game({ accuracy: null, createdAt: '2026-03-02T00:00:00.000Z' })
		]);
		expect(t.map((x) => x.accuracy)).toEqual([50, 90]);
	});
});

describe('move quality counts and accuracy', () => {
	it('buckets coach qualities and counts them', () => {
		expect(bucketQuality('brilliant')).toBe('best');
		expect(bucketQuality('great')).toBe('best');
		expect(bucketQuality('mistake')).toBe('mistake');
		const pts: EvalPoint[] = [
			{ ply: 0, cp: 0 },
			{ ply: 1, cp: 20, quality: 'best', accuracy: 100 },
			{ ply: 2, cp: 0 },
			{ ply: 3, cp: -200, quality: 'blunder', accuracy: 20 }
		];
		expect(countQualities(pts)).toEqual({
			best: 1,
			good: 0,
			inaccuracy: 0,
			mistake: 0,
			blunder: 1
		});
		expect(averageAccuracy(pts)).toBe(60);
		expect(averageAccuracy([])).toBeNull();
	});
});

describe('eval graph normalization', () => {
	it('clamps to ±600 and puts positive scores on top', () => {
		expect(evalToY(0)).toBe(0.5);
		expect(evalToY(600)).toBe(0);
		expect(evalToY(-600)).toBe(1);
		expect(evalToY(5000)).toBe(0);
		expect(evalToY(-5000)).toBe(1);
		expect(evalToY(300)).toBeCloseTo(0.25);
	});

	it('pushes mates to the edges and fills missing plies', () => {
		const pts = graphPoints(
			[
				{ ply: 1, cp: 100 },
				{ ply: 3, cp: 0, mate: -2, quality: 'blunder' }
			],
			3
		);
		expect(pts.map((p) => p.cp)).toEqual([0, 100, 100, -10000]);
		expect(pts[3].y).toBe(1);
		expect(pts[3].quality).toBe('blunder');
		expect(pts[3].x).toBe(1);
		expect(formatEval({ cp: 0, mate: 3 })).toBe('M3');
		expect(formatEval({ cp: -140 })).toBe('-1.4');
	});
});

describe('replay', () => {
	it('rebuilds chess and xiangqi positions from saved moves', () => {
		const chess = replayFrames('chess', 'e2e4 e7e5 g1f3');
		expect(chess.frames).toHaveLength(4);
		expect(chess.frames[3].label).toBe('Nf3');
		expect(chess.frames[3].lastMove).toEqual({ from: 'g1', to: 'f3' });
		const xq = replayFrames('xiangqi', 'h2e2 h9g7');
		expect(xq.frames).toHaveLength(3);
		expect(xq.files).toBe(9);
		expect(xq.ranks).toBe(10);
	});
});

describe('saved games with analytics', () => {
	it('round-trips evals and move counts through Dexie and backup export/import', async () => {
		const g = game({
			evals: [
				{ ply: 0, cp: 0 },
				{ ply: 1, cp: 30, quality: 'best', accuracy: 100, bestMove: 'e2e4' },
				{ ply: 3, cp: 0, mate: 2, quality: 'good', accuracy: 95 }
			],
			moveCounts: { best: 1, good: 1, inaccuracy: 0, mistake: 0, blunder: 0 },
			playerSide: 'b',
			botLevel: 4
		});
		await db.games.add(g);
		expect(await db.games.get(g.id)).toEqual(g);
		const text = JSON.stringify(await exportBackup());
		await db.games.clear();
		const s = await importBackup(text);
		expect(s.gamesAdded).toBe(1);
		expect(await db.games.get(g.id)).toEqual(g);
	});

	it('skips imported games with broken analytics fields', async () => {
		const bad = { ...game(), moveCounts: { best: 1 } };
		const text = JSON.stringify({
			format: 'kidchess',
			version: 1,
			exportedAt: '',
			profiles: [],
			games: [bad]
		});
		await expect(importBackup(text)).rejects.toThrow();
	});
});

describe('reviewStory', () => {
	const evals: EvalPoint[] = [
		{ ply: 0, cp: 0 },
		{ ply: 1, cp: 20, quality: 'good' },
		{ ply: 2, cp: 30, quality: 'good' },
		{ ply: 3, cp: -300, quality: 'blunder' }
	];

	it('names the move where the game turned for the side the kid played', () => {
		expect(reviewStory(evals, 'w')).toEqual({ key: 'chart.turned', ply: 3 });
		expect(reviewStory(evals, 'b')).toEqual({ key: 'chart.noTurn' });
	});

	it('falls back to the biggest slip, then to the result', () => {
		const slip: EvalPoint[] = [{ ply: 1, cp: -80, quality: 'mistake' }];
		expect(reviewStory(slip, 'w')).toEqual({ key: 'chart.slips', ply: 1 });
		expect(reviewStory(evals.slice(0, 3), 'w', 'win')).toEqual({ key: 'chart.steadyWin' });
	});

	it('says nothing without move analysis', () => {
		expect(reviewStory([{ ply: 0, cp: 0 }], 'w')).toBeNull();
	});
});
