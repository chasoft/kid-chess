import type { WeaknessKey } from '#lib/analytics/profile.js';
import { isGameType } from '#lib/types.js';
import {
	BOOK_KINDS,
	LEVELS,
	SHELVES,
	type BookEntry,
	type BookKind,
	type BookLevel,
	type ShelfId
} from './model.js';

export const CATALOG_URL = '/books/catalog.json';

const isShelf = (v: unknown): v is ShelfId => SHELVES.includes(v as ShelfId);
const VALID_TOPICS = new Set<WeaknessKey>([
	'missedMate',
	'hangingPiece',
	'backRank',
	'rookEndgame',
	'pawnEndgame',
	'endgameSlip',
	'missedTactic',
	'kingSafety',
	'openingSlip',
	'conversionSlip'
]);

/** Keep only well-formed entries whose file matches the game (.pgn for chess, .cbl for xiangqi). */
export function parseCatalog(data: unknown): BookEntry[] {
	const books = (data as { books?: unknown })?.books;
	if (!Array.isArray(books)) return [];
	const out: BookEntry[] = [];
	const ids = new Set<string>();
	for (const b of books as Record<string, unknown>[]) {
		if (!b || typeof b !== 'object') continue;
		const { id, game, shelf, title, file, author, level, kind, topics } = b;
		if (typeof id !== 'string' || !/^[\w-]+$/.test(id) || ids.has(id)) continue;
		if (!isGameType(game) || !isShelf(shelf) || typeof title !== 'string') continue;
		if (typeof file !== 'string' || !/^[\w.-]+$/.test(file)) continue;
		if (!file.toLowerCase().endsWith(game === 'chess' ? '.pgn' : '.cbl')) continue;
		const validTopics = Array.isArray(topics)
			? topics.filter(
					(x): x is WeaknessKey => typeof x === 'string' && VALID_TOPICS.has(x as WeaknessKey)
				)
			: [];
		ids.add(id);
		out.push({
			id,
			game,
			shelf,
			title,
			file,
			...(typeof author === 'string' && author ? { author } : {}),
			...(LEVELS.includes(level as BookLevel) ? { level: level as BookLevel } : {}),
			...(BOOK_KINDS.includes(kind as BookKind) ? { kind: kind as BookKind } : {}),
			...(validTopics.length ? { topics: validTopics } : {})
		});
	}
	return out;
}
