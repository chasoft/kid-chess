import Dexie, { type EntityTable, type Table } from 'dexie';
import type { PieceStyleId } from '#lib/board/pieces.js';
import type { XiangqiBoardStyleId, XiangqiPieceStyleId } from '#lib/board/xiangqi-styles.js';
import type { ColorMode } from '#lib/color-mode.js';
import type { Locale } from '#lib/i18n/types.js';
import type { Game, GameMode, GameType, Profile, ThemeId } from '#lib/types.js';
import type { EvalPoint } from '#lib/analytics/analytics.js';
import type { NoteBook } from '#lib/annotate/model.js';
import type { Judgement } from '#lib/engine/coach.js';
import type { BookMark, GameRecord, Tag } from '#lib/library/records.js';

/** Spaced-repetition progress for one mistake drill (one blunder/mistake ply of a saved game). */
export interface DrillProgress {
	/** Composite key: `${profileId}:${gameId}:${ply}` */
	id: string;
	profileId: string;
	gameId: string;
	gameType: GameType;
	ply: number;
	/** Leitner box 0..2 (2 = mastered). */
	box: number;
	attempts: number;
	streak: number;
	/** Epoch ms when this drill is next due for review. */
	nextDueAt: number;
	updatedAt: number;
}

/** Owner of library records made before any player profile exists. */
export const GUEST_PROFILE = 'guest';

export class KidChessDB extends Dexie {
	profiles!: EntityTable<Profile, 'id'>;
	games!: EntityTable<Game, 'id'>;
	ongoing!: EntityTable<OngoingGame, 'id'>;
	gameRecords!: Table<GameRecord, [string, string, number]>;
	tags!: EntityTable<Tag, 'id'>;
	bookMarks!: Table<BookMark, [string, string]>;
	drillProgress!: EntityTable<DrillProgress, 'id'>;

	constructor(name = 'kid-chess') {
		super(name);
		this.version(1).stores({
			profiles: 'id, name, updatedAt',
			games: 'id, profileId, gameType, updatedAt'
		});
		this.version(2).stores({
			ongoing: 'id, profileId'
		});
		this.version(3).stores({
			gameRecords: '[profileId+bookId+gameIndex], profileId',
			tags: 'id, profileId',
			bookMarks: '[profileId+bookId], profileId'
		});
		this.version(4).stores({
			drillProgress: 'id, profileId, [profileId+gameType], nextDueAt'
		});
	}
}

/** A game still being played: one per profile and game type, id = profileId:gameType. */
export interface OngoingGame {
	id: string;
	profileId: string;
	gameType: GameType;
	startFen: string;
	moves: string[];
	evals: (EvalPoint | undefined)[];
	judgements: (Judgement | null)[];
	mode: GameMode;
	level: number;
	side: 'w' | 'b';
	updatedAt: string;
	/** Board annotations per position. */
	notes?: NoteBook;
	/** Cờ Úp: the hidden starting shuffle, so a reload keeps the same pieces. */
	setup?: unknown;
}

export const db = new KidChessDB();

const now = () => new Date().toISOString();

export interface ProfileInput {
	name: string;
	avatar: string;
	theme?: ThemeId;
	pieceStyle?: PieceStyleId;
	xiangqiPieceStyle?: XiangqiPieceStyleId;
	xiangqiBoardStyle?: XiangqiBoardStyleId;
	locale?: Locale;
	colorMode?: ColorMode;
	preferredGame?: GameType;
	soundEnabled?: boolean;
}

export async function listProfiles(): Promise<Profile[]> {
	return db.profiles.orderBy('name').toArray();
}

export async function createProfile(input: ProfileInput): Promise<Profile> {
	const name = input.name.trim();
	if (!name) throw new Error('Name is required');
	const stamp = now();
	const profile: Profile = {
		id: crypto.randomUUID(),
		name,
		avatar: input.avatar,
		theme: input.theme ?? 'sunny-meadow',
		pieceStyle: input.pieceStyle ?? 'cburnett',
		xiangqiPieceStyle: input.xiangqiPieceStyle ?? 'classic-wood',
		xiangqiBoardStyle: input.xiangqiBoardStyle ?? 'double-frame',
		locale: input.locale,
		colorMode: input.colorMode,
		preferredGame: input.preferredGame ?? 'chess',
		soundEnabled: input.soundEnabled ?? true,
		createdAt: stamp,
		updatedAt: stamp
	};
	await db.transaction('rw', [db.profiles, db.gameRecords, db.tags, db.bookMarks], async () => {
		await db.profiles.add(profile);
		// The first player takes over what was done in the library before.
		if ((await db.profiles.count()) === 1) {
			for (const table of [db.gameRecords, db.tags, db.bookMarks] as Table<{
				profileId: string;
			}>[]) {
				const rows = await table.where('profileId').equals(GUEST_PROFILE).toArray();
				await table.where('profileId').equals(GUEST_PROFILE).delete();
				await table.bulkPut(rows.map((r) => ({ ...r, profileId: profile.id })));
			}
		}
	});
	return profile;
}

export async function updateProfile(
	id: string,
	changes: Partial<Omit<Profile, 'id' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
	if (changes.name !== undefined) {
		changes = { ...changes, name: changes.name.trim() };
		if (!changes.name) throw new Error('Name is required');
	}
	await db.profiles.update(id, { ...changes, updatedAt: now() });
}

export async function deleteProfile(id: string): Promise<void> {
	const tables = [
		db.profiles,
		db.games,
		db.ongoing,
		db.gameRecords,
		db.tags,
		db.bookMarks,
		db.drillProgress
	];
	await db.transaction('rw', tables, async () => {
		await db.gameRecords.where('profileId').equals(id).delete();
		await db.tags.where('profileId').equals(id).delete();
		await db.bookMarks.where('profileId').equals(id).delete();
		await db.drillProgress.where('profileId').equals(id).delete();
		await db.games.where('profileId').equals(id).delete();
		await db.ongoing.where('profileId').equals(id).delete();
		await db.profiles.delete(id);
	});
}

export async function setProfilePin(id: string, pin: { pinHash: string; pinSalt: string }) {
	await db.profiles.update(id, { ...pin, updatedAt: now() });
}

export async function clearProfilePin(id: string): Promise<void> {
	const profile = await db.profiles.get(id);
	if (!profile) return;
	delete profile.pinHash;
	delete profile.pinSalt;
	profile.updatedAt = now();
	await db.profiles.put(profile);
}

export async function gamesForProfile(profileId: string): Promise<Game[]> {
	return db.games.where('profileId').equals(profileId).toArray();
}
