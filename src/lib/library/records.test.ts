import { beforeEach, describe, expect, it } from 'vitest';
import { exportBackup, importBackup } from '#lib/backup.js';
import { createProfile, db, deleteProfile, GUEST_PROFILE } from '#lib/db.js';
import * as store from './records.js';
import { fold, matcher, pagerSlots } from './view.js';

const ref: store.GameRef = {
	bookId: 'b1',
	gameIndex: 4,
	game: 'xiangqi',
	info: { title: '', red: 'Lại Lý Huynh', black: 'Lü Qin', result: '1-0', event: '' }
};
const load = async (profileId = 'p1') => (await store.loadRecords(profileId)).records[0];

beforeEach(async () => {
	await Promise.all(db.tables.map((t) => t.clear()));
});

describe('library view helpers', () => {
	it('keeps the pager on one row of at most 7 slots', () => {
		expect(pagerSlots(0, 3)).toEqual([0, 1, 2]);
		expect(pagerSlots(0, 10)).toEqual([0, 1, 2, 3, 4, null, 9]);
		expect(pagerSlots(5, 10)).toEqual([0, null, 4, 5, 6, null, 9]);
		expect(pagerSlots(9, 10)).toEqual([0, null, 5, 6, 7, 8, 9]);
		for (let page = 0; page < 300; page++) expect(pagerSlots(page, 300)).toHaveLength(7);
	});

	it('searches without accents, in any word order', () => {
		expect(fold('Đỗ Lại')).toBe('do lai');
		expect(matcher('huynh lai')('Lại Lý Huynh')).toBe(true);
		expect(matcher('huynh qin')('Lại Lý Huynh')).toBe(false);
	});
});

describe('library records', () => {
	it('counts views and remembers the last one', async () => {
		await store.addView('p1', ref, 1000);
		await store.addView('p1', ref, 2000);
		expect(await load()).toMatchObject({ viewCount: 2, lastViewedAt: 2000, favorite: false });
	});

	it('rates without favoriting and clears on the same star', async () => {
		await store.rate('p1', ref, 4);
		expect(await load()).toMatchObject({ rating: 4, favorite: false });
		await store.rate('p1', ref, 4);
		expect((await load()).rating).toBe(0);
	});

	it('favorites a tagged game and keeps tags after unfavoriting', async () => {
		const tag = (await store.createTag('p1', '  Traps '))!;
		expect((await store.createTag('p1', 'traps'))!.id).toBe(tag.id);
		await store.toggleTag('p1', ref, tag.id);
		expect(await load()).toMatchObject({ favorite: true, tagIds: [tag.id] });
		await store.toggleFavorite('p1', ref);
		expect(await load()).toMatchObject({ favorite: false, tagIds: [tag.id] });
	});

	it('renames and deletes tags without losing games', async () => {
		const a = (await store.createTag('p1', 'A'))!;
		await store.createTag('p1', 'B');
		await store.toggleTag('p1', ref, a.id);
		expect(await store.renameTag('p1', a.id, 'b')).toBe(false);
		expect(await store.renameTag('p1', a.id, 'C')).toBe(true);
		await store.deleteTag('p1', a.id);
		expect(await load()).toMatchObject({ favorite: true, tagIds: [] });
	});

	it('gives guest records to the first player and removes them with the player', async () => {
		await store.addView(GUEST_PROFILE, ref);
		const first = await createProfile({ name: 'An', avatar: '🦊' });
		expect(await load(first.id)).toMatchObject({ viewCount: 1 });
		expect(await load(GUEST_PROFILE)).toBeUndefined();
		await deleteProfile(first.id);
		expect(await db.gameRecords.count()).toBe(0);
	});

	it('travels in the backup file', async () => {
		const p = await createProfile({ name: 'An', avatar: '🦊' });
		await store.addView(p.id, ref);
		await store.createTag(p.id, 'Traps');
		await store.toggleBookFavorite(p.id, 'b1');
		const text = JSON.stringify(await exportBackup());
		await Promise.all(db.tables.map((t) => t.clear()));
		expect((await importBackup(text)).skipped).toBe(0);
		expect(await db.gameRecords.count()).toBe(1);
		expect(await db.tags.count()).toBe(1);
		expect(await db.bookMarks.count()).toBe(1);
	});
});
