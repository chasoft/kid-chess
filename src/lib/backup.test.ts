import { beforeEach, describe, expect, it } from 'vitest';
import { BackupError, exportBackup, importBackup, parseBackup } from '#lib/backup.js';
import { createProfile, db } from '#lib/db.js';
import type { Game, Profile } from '#lib/types.js';

beforeEach(async () => {
	await db.profiles.clear();
	await db.games.clear();
});

const profile = (over: Partial<Profile> = {}): Profile => ({
	id: 'p-alex',
	name: 'Alex',
	avatar: '🦊',
	theme: 'ocean-splash',
	preferredGame: 'chess',
	soundEnabled: true,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-02T00:00:00.000Z',
	...over
});

const game = (over: Partial<Game> = {}): Game => ({
	id: 'g-1',
	profileId: 'p-alex',
	gameType: 'xiangqi',
	result: 'win',
	moves: '',
	accuracy: null,
	mode: 'local',
	botLevel: null,
	playerSide: 'w',
	evals: [],
	moveCounts: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
	...over
});

const file = (profiles: unknown[], games: unknown[] = []) =>
	JSON.stringify({ format: 'kidchess', version: 1, exportedAt: '', profiles, games });

describe('backup export', () => {
	it('exports a versioned file with profiles and games', async () => {
		await createProfile({ name: 'Sam', avatar: '🐼' });
		const backup = await exportBackup();
		expect(backup.format).toBe('kidchess');
		expect(backup.version).toBe(1);
		expect(backup.profiles).toHaveLength(1);
		expect(backup.games).toEqual([]);
	});
});

describe('backup import', () => {
	it('adds records that do not exist locally', async () => {
		const s = await importBackup(file([profile()], [game()]));
		expect(s.profilesAdded).toBe(1);
		expect(s.gamesAdded).toBe(1);
		expect(await db.profiles.count()).toBe(1);
	});

	it('keeps the newer copy by updatedAt', async () => {
		await db.profiles.put(profile({ name: 'Local newer', updatedAt: '2026-03-01T00:00:00.000Z' }));
		let s = await importBackup(file([profile({ name: 'Older import' })]));
		expect(s.profilesKept).toBe(1);
		expect((await db.profiles.get('p-alex'))?.name).toBe('Local newer');

		s = await importBackup(
			file([profile({ name: 'Newer import', updatedAt: '2026-04-01T00:00:00.000Z' })])
		);
		expect(s.profilesUpdated).toBe(1);
		expect((await db.profiles.get('p-alex'))?.name).toBe('Newer import');
	});

	it('never deletes local records missing from the file', async () => {
		const local = await createProfile({ name: 'Sam', avatar: '🐼' });
		await importBackup(file([profile()]));
		expect(await db.profiles.get(local.id)).toBeDefined();
		expect(await db.profiles.count()).toBe(2);
	});

	it('round-trips an export', async () => {
		await createProfile({ name: 'Alex', avatar: '🦊' });
		const text = JSON.stringify(await exportBackup());
		await db.profiles.clear();
		const s = await importBackup(text);
		expect(s.profilesAdded).toBe(1);
	});

	it('skips invalid items but imports valid ones', async () => {
		const s = await importBackup(
			file([profile(), { id: 'bad' }, profile({ id: 'x', theme: 'nope' as never })])
		);
		expect(s.profilesAdded).toBe(1);
		expect(s.skipped).toBe(2);
	});

	it('rejects files that are not Kid Chess backups', async () => {
		await expect(importBackup('not json')).rejects.toBeInstanceOf(BackupError);
		await expect(importBackup('{"hello":"world"}')).rejects.toBeInstanceOf(BackupError);
		await expect(
			importBackup(JSON.stringify({ format: 'kidchess', version: 99, profiles: [], games: [] }))
		).rejects.toThrow(/version/);
		expect(() => parseBackup(file([{ id: 'bad' }]))).toThrow(/no valid/);
		expect(await db.profiles.count()).toBe(0);
	});
});

describe('locale and color mode in backups', () => {
	it('round-trips profile locale and colorMode through export and import', async () => {
		await db.profiles.put(profile({ locale: 'en', colorMode: 'dark' }));
		const backup = await exportBackup();
		await db.profiles.clear();
		await importBackup(JSON.stringify(backup));
		const restored = await db.profiles.get('p-alex');
		expect(restored?.locale).toBe('en');
		expect(restored?.colorMode).toBe('dark');
	});

	it('skips profiles with an unknown locale or color mode', () => {
		const { backup, skipped } = parseBackup(
			file([
				profile({ id: 'ok', locale: 'vi', colorMode: 'system' }),
				{ ...profile({ id: 'bad-locale' }), locale: 'fr' },
				{ ...profile({ id: 'bad-mode' }), colorMode: 'sepia' }
			])
		);
		expect(backup.profiles.map((p) => p.id)).toEqual(['ok']);
		expect(skipped).toBe(2);
	});
});
