import { getLevel } from './levels.js';
import { isAppleWebKit } from './platform.js';
import { download, failure, failWhenStalled, type StatusListener } from './status.js';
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
}

export interface Build {
	js: string;
	wasm: string;
	/** Uncompressed size, because a compressed response does not say. */
	bytes: number;
}

const BASE = '/engines/stockfish/stockfish-19-lite';
const SINGLE: Build = { js: BASE + '-single.js', wasm: BASE + '-single.wasm', bytes: 1845971 };
const THREADED: Build = { js: BASE + '.js', wasm: BASE + '.wasm', bytes: 1697617 };
/** Longest wait without any progress. */
const STALL_MS = 30000;

/** Builds to try, best first. */
export function stockfishBuilds(): Build[] {
	const threads =
		globalThis.crossOriginIsolated === true &&
		typeof SharedArrayBuffer !== 'undefined' &&
		!isAppleWebKit();
	return threads ? [THREADED, SINGLE] : [SINGLE];
}

/** Stockfish 19 Lite (NNUE) running in its own Web Worker. Searches run one at a time. */
export class StockfishEngine implements EngineController {
	private worker: Worker | null = null;
	private ready: Promise<void> | null = null;
	private search: Search | null = null;
	private queue: Promise<unknown> = Promise.resolve();
	private depth = 12;
	private skill = 20;

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		this.ready ??= this.start().catch((err) => {
			this.ready = null; // the next call starts again
			this.onStatus?.(failure(err));
			throw err;
		});
		return this.ready;
	}

	private async start(): Promise<void> {
		let lastError: unknown;
		for (const build of stockfishBuilds()) {
			try {
				await failWhenStalled(
					async (alive) => {
						await download(build.wasm, build.bytes, (loaded, total) => {
							alive();
							this.onStatus?.({ phase: 'download', loaded, total });
						});
						this.onStatus?.({ phase: 'starting' });
						await this.boot(build.js);
					},
					STALL_MS,
					'Stockfish start stalled'
				);
				this.onStatus?.({ phase: 'ready' });
				return;
			} catch (err) {
				console.warn('Stockfish build failed to start:', build.js, err);
				lastError = err;
				this.worker?.terminate();
				this.worker = null;
			}
		}
		throw lastError;
	}

	private boot(url: string): Promise<void> {
		return new Promise<void>((resolve, reject) => {
			const worker = new Worker(url);
			this.worker = worker;
			worker.onerror = () => {
				const error = new Error('Stockfish worker failed');
				reject(error);
				// After a crash mid-search, free the caller and start a fresh worker next time.
				if (this.search) {
					this.search.reject(error);
					this.terminate();
				}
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
			const worker = this.worker!;
			const multiPV = Math.max(1, opts?.multiPV ?? 1);
			const strong = opts?.strong ?? false;
			if (strong) {
				worker.postMessage('setoption name UCI_LimitStrength value false');
				worker.postMessage('setoption name Skill Level value 20');
			}
			if (multiPV !== 1) {
				worker.postMessage('setoption name MultiPV value ' + multiPV);
			}
			try {
				return await new Promise<Analysis>((resolve, reject) => {
					this.search = { infos: [], onInfo: opts?.onInfo, resolve, reject };
					worker.postMessage('ucinewgame');
					worker.postMessage('position fen ' + fen);
					worker.postMessage(go);
				});
			} finally {
				if (multiPV !== 1) {
					worker.postMessage('setoption name MultiPV value 1');
				}
				if (strong) {
					worker.postMessage('setoption name Skill Level value ' + this.skill);
				}
			}
		});
		this.queue = job.catch(() => undefined);
		return job;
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
		this.search?.reject(new Error('Engine stopped'));
		this.search = null;
		this.worker?.terminate();
		this.worker = null;
		this.ready = null;
	}
}

export type { Score };
