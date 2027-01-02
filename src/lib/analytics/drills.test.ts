import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup } from '#lib/backup.js';
import { db } from '#lib/db.js';
import type { Game } from '#lib/types.js';
import {
	buildDrillDeck,
	drillsForWeakness,
	MASTERED_BOX,
	nextDrillProgress,
	recordDrillOutcome
} from './drills.js';
import { buildSkillProfile } from './profile.js';

function chessGame(over: Partial<Game> = {}): Game {
	return {
		id: 'g-drill-1',
		profileId: 'p1',
		gameType: 'chess',
		result: 'loss',
		moves: 'e2e4 e7e5 f1c4 b8c6 d1h5 d7d6 h5g6',
		accuracy: 55,
		mode: 'bot',
		botLevel: 2,
		playerSide: 'w',
		evals: [
			{ ply: 0, cp: 0 },
			{ ply: 1, cp: 20, quality: 'best', accuracy: 95, bestMove: 'e2e4' },
			{ ply: 6, cp: 0, mate: 1 },
			{ ply: 7, cp: -900, quality: 'blunder', accuracy: 5, bestMove: 'h5f7' }
		],
		moveCounts: { best: 1, good: 0, inaccuracy: 0, mistake: 0, blunder: 1 },
		createdAt: '2026-04-02T10:00:00.000Z',
		updatedAt: '2026-04-02T10:00:00.000Z',
		...over
	};
}

beforeEach(async () => {
	await db.profiles.clear();
	await db.games.clear();
	await db.drillProgress.clear();
});

describe('mistake drills & spaced repetition', () => {
	it('extracts reviewable mistake drills and advances Leitner mastery', async () => {
		const g = chessGame();
		const profile = buildSkillProfile([g], 'chess');
		const t0 = Date.parse('2026-04-05T08:00:00.000Z');

		const deck0 = buildDrillDeck('p1', [g], profile, [], t0);
		expect(deck0.totalCount).toBe(1);
		expect(deck0.due).toHaveLength(1);
		expect(deck0.masteredCount).toBe(0);
		const card = deck0.due[0];
		expect(card.beforeMoves).toBe('e2e4 e7e5 f1c4 b8c6 d1h5 d7d6');
		expect(card.playedUci).toBe('h5g6');
		expect(card.bestUci).toBe('h5f7');
		expect(card.weaknessKey).toBe('missedMate');

		// Filter drills by weakness works.
		expect(drillsForWeakness(deck0, 'missedMate')).toHaveLength(1);
		expect(drillsForWeakness(deck0, 'rookEndgame')).toHaveLength(0);

		// First clean solve moves to box 1 and schedules +1 day.
		const p1 = await recordDrillOutcome('p1', card, true, t0);
		expect(p1.box).toBe(1);
		expect(p1.streak).toBe(1);
		const deckSameDay = buildDrillDeck('p1', [g], profile, [p1], t0 + 1000);
		expect(deckSameDay.due).toHaveLength(0);
		expect(deckSameDay.masteredCount).toBe(0);

		// Next day it is due again; second clean solve masters it!
		const t1 = t0 + 25 * 60 * 60 * 1000;
		const deckNextDay = buildDrillDeck('p1', [g], profile, [p1], t1);
		expect(deckNextDay.due).toHaveLength(1);

		const p2 = await recordDrillOutcome('p1', card, true, t1);
		expect(p2.box).toBe(MASTERED_BOX);
		const deckMastered = buildDrillDeck('p1', [g], profile, [p2], t1 + 1000);
		expect(deckMastered.masteredCount).toBe(1);
		expect(deckMastered.due).toHaveLength(0);

		// Missing resets back to box 0.
		const missed = nextDrillProgress('p1', card, p2, false, t1 + 2000);
		expect(missed.box).toBe(0);
		expect(missed.streak).toBe(0);
	});

	it('round-trips drillProgress through backup export and import', async () => {
		const g = chessGame();
		const profile = buildSkillProfile([g], 'chess');
		const card = buildDrillDeck('p1', [g], profile, [], 1000).due[0];
		const saved = await recordDrillOutcome('p1', card, true, 1000);
		await db.games.add(g);

		const exported = JSON.stringify(await exportBackup());
		await db.games.clear();
		await db.drillProgress.clear();

		await importBackup(exported);
		expect(await db.drillProgress.get(saved.id)).toEqual(saved);
	});

	it('builds mistake drills and skill profiles for saved Reversi games with two-character moves', async () => {
		const g: Game = {
			id: 'g-othello-1',
			profileId: 'p1',
			gameType: 'othello',
			result: 'loss',
			moves: 'd3 c3 b3 b2 f5',
			accuracy: 72,
			mode: 'bot',
			botLevel: 2,
			playerSide: 'w',
			evals: [
				{ ply: 0, cp: 0 },
				{ ply: 1, cp: 0, quality: 'best', accuracy: 100, bestMove: 'd3' },
				{ ply: 2, cp: 0 },
				{ ply: 3, cp: -400, quality: 'blunder', accuracy: 30, bestMove: 'c5' }
			],
			moveCounts: { best: 1, good: 0, inaccuracy: 0, mistake: 0, blunder: 1 },
			createdAt: '2026-04-02T10:00:00.000Z',
			updatedAt: '2026-04-02T10:00:00.000Z'
		};
		await db.games.add(g);
		const profile = buildSkillProfile([g], 'othello');
		expect(profile.supported).toBe(true);
		expect(profile.analyzedGames).toBe(1);
		const deck = buildDrillDeck('p1', [g], profile, [], 1000);
		expect(deck.totalCount).toBe(1);
		expect(deck.due[0]).toMatchObject({
			gameType: 'othello',
			beforeMoves: 'd3 c3',
			playedUci: 'b3',
			bestUci: 'c5',
			side: 'w'
		});
		const exported = JSON.stringify(await exportBackup());
		await db.games.clear();
		await importBackup(exported);
		expect(await db.games.get(g.id)).toEqual(g);
	});
});
