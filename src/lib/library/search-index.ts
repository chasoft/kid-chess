// Game lists for every book, written at build time by scripts/build-book-index.mjs.
import type { GameType } from '#lib/types.js';
import { BOOK_CACHE } from './books.js';

/** [title, red or white, black, result, event] */
export type IndexRow = [string, string, string, string, string];
export type BookIndex = Record<string, IndexRow[]>;

async function loadJson<T>(url: string): Promise<T | null> {
	const cache = await caches.open(BOOK_CACHE).catch(() => null);
	try {
		const res = await fetch(url);
		if (res.ok && !(res.headers.get('content-type') ?? '').includes('text/html')) {
			await cache?.put(url, res.clone()).catch(() => {});
			return (await res.json()) as T;
		}
	} catch {
		// Offline: fall back to the copy kept from last time.
	}
	const hit = await cache?.match(url).catch(() => undefined);
	return hit ? ((await hit.json()) as T) : null;
}

/** Number of games per book id. */
export const loadCounts = async () =>
	(await loadJson<Record<string, number>>('/books/counts.json')) ?? {};

export const loadIndex = (game: GameType) => loadJson<BookIndex>(`/books/index-${game}.json`);
