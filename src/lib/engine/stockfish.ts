import { getLevel } from './levels.js';
import {
	parseBestMove,
	parseInfo,
	type Analysis,
	type EngineController,
	type EngineInfo,
	type Score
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
		const lines: Analysis['lines'] = [];
		for (const i of s.infos) {
			if (i.pv[0]) lines[i.multipv - 1] = { move: i.pv[0], score: i.score };
		}
		s.resolve({
			bestMove: best,
			score: last?.score ?? null,
			pv: last?.pv ?? [],
			lines: lines.filter(Boolean)
		});
	}

	private run(fen: string, go: string, onInfo?: (info: EngineInfo) => void): Promise<Analysis> {
		const job = this.queue.then(async () => {
			await this.init();
			return new Promise<Analysis>((resolve, reject) => {
				this.search = { infos: [], onInfo, resolve, reject };
				this.worker!.postMessage('ucinewgame');
				this.worker!.postMessage('position fen ' + fen);
				this.worker!.postMessage(go);
			});
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	async setDifficulty(level: number): Promise<void> {
		await this.init();
		const l = getLevel(level);
		this.depth = l.depth;
		this.worker!.postMessage('setoption name Skill Level value ' + l.skill);
	}

	async bestMove(fen: string, movetimeMs = 800): Promise<string | null> {
		const a = await this.run(fen, `go depth ${this.depth} movetime ${movetimeMs}`);
		return a.bestMove;
	}

	analyze(
		fen: string,
		depth: number,
		onInfo?: (info: EngineInfo) => void,
		multiPV = 1
	): Promise<Analysis> {
		this.worker?.postMessage('setoption name MultiPV value ' + multiPV);
		const job = this.run(fen, 'go depth ' + depth, onInfo);
		if (multiPV !== 1) {
			const reset = () => this.worker?.postMessage('setoption name MultiPV value 1');
			void job.then(reset, reset);
		}
		return job;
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
