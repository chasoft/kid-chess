import { beforeEach, describe, expect, it } from 'vitest';
import {
	clearProfilePin,
	createProfile,
	db,
	deleteProfile,
	gamesForProfile,
	listProfiles,
	setProfilePin,
	updateProfile
} from '#lib/db.js';
import { createPin } from '#lib/pin.js';

beforeEach(async () => {
	await db.profiles.clear();
	await db.games.clear();
});

describe('profiles', () => {
	it('creates a profile with defaults', async () => {
		const p = await createProfile({ name: '  Alex ', avatar: '🦊' });
		expect(p.name).toBe('Alex');
		expect(p.theme).toBe('sunny-meadow');
		expect(p.preferredGame).toBe('chess');
		expect(p.soundEnabled).toBe(true);
		expect(p.id).toMatch(/^[0-9a-f-]{36}$/);
		expect(await listProfiles()).toHaveLength(1);
	});

	it('rejects an empty name', async () => {
		await expect(createProfile({ name: '   ', avatar: '🐼' })).rejects.toThrow();
	});

	it('updates and bumps updatedAt', async () => {
		const p = await createProfile({ name: 'Sam', avatar: '🐼' });
		await new Promise((r) => setTimeout(r, 5));
		await updateProfile(p.id, { theme: 'dark-neon', preferredGame: 'xiangqi' });
		const updated = await db.profiles.get(p.id);
		expect(updated?.theme).toBe('dark-neon');
		expect(updated?.preferredGame).toBe('xiangqi');
		expect(Date.parse(updated!.updatedAt)).toBeGreaterThan(Date.parse(p.updatedAt));
	});

	it('stores only a hashed PIN and can clear it', async () => {
		const p = await createProfile({ name: 'Alex', avatar: '🦊' });
		await setProfilePin(p.id, await createPin('1234'));
		let stored = await db.profiles.get(p.id);
		expect(stored?.pinHash).toMatch(/^[0-9a-f]{64}$/);
		expect(JSON.stringify(stored)).not.toContain('"1234"');
		await clearProfilePin(p.id);
		stored = await db.profiles.get(p.id);
		expect(stored?.pinHash).toBeUndefined();
		expect(stored?.pinSalt).toBeUndefined();
	});

	it('deletes a profile together with its games', async () => {
		const p = await createProfile({ name: 'Alex', avatar: '🦊' });
		const stamp = new Date().toISOString();
		await db.games.add({
			id: crypto.randomUUID(),
			profileId: p.id,
			gameType: 'chess',
			result: 'win',
			moves: '1. e4 e5',
			accuracy: 80,
			mode: 'bot',
			botLevel: 2,
			playerSide: 'w',
			evals: [],
			moveCounts: { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 },
			createdAt: stamp,
			updatedAt: stamp
		});
		await deleteProfile(p.id);
		expect(await db.profiles.count()).toBe(0);
		expect(await gamesForProfile(p.id)).toHaveLength(0);
	});
});
