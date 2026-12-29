import { isGameType } from '#lib/types.js';
import { SHELVES, type BookEntry, type ShelfId } from './model.js';

export const CATALOG_URL = '/books/catalog.json';

const isShelf = (v: unknown): v is ShelfId => SHELVES.includes(v as ShelfId);

/** Keep only well-formed entries whose file matches the game (.pgn for chess, .cbl for xiangqi). */
export function parseCatalog(data: unknown): BookEntry[] {
	const books = (data as { books?: unknown })?.books;
	if (!Array.isArray(books)) return [];
	const out: BookEntry[] = [];
	const ids = new Set<string>();
	for (const b of books as Record<string, unknown>[]) {
		if (!b || typeof b !== 'object') continue;
		const { id, game, shelf, title, file } = b;
		if (typeof id !== 'string' || !/^[\w-]+$/.test(id) || ids.has(id)) continue;
		if (!isGameType(game) || !isShelf(shelf) || typeof title !== 'string') continue;
		if (typeof file !== 'string' || !/^[\w.-]+$/.test(file)) continue;
		if (!file.toLowerCase().endsWith(game === 'chess' ? '.pgn' : '.cbl')) continue;
		ids.add(id);
		out.push({ id, game, shelf, title, file });
	}
	return out;
}
