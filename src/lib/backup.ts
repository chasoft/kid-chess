import { db, type DrillProgress, type OngoingGame } from '#lib/db.js';
import { MOVE_QUALITIES } from '#lib/analytics/analytics.js';
import { isPieceStyleId } from '#lib/board/pieces.js';
import { isXiangqiBoardStyleId, isXiangqiPieceStyleId } from '#lib/board/xiangqi-styles.js';
import { isColorMode } from '#lib/color-mode.js';
import { isJieqiSetup } from '#lib/game/jieqi-adapter.js';
import { isLocale } from '#lib/i18n/types.js';
import type { BookMark, GameRecord, Tag } from '#lib/library/records.js';
import { isGameType, isThemeId, type Game, type Profile } from '#lib/types.js';

export const BACKUP_FORMAT = 'kidchess';
export const BACKUP_VERSION = 1;

export interface Backup {
	format: typeof BACKUP_FORMAT;
	version: typeof BACKUP_VERSION;
	exportedAt: string;
	profiles: Profile[];
	games: Game[];
	/** Games still being played. Optional so older backups still import. */
	ongoing?: OngoingGame[];
	/** Library views, favorites, ratings and tags. Optional like `ongoing`. */
	gameRecords?: GameRecord[];
	tags?: Tag[];
	bookMarks?: BookMark[];
	/** Spaced-repetition mistake drill progress. Optional so older backups still import. */
	drillProgress?: DrillProgress[];
}

export interface MergeSummary {
	profilesAdded: number;
	profilesUpdated: number;
	profilesKept: number;
	gamesAdded: number;
	gamesUpdated: number;
	gamesKept: number;
	skipped: number;
}

export type BackupErrorCode = 'invalidJson' | 'notBackup' | 'version' | 'missing' | 'empty';

export class BackupError extends Error {
	constructor(
		message: string,
		readonly code: BackupErrorCode,
		readonly version?: unknown
	) {
		super(message);
	}
}

export async function exportBackup(): Promise<Backup> {
	const [profiles, games, ongoing, gameRecords, tags, bookMarks, drillProgress] = await Promise.all(
		[
			db.profiles.toArray(),
			db.games.toArray(),
			db.ongoing.toArray(),
			db.gameRecords.toArray(),
			db.tags.toArray(),
			db.bookMarks.toArray(),
			db.drillProgress.toArray()
		]
	);
	return {
		format: BACKUP_FORMAT,
		version: BACKUP_VERSION,
		exportedAt: new Date().toISOString(),
		profiles,
		games,
		ongoing,
		gameRecords,
		tags,
		bookMarks,
		drillProgress
	};
}

export function backupFileName(date = new Date()): string {
	return `kid-chess-${date.toISOString().slice(0, 10)}.kidchess.json`;
}

const isString = (v: unknown): v is string => typeof v === 'string';
const isDate = (v: unknown): v is string => isString(v) && !Number.isNaN(Date.parse(v));

function isProfile(v: unknown): v is Profile {
	if (typeof v !== 'object' || v === null) return false;
	const p = v as Record<string, unknown>;
	const pinOk =
		(p.pinHash === undefined && p.pinSalt === undefined) ||
		(isString(p.pinHash) && isString(p.pinSalt));
	return (
		isString(p.id) &&
		p.id.length > 0 &&
		isString(p.name) &&
		isString(p.avatar) &&
		isThemeId(p.theme) &&
		(p.pieceStyle === undefined || isPieceStyleId(p.pieceStyle)) &&
		(p.xiangqiPieceStyle === undefined || isXiangqiPieceStyleId(p.xiangqiPieceStyle)) &&
		(p.xiangqiBoardStyle === undefined || isXiangqiBoardStyleId(p.xiangqiBoardStyle)) &&
		(p.locale === undefined || isLocale(p.locale)) &&
		(p.colorMode === undefined || isColorMode(p.colorMode)) &&
		isGameType(p.preferredGame) &&
		typeof p.soundEnabled === 'boolean' &&
		pinOk &&
		isDate(p.createdAt) &&
		isDate(p.updatedAt)
	);
}

function isEvalPoint(v: unknown): boolean {
	if (typeof v !== 'object' || v === null) return false;
	const e = v as Record<string, unknown>;
	return (
		typeof e.ply === 'number' &&
		typeof e.cp === 'number' &&
		(e.mate === undefined || typeof e.mate === 'number') &&
		(e.accuracy === undefined || typeof e.accuracy === 'number') &&
		(e.bestMove === undefined || isString(e.bestMove)) &&
		(e.quality === undefined || (MOVE_QUALITIES as unknown[]).includes(e.quality))
	);
}

