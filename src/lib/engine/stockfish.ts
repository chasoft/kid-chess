import { getLevel } from './levels.js';
import { download, failure, failWhenStalled, type StatusListener } from './status.js';
import { EngineDied, SILENCE_MS, watchSearch, withRecovery } from './recovery.js';
import { stockfishPacks, type Pack } from './packs.js';
import { engineRoot, ensureStored, verifyStored, removeStored } from './store.js';
import { memoryUrl } from './blob-url.js';
import {
	collectMultiPvLines,
	parseBestMove,
	parseInfo,
	type Analysis,
	type EngineController,
	type EngineInfo,
	type Score,
	type StrongAnalyzeOptions
} from './types.js';

interface Search {
	infos: EngineInfo[];
	onInfo?: (info: EngineInfo) => void;
	resolve: (a: Analysis) => void;
	reject: (e: Error) => void;
	alive?: () => void;
	die?: (e: Error) => void;
}

/** Longest wait without any progress. */
const STALL_MS = 60000;

/** Stockfish 19 Lite (NNUE) running in its own Web Worker. Searches run one at a time. */
export interface EngineSource {
	js: string;
	wasm?: string;
	stored: boolean;
}

/** Blob URLs for a stored build: the worker script, with the wasm URL in its hash. */
export async function blobSource(files: Blob[]): Promise<EngineSource> {
	const js = await memoryUrl(files[0], 'text/javascript');
	const wasm = await memoryUrl(files[1], 'application/wasm');
	return { js: js + '#' + encodeURIComponent(wasm), wasm, stored: true };
}

export class StockfishEngine implements EngineController {
	private worker: Worker | null = null;
	private closed = false;
	private ready: Promise<void> | null = null;
	private search: Search | null = null;
	private queue: Promise<unknown> = Promise.resolve();
	private depth = 12;
	private skill = 20;

