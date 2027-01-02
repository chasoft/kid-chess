import { describe, expect, it } from 'vitest';
import { parseCatalog } from '#lib/library/catalog.js';
import type { BookEntry } from '#lib/library/model.js';
import type { Game } from '#lib/types.js';
import { buildDrillDeck } from './drills.js';
import { buildDailyMissions, recommendBookForWeakness } from './missions.js';
import { buildSkillProfile } from './profile.js';

const CATALOG: BookEntry[] = parseCatalog({
	books: [
		{
			id: 'openings-1',
			game: 'chess',
			shelf: 'opening',
			title: 'Fun Openings',
			file: 'openings.pgn',
			level: 'beginner'
		},
		{
			id: 'mate-puzzles',
			game: 'chess',
			shelf: 'middle',
			title: 'Checkmate in 1 Puzzles',
			file: 'mate1.pgn',
			level: 'beginner',
			kind: 'puzzle',
			topics: ['missedMate', 'backRank']
		},
		{
			id: 'tactics-book',
			game: 'chess',
			shelf: 'middle',
			title: 'Middlegame Stories',
			file: 'mid.pgn',
			level: 'improver'
		}
	]
});

const SAMPLE_GAME: Game = {
	id: 'gm-1',
	profileId: 'p1',
	gameType: 'chess',
	result: 'loss',
	moves: 'e2e4 e7e5 f1c4 b8c6 d1h5 d7d6 h5g6',
	accuracy: 50,
	mode: 'bot',
	botLevel: 1,
	playerSide: 'w',
	evals: [
		{ ply: 0, cp: 0 },
		{ ply: 6, cp: 0, mate: 1 },
		{ ply: 7, cp: -900, quality: 'blunder', accuracy: 5, bestMove: 'h5f7' }
	],
	moveCounts: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 1 },
	createdAt: '2026-04-02T10:00:00.000Z',
	updatedAt: '2026-04-02T10:00:00.000Z'
};

describe('catalog puzzle/topic parsing and mission recommendations', () => {
	it('parses optional kind and topics in catalog.json', () => {
		expect(CATALOG).toHaveLength(3);
		expect(CATALOG[1]).toMatchObject({
			id: 'mate-puzzles',
			kind: 'puzzle',
			topics: ['missedMate', 'backRank']
		});
	});

	it('prefers exact-topic puzzle packs over generic shelf books', () => {
		const rec = recommendBookForWeakness(
			{ key: 'missedMate', shelf: 'middle' },
			'chess',
			CATALOG,
			[]
		);
		expect(rec?.book.id).toBe('mate-puzzles');
		expect(rec?.exactTopic).toBe(true);
	});

	it('builds drill, library, and play missions tailored to top weakness', () => {
		const profile = buildSkillProfile([SAMPLE_GAME], 'chess');
		const deck = buildDrillDeck('p1', [SAMPLE_GAME], profile, [], 1000);
		const missions = buildDailyMissions({
			profile,
			deck,
			catalog: CATALOG,
			records: [],
			nextLevel: 2
		});

		expect(missions.map((m) => m.kind)).toEqual(['drill', 'library', 'play']);
		expect(missions[0]).toMatchObject({ kind: 'drill', drillCount: 1, done: false });
		expect(missions[1].kind).toBe('library');
		expect(missions[1].book?.id).toBe('mate-puzzles');
		expect(missions[2]).toMatchObject({ kind: 'play', level: 2 });
	});
});