function isMoveCounts(v: unknown): boolean {
	if (typeof v !== 'object' || v === null) return false;
	const c = v as Record<string, unknown>;
	return MOVE_QUALITIES.every((q) => typeof c[q] === 'number');
}

function isGame(v: unknown): v is Game {
	if (typeof v !== 'object' || v === null) return false;
	const g = v as Record<string, unknown>;
	return (
		isString(g.id) &&
		g.id.length > 0 &&
		isString(g.profileId) &&
		isGameType(g.gameType) &&
		isString(g.result) &&
		isString(g.moves) &&
		(g.accuracy === null || typeof g.accuracy === 'number') &&
		(g.mode === 'bot' || g.mode === 'local') &&
		(g.botLevel === null ||
			(typeof g.botLevel === 'number' && g.botLevel >= 1 && g.botLevel <= 6)) &&
		(g.playerSide === 'w' || g.playerSide === 'b') &&
		Array.isArray(g.evals) &&
		g.evals.every(isEvalPoint) &&
		isMoveCounts(g.moveCounts) &&
		isDate(g.createdAt) &&
		isDate(g.updatedAt) &&
		// Cờ Úp replays need the hidden shuffle.
		(g.gameType !== 'jieqi' || isJieqiSetup(g.setup))
	);
}

/** Parse and validate a backup file. Throws BackupError with a kid-readable message. */
export function parseBackup(text: string): { backup: Backup; skipped: number } {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		throw new BackupError('This file is not an aChess backup (invalid JSON).', 'invalidJson');
	}
	if (typeof data !== 'object' || data === null) {
		throw new BackupError('This file is not an aChess backup.', 'notBackup');
	}
	const d = data as Record<string, unknown>;
	if (d.format !== BACKUP_FORMAT) {
		throw new BackupError('This file is not an aChess backup.', 'notBackup');
	}
	if (d.version !== BACKUP_VERSION) {
		throw new BackupError(
			`Unsupported backup version: ${String(d.version)}.`,
			'version',
			d.version
		);
	}
	if (!Array.isArray(d.profiles) || !Array.isArray(d.games)) {
		throw new BackupError('This backup is missing profiles or games.', 'missing');
	}
	const profiles = d.profiles.filter(isProfile);
	const games = d.games.filter(isGame);
	const rawOngoing = Array.isArray(d.ongoing) ? d.ongoing : [];
	const ongoing = rawOngoing.filter(isOngoing);
	const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
	const gameRecords = list(d.gameRecords).filter(isGameRecord);
	const tags = list(d.tags).filter(isTag);
	const bookMarks = list(d.bookMarks).filter(isBookMark);
	const drillProgress = list(d.drillProgress).filter(isDrillProgress);
	const skipped =
		list(d.gameRecords).length -
		gameRecords.length +
		(list(d.tags).length - tags.length) +
		(list(d.bookMarks).length - bookMarks.length) +
		(list(d.drillProgress).length - drillProgress.length) +
		d.profiles.length -
		profiles.length +
		(d.games.length - games.length) +
		rawOngoing.length -
		ongoing.length;
	if (skipped > 0 && profiles.length === 0 && games.length === 0) {
		throw new BackupError('This backup has no valid profiles or games.', 'empty');
	}
	return {
		backup: {
			format: BACKUP_FORMAT,
			version: BACKUP_VERSION,
			exportedAt: isString(d.exportedAt) ? d.exportedAt : '',
			profiles,
			games,
			ongoing,
			gameRecords,
			tags,
			bookMarks,
			drillProgress
		},
		skipped
	};
}

function isOngoing(v: unknown): v is OngoingGame {
	if (typeof v !== 'object' || v === null) return false;
	const o = v as Record<string, unknown>;
	return (
		isString(o.id) &&
		o.id === `${String(o.profileId)}:${String(o.gameType)}` &&
		isString(o.profileId) &&
		isGameType(o.gameType) &&
		isString(o.startFen) &&
		Array.isArray(o.moves) &&
		o.moves.every(isString) &&
		Array.isArray(o.evals) &&
		o.evals.every((e) => e === undefined || e === null || isEvalPoint(e)) &&
		Array.isArray(o.judgements) &&
		(o.mode === 'bot' || o.mode === 'local') &&
		typeof o.level === 'number' &&
		o.level >= 1 &&
		o.level <= 6 &&
		(o.side === 'w' || o.side === 'b') &&
		isDate(o.updatedAt)
	);
}