	/** Where the running worker came from. */
	source: 'stored' | 'network' = 'network';
	pack: Pack | null = null;
	private urls: string[] = [];

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		if (this.closed) return Promise.reject(new Error('Engine stopped'));
		this.ready ??= this.start().catch((err) => {
			this.ready = null; // the next call starts again
			this.onStatus?.(failure(err));
			throw err;
		});
		return this.ready;
	}

	private async start(): Promise<void> {
		let lastError: unknown;
		for (const pack of stockfishPacks()) {
			try {
				await failWhenStalled(
					async (alive) => {
						const source = await this.load(pack, alive);
						this.onStatus?.({ phase: 'starting' });
						try {
							await this.boot(source.js);
						} catch (err) {
							// A stored file of the right size can still be damaged: check it fully and replace it once.
							if (!source.stored || this.closed) throw err;
							this.worker?.terminate();
							this.worker = null;
							if (await verifyStored(pack)) throw err;
							await removeStored(pack);
							const again = await this.load(pack, alive);
							this.onStatus?.({ phase: 'starting' });
							await this.boot(again.js);
						}
					},
					STALL_MS,
					'Stockfish start stalled'
				);
				this.pack = pack;
				this.onStatus?.({ phase: 'ready' });
				return;
			} catch (err) {
				console.warn('Stockfish build failed to start:', pack.id, err);
				lastError = err;
				this.worker?.terminate();
				this.worker = null;
				if (this.closed) {
					for (const url of this.urls) URL.revokeObjectURL(url);
					this.urls = [];
					break;
				}
			}
		}
		throw lastError;
	}

	private async load(pack: Pack, alive: () => void): Promise<EngineSource> {
		if (await engineRoot()) {
			try {
				const files = await ensureStored(pack, {
					onProgress: ({ loaded, total }) => {
						alive();
						this.onStatus?.({ phase: 'download', loaded, total });
					}
				});
				this.source = 'stored';
				const source = await blobSource(files);
				this.urls.push(source.js.split('#')[0], source.wasm!);
				return source;
			} catch (err) {
				if ((err as { reason?: string }).reason !== 'unavailable') throw err;
			}
		}
		this.source = 'network';
		const [js, wasm] = pack.files;
		await download(wasm.url, wasm.size, (loaded, total) => {
			alive();
			this.onStatus?.({ phase: 'download', loaded, total });
		});
		return { js: js.url, stored: false };
	}

	private boot(url: string): Promise<void> {
		return new Promise<void>((resolve, reject) => {
			if (this.closed) return reject(new Error('Engine stopped'));
			const worker = new Worker(url);
			this.worker = worker;
			worker.onerror = (e) => {
				const error = new Error(e?.message || 'Stockfish worker failed');
				reject(error);
				// A crash mid-search is handled by recovery, which restarts the worker once.
				this.search?.die?.(error);
			};
			worker.onmessage = (ev: MessageEvent) => {
				const line = typeof ev.data === 'string' ? ev.data : '';
				if (line === 'uciok') {
					worker.postMessage('isready');
				} else if (line === 'readyok') {
					resolve();
				} else {
					this.onLine(line);
				}
			};
			worker.postMessage('uci');
		});
	}

	private onLine(line: string) {
		const s = this.search;
		if (!s) return;
		s.alive?.();
		const info = parseInfo(line);
		if (info) {
			s.infos.push(info);
			s.onInfo?.(info);
			return;
		}
		const best = parseBestMove(line);
		if (best === undefined) return;
		this.search = null;
		const last = [...s.infos].reverse().find((i) => i.multipv === 1) ?? null;
		const lines = collectMultiPvLines(s.infos);
		s.resolve({
			bestMove: best,
			score: last?.score ?? null,
			pv: last?.pv ?? [],
			lines:
				lines.length > 0
					? lines
					: best
						? [{ multipv: 1, move: best, score: last?.score ?? null, pv: [best] }]
						: []
		});
	}

	private run(
		fen: string,
		go: string,
		opts?: {
			onInfo?: (info: EngineInfo) => void;
			multiPV?: number;
			strong?: boolean;
		}
	): Promise<Analysis> {
		const job = this.queue.then(async () => {
			await this.init();
			return await withRecovery(
				() => this.searchOnce(fen, go, opts),
				() => this.restart(),
				(err) => this.onStatus?.(failure(err))
			);
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	private async searchOnce(
		fen: string,
		go: string,
		opts?: {
			onInfo?: (info: EngineInfo) => void;
			multiPV?: number;
			strong?: boolean;
		}
	): Promise<Analysis> {
		await this.init();
		const worker = this.worker;
		if (!worker) throw new EngineDied('Stockfish worker is gone');
		const multiPV = Math.max(1, opts?.multiPV ?? 1);
		const strong = opts?.strong ?? false;
		// Every attempt sets its options on the current worker, so a restarted worker keeps the kid's level.
		if (strong) {
			worker.postMessage('setoption name UCI_LimitStrength value false');
			worker.postMessage('setoption name Skill Level value 20');
		} else {
			worker.postMessage('setoption name Skill Level value ' + this.skill);
		}
		worker.postMessage('setoption name MultiPV value ' + multiPV);
		const run = new Promise<Analysis>((resolve, reject) => {
			this.search = { infos: [], onInfo: opts?.onInfo, resolve, reject };
			worker.postMessage('ucinewgame');
			worker.postMessage('position fen ' + fen);
			worker.postMessage(go);
		});
		try {
			return await watchSearch(run, SILENCE_MS, (alive, die) => {
				if (this.search) {
					this.search.alive = alive;
					this.search.die = die;
				}
			});
		} catch (err) {
			this.search = null;
			throw err;
		}
	}

	/** Drop the worker and start a fresh one from the stored files. */
	private async restart(): Promise<void> {
		this.worker?.terminate();
		this.worker = null;
		this.ready = null;
		await this.init();
	}

	async setDifficulty(level: number): Promise<void> {
		const l = getLevel(level);
		this.depth = l.depth;
		this.skill = l.skill;
		const job = this.queue.then(async () => {
			await this.init();
			this.worker!.postMessage('setoption name Skill Level value ' + l.skill);
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	async bestMove(
		fen: string,
		movetimeMs = 800,
		onInfo?: (info: EngineInfo) => void
	): Promise<string | null> {
		const a = await this.run(fen, 'go depth ' + this.depth + ' movetime ' + movetimeMs, { onInfo });
		return a.bestMove;
	}

	analyze(
		fen: string,
		depth: number,
		onInfo?: (info: EngineInfo) => void,
		multiPV = 1
	): Promise<Analysis> {
		return this.run(fen, 'go depth ' + depth, { onInfo, multiPV });
	}

	analyzeStrong(fen: string, opts: StrongAnalyzeOptions = {}): Promise<Analysis> {
		const depth = opts.depth ?? 16;
		const movetime = opts.movetimeMs ?? 1100;
		const multiPV = opts.multiPV ?? 1;
		return this.run(fen, 'go depth ' + depth + ' movetime ' + movetime, {
			onInfo: opts.onInfo,
			multiPV,
			strong: true
		});
	}

	stop(): void {
		if (this.search) this.worker?.postMessage('stop');
	}

	terminate(): void {
		this.closed = true;
		for (const url of this.urls) URL.revokeObjectURL(url);
		this.urls = [];
		this.search?.reject(new Error('Engine stopped'));
		this.search = null;
		this.worker?.terminate();
		this.worker = null;
		this.ready = null;
	}
}

export type { Score };
