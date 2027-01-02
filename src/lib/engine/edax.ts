import { OthelloGame, othelloFromFen, parseOthelloBoard } from '#lib/game/othello.js';
import { failure, type StatusListener } from './status.js';
import { edaxPack } from './packs.js';
import { engineRoot, ensureStored } from './store.js';
import { memoryUrl } from './blob-url.js';
import type { EdaxRow } from './edax-worker.js';
import type { Analysis, EngineController, Score, StrongAnalyzeOptions } from './types.js';

const BASE = '/engines/othello/';

/** Kid levels: Edax search depth, and how far below the best score a move may be (discs). */
export const EDAX_LEVELS: Record<number, { depth: number; slack: number }> = {
	1: { depth: 1, slack: 64 },
	2: { depth: 2, slack: 6 },
	3: { depth: 4, slack: 3 },
	4: { depth: 6, slack: 1 },
	5: { depth: 9, slack: 0 },
	6: { depth: 14, slack: 0 }
};

/** The Edax board string of an Othello fen, checked so the engine never gets a different position. */
export function edaxBoard(fen: string): string {
	const board = OthelloGame.boardOf(fen);
	if (!parseOthelloBoard(board)) throw new Error('bad Othello position');
	if (OthelloGame.boardOf(othelloFromFen(fen).fen()) !== board)
		throw new Error('Othello position does not match its moves');
	return board;
}

/** Best move per move name, from the deepest rows Edax printed. */
export function finalRows(rows: EdaxRow[]): EdaxRow[] {
	const best = new Map<string, EdaxRow>();
	for (const r of rows) {
		const prev = best.get(r.move);
		if (!prev || r.depth >= prev.depth) best.set(r.move, r);
	}
	return [...best.values()].sort((a, b) => b.score - a.score);
}

/** Pick among moves within `slack` discs of the best, at random. */
export function pickEdaxMove(rows: EdaxRow[], slack: number, random = Math.random): EdaxRow | null {
	const list = finalRows(rows).filter((r) => /^[a-h][1-8]$/.test(r.move));
	if (!list.length) return null;
	const pool = list.filter((r) => r.score >= list[0].score - slack);
	return pool[Math.floor(random() * pool.length)];
}

