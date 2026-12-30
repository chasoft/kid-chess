import { beforeEach, describe, expect, it } from 'vitest';
import { replayFrames } from '#lib/analytics/analytics.js';
import { exportBackup, importBackup, parseBackup } from '#lib/backup.js';
import { db } from '#lib/db.js';
import { createGame, jieqiSetupOf } from '#lib/game/index.js';
import { randomSetup } from '#lib/game/jieqi.js';
import type { Game } from '#lib/types.js';

function seeded(seed: number) {
	let s = seed;
	return () => {
		s = (s * 1664525 + 1013904223) % 4294967296;
		return s / 4294967296;
	};
}

/** Play the first legal move each ply and return the UCI moves. */
function playSome(setup: unknown, plies: number): string[] {
	const g = createGame('jieqi', undefined, setup);
	const moves: string[] = [];
	for (let i = 0; i < plies && !g.status().over; i++) {
		const m = g.legalMoves()[i % g.legalMoves().length];
		if (!m || !g.play(m.uci)) break;
		moves.push(m.uci);
	}
	return moves;
}

const record = (setup: unknown, moves: string[]): Game => ({
	id: 'g-up',
	profileId: 'p-1',
	gameType: 'jieqi',
	result: 'win',
	moves: moves.join(' '),
	accuracy: null,
	mode: 'bot',
	botLevel: 2,
	playerSide: 'w',
	evals: [],
	moveCounts: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
	setup
});

beforeEach(async () => {
	await db.games.clear();
});

describe('saved Cờ Úp games', () => {
	it('replays with the same reveals as the played game', () => {
		const setup = randomSetup(seeded(7));
		const moves = playSome(setup, 12);
		const played = createGame('jieqi', undefined, setup);
		for (const m of moves) played.play(m);
		const replay = replayFrames('jieqi', moves.join(' '), setup);
		expect(replay.frames).toHaveLength(moves.length + 1);
		expect(replay.frames.at(-1)!.pieces).toEqual(played.pieces());
		expect(replay.frames.some((f) => f.pieces.some((p) => p.faceDown))).toBe(true);
		// Another shuffle would reveal different pieces.
		const other = replayFrames('jieqi', moves.join(' '), randomSetup(seeded(8)));
		expect(other.frames.at(-1)!.pieces).not.toEqual(played.pieces());
	});

	it('stores the hidden setup with the saved game and keeps it through export and import', async () => {
		const setup = randomSetup(seeded(3));
		const g = createGame('jieqi', undefined, setup);
		expect(jieqiSetupOf(g)).toEqual(setup);
		const saved = record(jieqiSetupOf(g), playSome(setup, 6));
		await db.games.add(saved);
		const text = JSON.stringify(await exportBackup());
		await db.games.clear();
		const summary = await importBackup(text);
		expect(summary.gamesAdded).toBe(1);
		const loaded = await db.games.get('g-up');
		expect(loaded?.setup).toEqual(setup);
		expect(replayFrames('jieqi', loaded!.moves, loaded!.setup).frames.at(-1)!.pieces).toEqual(
			replayFrames('jieqi', saved.moves, setup).frames.at(-1)!.pieces
		);
	});

	it('skips an imported Cờ Úp game without its hidden setup', () => {
		const setup = randomSetup(seeded(4));
		const good = record(setup, playSome(setup, 2));
		const bad = { ...record(setup, []), id: 'g-bad', setup: undefined };
		const { backup, skipped } = parseBackup(
			JSON.stringify({
				format: 'kidchess',
				version: 1,
				exportedAt: '',
				profiles: [],
				games: [good, bad]
			})
		);
		expect(backup.games.map((g) => g.id)).toEqual(['g-up']);
		expect(skipped).toBe(1);
	});

	it('writes readable Chinese notation and names the revealed piece', () => {
		const setup = randomSetup(seeded(5));
		const g = createGame('jieqi', undefined, setup);
		const labels: string[] = [];
		for (let i = 0; i < 10 && !g.status().over; i++) {
			const legal = g.legalMoves();
			const played = g.play(legal[0].uci)!;
			labels.push(played.label);
		}
		expect(labels.every((l) => !/^[a-i]\d[a-i]\d/.test(l))).toBe(true);
		expect(labels.some((l) => /（.+）/.test(l))).toBe(true);
		expect(labels[0]).toMatch(/^[车马炮相象仕士兵卒帅将]/);
	});

	it('labels every move of full random games without throwing', () => {
		let plies = 0;
		for (let seed = 1; seed <= 12; seed++) {
			const rnd = seeded(seed);
			const g = createGame('jieqi', undefined, randomSetup(rnd));
			for (let i = 0; i < 300 && !g.status().over; i++) {
				const legal = g.legalMoves();
				const played = g.play(legal[Math.floor(rnd() * legal.length)].uci)!;
				plies++;
				expect(played.label).toMatch(/^[车马炮相象仕士兵卒帅将前后中一二三四五六七八九]/);
			}
		}
		expect(plies).toBeGreaterThan(200);
	});

	it('labels moves when face-down pieces stand off their standard slots', () => {
		// Pieces on d5, d7 and e8 have no slot role, which normal setups never produce.
		const setup = {
			pieces: {
				e0: { side: 'w', role: 'king' },
				d7: { side: 'w', role: 'rook' },
				d5: { side: 'w', role: 'rook' },
				b0: { side: 'w', role: 'horse' },
				b2: { side: 'w', role: 'horse' },
				c0: { side: 'w', role: 'elephant' },
				c3: { side: 'w', role: 'elephant' },
				d0: { side: 'w', role: 'advisor' },
				e3: { side: 'w', role: 'advisor' },
				f0: { side: 'w', role: 'cannon' },
				g0: { side: 'w', role: 'cannon' },
				g3: { side: 'w', role: 'pawn' },
				h0: { side: 'w', role: 'pawn' },
				h2: { side: 'w', role: 'pawn' },
				i0: { side: 'w', role: 'pawn' },
				i3: { side: 'w', role: 'pawn' },
				e9: { side: 'b', role: 'king' },
				d9: { side: 'b', role: 'advisor' },
				f9: { side: 'b', role: 'advisor' },
				e8: { side: 'b', role: 'elephant' },
				a9: { side: 'b', role: 'rook' },
				b7: { side: 'b', role: 'rook' },
				b9: { side: 'b', role: 'horse' },
				c6: { side: 'b', role: 'horse' },
				c9: { side: 'b', role: 'elephant' },
				e6: { side: 'b', role: 'cannon' },
				g6: { side: 'b', role: 'cannon' },
				g9: { side: 'b', role: 'pawn' },
				h7: { side: 'b', role: 'pawn' },
				h9: { side: 'b', role: 'pawn' },
				i6: { side: 'b', role: 'pawn' },
				i9: { side: 'b', role: 'pawn' }
			}
		};
		const g = createGame('jieqi', undefined, setup);
		for (const uci of ['b0c2', 'c6c5', 'd7d9']) {
			const played = g.play(uci);
			expect(played?.label).toBeTruthy();
			expect(played?.label).not.toMatch(/^[a-i]\d/);
		}
		expect(g.status().over).toBe(true);
	});
});