function isOwned(v: unknown): v is Record<string, unknown> {
	if (typeof v !== 'object' || v === null) return false;
	const o = v as Record<string, unknown>;
	return isString(o.profileId) && typeof o.updatedAt === 'number';
}

function isGameRecord(v: unknown): v is GameRecord {
	if (!isOwned(v)) return false;
	const info = v.info as Record<string, unknown> | null | undefined;
	return (
		isString(v.bookId) &&
		Number.isInteger(v.gameIndex) &&
		isGameType(v.game) &&
		typeof info === 'object' &&
		info !== null &&
		['title', 'red', 'black', 'result', 'event'].every((k) => isString(info[k])) &&
		typeof v.viewCount === 'number' &&
		(v.lastViewedAt === null || typeof v.lastViewedAt === 'number') &&
		typeof v.favorite === 'boolean' &&
		[0, 1, 2, 3, 4, 5].includes(v.rating as number) &&
		Array.isArray(v.tagIds) &&
		v.tagIds.every(isString)
	);
}

const isTag = (v: unknown): v is Tag => isOwned(v) && isString(v.id) && isString(v.name);
const isBookMark = (v: unknown): v is BookMark =>
	isOwned(v) && isString(v.bookId) && typeof v.favorite === 'boolean';
const isDrillProgress = (v: unknown): v is DrillProgress =>
	isOwned(v) &&
	isString(v.id) &&
	isString(v.gameId) &&
	isGameType(v.gameType) &&
	Number.isInteger(v.ply) &&
	typeof v.box === 'number' &&
	typeof v.attempts === 'number' &&
	typeof v.streak === 'number' &&
	typeof v.nextDueAt === 'number';

function newer(a: string, b: string): boolean {
	return Date.parse(a) > Date.parse(b);
}

/**
 * Smart merge: records are matched by id; the copy with the newer updatedAt wins.
 * Local records missing from the file are never deleted.
 */
export async function importBackup(text: string): Promise<MergeSummary> {
	const { backup, skipped } = parseBackup(text);
	const summary: MergeSummary = {
		profilesAdded: 0,
		profilesUpdated: 0,
		profilesKept: 0,
		gamesAdded: 0,
		gamesUpdated: 0,
		gamesKept: 0,
		skipped
	};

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
		for (const r of backup.gameRecords ?? []) {
			const local = await db.gameRecords.get([r.profileId, r.bookId, r.gameIndex]);
			if (!local || r.updatedAt > local.updatedAt) await db.gameRecords.put(r);
		}
		for (const tag of backup.tags ?? []) {
			const local = await db.tags.get(tag.id);
			if (!local || tag.updatedAt > local.updatedAt) await db.tags.put(tag);
		}
		for (const mark of backup.bookMarks ?? []) {
			const local = await db.bookMarks.get([mark.profileId, mark.bookId]);
			if (!local || mark.updatedAt > local.updatedAt) await db.bookMarks.put(mark);
		}
		for (const drill of backup.drillProgress ?? []) {
			const local = await db.drillProgress.get(drill.id);
			if (!local || drill.updatedAt > local.updatedAt) await db.drillProgress.put(drill);
		}
		for (const incoming of backup.profiles) {
			const local = await db.profiles.get(incoming.id);
			if (!local) {
				await db.profiles.add(incoming);
				summary.profilesAdded++;
			} else if (newer(incoming.updatedAt, local.updatedAt)) {
				await db.profiles.put(incoming);
				summary.profilesUpdated++;
			} else {
				summary.profilesKept++;
			}
		}
		for (const incoming of backup.games) {
			const local = await db.games.get(incoming.id);
			if (!local) {
				await db.games.add(incoming);
				summary.gamesAdded++;
			} else if (newer(incoming.updatedAt, local.updatedAt)) {
				await db.games.put(incoming);
				summary.gamesUpdated++;
			} else {
				summary.gamesKept++;
			}
		}
		for (const incoming of backup.ongoing ?? []) {
			const local = await db.ongoing.get(incoming.id);
			if (!local || newer(incoming.updatedAt, local.updatedAt)) await db.ongoing.put(incoming);
		}
	});
	return summary;
}

export function describeSummary(s: MergeSummary): string {
	const parts = [
		`Profiles: ${s.profilesAdded} added, ${s.profilesUpdated} updated, ${s.profilesKept} kept`,
		`Games: ${s.gamesAdded} added, ${s.gamesUpdated} updated, ${s.gamesKept} kept`
	];
	if (s.skipped) parts.push(`${s.skipped} invalid item${s.skipped === 1 ? '' : 's'} skipped`);
	return parts.join(' · ');
}