/** Edax for Cờ Lật, run in its own worker and downloaded on demand. */
export class EdaxEngine implements EngineController {
	private worker: Worker | null = null;
	private initPromise: Promise<void> | null = null;
	private closed = false;
	private urls: string[] = [];
	private pending = new Map<
		string,
		{ resolve: (r: EdaxRow[]) => void; reject: (e: Error) => void }
	>();
	private seq = 0;
	private level = EDAX_LEVELS[3];
	private queue: Promise<unknown> = Promise.resolve();
	source: 'stored' | 'network' = 'network';
	pack = edaxPack();

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		this.initPromise ??= this.start();
		return this.initPromise;
	}

	private async files(): Promise<{ js: string; wasm: string; eval: string }> {
		const net = { js: BASE + 'edax.mjs', wasm: BASE + 'edax.wasm', eval: BASE + 'eval.dat' };
		if (!(await engineRoot())) return net;
		try {
			const stored = await ensureStored(this.pack, {
				onProgress: ({ loaded, total }) =>
					this.onStatus?.(
						loaded < total ? { phase: 'download', loaded, total } : { phase: 'starting' }
					)
			});
			this.source = 'stored';
			const byName = new Map(stored.map((f) => [f.name, f]));
			const url = async (
				name: string,
				type: 'text/javascript' | 'application/wasm' | 'application/octet-stream'
			) => {
				const file = byName.get(name);
				if (!file) throw new Error('missing ' + name);
				const u = await memoryUrl(file, type);
				this.urls.push(u);
				return u;
			};
			return {
				js: await url('edax.mjs', 'text/javascript'),
				wasm: await url('edax.wasm', 'application/wasm'),
				eval: await url('eval.dat', 'application/octet-stream')
			};
		} catch (err) {
			if ((err as { reason?: string }).reason !== 'unavailable') throw err;
			return net;
		}
	}

	private async start(): Promise<void> {
		this.onStatus?.({ phase: 'starting' });
		try {
			const f = await this.files();
			if (this.closed) throw new Error('Engine stopped');
			const worker = new Worker(new URL('./edax-worker.ts', import.meta.url), { type: 'module' });
			this.worker = worker;
			await new Promise<void>((resolve, reject) => {
				const timer = setTimeout(() => reject(new Error('no answer within 60s')), 60000);
				worker.onmessage = (e: MessageEvent<{ type: string; error?: string }>) => {
					if (e.data.type === 'ready') {
						clearTimeout(timer);
						resolve();
					} else if (e.data.type === 'error') {
						clearTimeout(timer);
						reject(new Error(e.data.error ?? 'Edax failed'));
					}
				};
				worker.onerror = (e) => {
					clearTimeout(timer);
					reject(new Error(e.message || 'Edax worker failed'));
				};
				worker.postMessage({ type: 'init', ...f });
			});
			worker.onmessage = (
				e: MessageEvent<{ type: string; id?: string; rows?: EdaxRow[]; error?: string }>
			) => {
				const d = e.data;
				const p = d.id ? this.pending.get(d.id) : undefined;
				if (!p || !d.id) return;
				this.pending.delete(d.id);
				if (d.type === 'result' && d.rows) p.resolve(d.rows);
				else p.reject(new Error(d.error ?? 'Edax search failed'));
			};
			this.onStatus?.({ phase: 'ready' });
		} catch (err) {
			this.worker?.terminate();
			this.worker = null;
			const error = err instanceof Error ? err : new Error(String(err));
			console.error('EDAX', this.source, error.stack);
			this.onStatus?.(failure(error));
			throw error;
		}
	}

	private search(fen: string, depth: number): Promise<EdaxRow[]> {
		const job = this.queue.then(async () => {
			await this.init();
			const board = edaxBoard(fen);
			const g = othelloFromFen(fen);
			// A finished board or a side that must pass has nothing to search.
			if (g.status().over || g.mustPass()) return [];
			const id = 's' + ++this.seq;
			return await new Promise<EdaxRow[]>((resolve, reject) => {
				this.pending.set(id, { resolve, reject });
				this.worker!.postMessage({ type: 'search', id, board, depth });
			});
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	private analysis(rows: EdaxRow[]): Analysis {
		const list = finalRows(rows).filter((r) => /^[a-h][1-8]$/.test(r.move));
		const best = list[0];
		const score: Score | null = best ? { type: 'cp', value: best.score * 100 } : null;
		return {
			bestMove: best?.move ?? null,
			score,
			pv: best ? [best.move] : [],
			lines: list.map((r, i) => ({
				multipv: i + 1,
				move: r.move,
				score: { type: 'cp', value: r.score * 100 },
				pv: [r.move]
			}))
		};
	}

	setDifficulty(level: number): Promise<void> {
		this.level = EDAX_LEVELS[Math.min(6, Math.max(1, Math.round(level)))];
		return Promise.resolve();
	}

	async bestMove(fen: string): Promise<string | null> {
		const rows = await this.search(fen, this.level.depth);
		return pickEdaxMove(rows, this.level.slack)?.move ?? null;
	}

	async analyze(fen: string): Promise<Analysis> {
		// Fixed coach depth: accurate even at Level 1, and fast enough not to back up a 60-move game at Level 6.
		return this.analysis(await this.search(fen, EDAX_LEVELS[4].depth));
	}

	async analyzeStrong(fen: string, opts: StrongAnalyzeOptions = {}): Promise<Analysis> {
		void opts;
		return this.analysis(await this.search(fen, EDAX_LEVELS[6].depth));
	}

	stop(): void {}

	terminate(): void {
		this.closed = true;
		for (const p of this.pending.values()) p.reject(new Error('Engine stopped'));
		this.pending.clear();
		this.worker?.terminate();
		this.worker = null;
		this.initPromise = null;
		for (const u of this.urls) URL.revokeObjectURL(u);
		this.urls = [];
	}
}
