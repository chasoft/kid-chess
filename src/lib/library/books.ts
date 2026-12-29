import type { GameType } from '#lib/types.js';
import { CATALOG_URL, parseCatalog } from './catalog.js';
import { BookError, MAX_BOOK_BYTES, type BookEntry, type GameInfo, type LibGame } from './model.js';
import type { ParseRequest } from './parser.worker.js';

/** Books live in their own cache, which app updates (that swap version caches) never delete. */
export const BOOK_CACHE = 'kid-chess-library';

export const bookUrl = (book: BookEntry) => '/books/' + encodeURIComponent(book.file);

export async function loadCatalog(): Promise<BookEntry[]> {
	const res = await fetch(CATALOG_URL);
	if (!res.ok || isHtml(res)) return [];
	try {
		return parseCatalog(await res.json());
	} catch {
		return [];
	}
}

const isHtml = (res: Response) => (res.headers.get('content-type') ?? '').includes('text/html');

function validBook(res: Response, bytes: Uint8Array): boolean {
	if (!res.ok || isHtml(res) || bytes.length === 0 || bytes.length > MAX_BOOK_BYTES) return false;
	// A missing file can come back as the HTML app shell during a deploy.
	const head = new TextDecoder('latin1').decode(bytes.subarray(0, 64)).trimStart().toLowerCase();
	return !head.startsWith('<!doctype') && !head.startsWith('<html');
}

/** Book bytes: from the library cache, otherwise downloaded once and kept for offline reading. */
export async function loadBook(book: BookEntry): Promise<Uint8Array> {
	const url = bookUrl(book);
	const cache = await caches.open(BOOK_CACHE).catch(() => null);
	const hit = await cache?.match(url).catch(() => undefined);
	if (hit) {
		const bytes = new Uint8Array(await hit.arrayBuffer());
		if (validBook(hit, bytes)) return bytes;
		await cache?.delete(url);
	}
	let res: Response;
	try {
		res = await fetch(url);
	} catch {
		throw new BookError('broken');
	}
	if (!res.ok || isHtml(res)) throw new BookError('broken');
	const buf = await res.arrayBuffer();
	const bytes = new Uint8Array(buf);
	if (bytes.length > MAX_BOOK_BYTES) throw new BookError('unsupported');
	if (!validBook(res, bytes)) throw new BookError('broken');
	await cache
		?.put(url, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } }))
		.catch(() => {});
	return bytes;
}

let worker: Worker | null = null;
let seq = 0;
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>();

function getWorker(): Worker {
	if (worker) return worker;
	worker = new Worker(new URL('./parser.worker.ts', import.meta.url), { type: 'module' });
	worker.onmessage = (
		e: MessageEvent<{ id: number; ok: boolean; result?: unknown; code?: string }>
	) => {
		const w = waiting.get(e.data.id);
		if (!w) return;
		waiting.delete(e.data.id);
		if (e.data.ok) w.resolve(e.data.result);
		else w.reject(new BookError(e.data.code === 'unsupported' ? 'unsupported' : 'broken'));
	};
	worker.onerror = () => {
		for (const w of waiting.values()) w.reject(new BookError('broken'));
		waiting.clear();
		worker?.terminate();
		worker = null;
	};
	return worker;
}

function parse<T>(op: 'list' | 'game', game: GameType, bytes: Uint8Array, index = 0): Promise<T> {
	const id = ++seq;
	// Copy so the cached bytes stay usable for the next request.
	const copy = bytes.slice().buffer;
	return new Promise<T>((resolve, reject) => {
		waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
		const msg: ParseRequest = { id, op, game, bytes: copy, index };
		getWorker().postMessage(msg, [copy]);
	});
}

export const listGames = (game: GameType, bytes: Uint8Array) =>
	parse<GameInfo[]>('list', game, bytes);
export const readGame = (game: GameType, bytes: Uint8Array, index: number) =>
	parse<LibGame>('game', game, bytes, index);
