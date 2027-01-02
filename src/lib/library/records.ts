// What a player did with library games: views, favorites, ratings and tags.
import { db } from '#lib/db.js';
import type { GameType } from '#lib/types.js';
import type { GameInfo } from './model.js';
import { fold } from './view.js';

export const MAX_TAG_LENGTH = 20;

export type Rating = 0 | 1 | 2 | 3 | 4 | 5;

export interface GameRef {
	bookId: string;
	gameIndex: number;
	game: GameType;
	/** Copy of the game's list entry, so favorites show without downloading the book. */
	info: Omit<GameInfo, 'index'>;
}

export interface GameRecord extends GameRef {
	profileId: string;
	viewCount: number;
	lastViewedAt: number | null;
	favorite: boolean;
	/** 0 = not rated. */
	rating: Rating;
	tagIds: string[];
	updatedAt: number;
}

export interface Tag {
	id: string;
	profileId: string;
	name: string;
	updatedAt: number;
}

export interface BookMark {
	profileId: string;
	bookId: string;
	favorite: boolean;
	updatedAt: number;
}

export const recordKey = (bookId: string, gameIndex: number) => bookId + ':' + gameIndex;

export async function loadRecords(profileId: string) {
	const [records, tags, books] = await Promise.all([
		db.gameRecords.where('profileId').equals(profileId).toArray(),
		db.tags.where('profileId').equals(profileId).toArray(),
		db.bookMarks.where('profileId').equals(profileId).toArray()
	]);
	return { records, tags, books };
}

async function change(
	profileId: string,
	ref: GameRef,
	patch: (r: GameRecord) => Partial<GameRecord>
): Promise<GameRecord> {
	return db.transaction('rw', db.gameRecords, async () => {
		const old = (await db.gameRecords.get([profileId, ref.bookId, ref.gameIndex])) ?? {
			...ref,
			profileId,
			viewCount: 0,
			lastViewedAt: null,
			favorite: false,
			rating: 0 as Rating,
			tagIds: [],
			updatedAt: 0
		};
		const next = { ...old, ...patch(old), info: ref.info, updatedAt: Date.now() };
		await db.gameRecords.put(next);
		return next;
	});
}

export const addView = (profileId: string, ref: GameRef, at = Date.now()) =>
	change(profileId, ref, (r) => ({ viewCount: r.viewCount + 1, lastViewedAt: at }));

export const toggleFavorite = (profileId: string, ref: GameRef) =>
	change(profileId, ref, (r) => ({ favorite: !r.favorite }));

/** Choosing the current rating again clears it. */
export const rate = (profileId: string, ref: GameRef, stars: Rating) =>
	change(profileId, ref, (r) => ({ rating: r.rating === stars ? 0 : stars }));

/** Adding a tag also makes the game a favorite, where tags are filtered. */
export const toggleTag = (profileId: string, ref: GameRef, tagId: string) =>
	change(profileId, ref, (r) =>
		r.tagIds.includes(tagId)
			? { tagIds: r.tagIds.filter((t) => t !== tagId) }
			: { tagIds: [...r.tagIds, tagId], favorite: true }
	);

const cleanName = (name: string) => name.trim().slice(0, MAX_TAG_LENGTH).trim();

async function findTag(profileId: string, name: string) {
	const all = await db.tags.where('profileId').equals(profileId).toArray();
	// Accents matter in Vietnamese tag names; only letter case is ignored.
	return all.find((t) => t.name.toLowerCase() === name.toLowerCase());
}

/** Returns the existing tag when the name is taken, null when the name is empty. */
export async function createTag(profileId: string, name: string): Promise<Tag | null> {
	const clean = cleanName(name);
	if (!clean) return null;
	return db.transaction('rw', db.tags, async () => {
		const existing = await findTag(profileId, clean);
		if (existing) return existing;
		const tag = { id: crypto.randomUUID(), profileId, name: clean, updatedAt: Date.now() };
		await db.tags.add(tag);
		return tag;
	});
}

/** False when the name is empty or another tag has it. */
export async function renameTag(profileId: string, tagId: string, name: string): Promise<boolean> {
	const clean = cleanName(name);
	if (!clean) return false;
	return db.transaction('rw', db.tags, async () => {
		const other = await findTag(profileId, clean);
		if (other && other.id !== tagId) return false;
		await db.tags.update(tagId, { name: clean, updatedAt: Date.now() });
		return true;
	});
}

/** Deleting a tag keeps the games. */
export async function deleteTag(profileId: string, tagId: string) {
	await db.transaction('rw', db.tags, db.gameRecords, async () => {
		await db.tags.delete(tagId);
		await db.gameRecords
			.where('profileId')
			.equals(profileId)
			.modify((r) => {
				r.tagIds = r.tagIds.filter((t) => t !== tagId);
			});
	});
}

export async function toggleBookFavorite(profileId: string, bookId: string): Promise<BookMark> {
	return db.transaction('rw', db.bookMarks, async () => {
		const old = await db.bookMarks.get([profileId, bookId]);
		const next = { profileId, bookId, favorite: !old?.favorite, updatedAt: Date.now() };
		await db.bookMarks.put(next);
		return next;
	});
}

/** Tags sorted by name, ignoring accents and case. */
export const sortTags = (tags: Tag[]) =>
	[...tags].sort((a, b) => fold(a.name).localeCompare(fold(b.name)));
