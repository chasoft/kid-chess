import { getLevel } from './levels.js';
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

function stockfishUrl(): string {
	const threaded =
		globalThis.crossOriginIsolated === true && typeof SharedArrayBuffer !== 'undefined';
	return threaded
		? '/engines/stockfish/stockfish-19-lite.js'
		: '/engines/stockfish/stockfish-19-lite-single.js';
}

/** Stockfish 19 Lite (NNUE) running in its own Web Worker. Searches run one at a time. */
export class StockfishEngine implements EngineController {
	private worker: Worker | null = null;
	private ready: Promise<void> | null = null;
	private search: Search | null = null;
	private queue: Promise<unknown> = Promise.resolve();
	private depth = 12;
	private skill = 20;

	init(): Promise<void> {
		this.ready ??= new Promise<void>((resolve, reject) => {
			const worker = new Worker(stockfishUrl());
			this.worker = worker;
			worker.onerror = () => reject(new Error('Stockfish failed to load'));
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
		return this.ready;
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
