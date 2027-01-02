import { fromUsiMove, shogiMoves, toUsiMove } from '#lib/game/shogi.js';
import { FAIRY_HOST_SOURCE } from './fairy-host.js';
import { EngineDied, SILENCE_MS, watchSearch, withRecovery } from './recovery.js';
import { failure, type StatusListener } from './status.js';
import { fairyPack, type Pack } from './packs.js';
import { engineRoot, ensureStored } from './store.js';
import { memoryUrl } from './blob-url.js';
import {
	collectMultiPvLines,
	parseBestMove,
	parseInfo,
	type Analysis,
	type EngineController,
	type EngineInfo,
	type StrongAnalyzeOptions
} from './types.js';

const BASE = '/engines/shogi/';
const FILES = ['stockfish.js', 'stockfish.wasm', 'stockfish.worker.js'] as const;

/** Kid levels: Fairy-Stockfish skill (-20 to 20), search depth and time. */
export const FAIRY_LEVELS: Record<number, { skill: number; depth: number; movetime: number }> = {
	1: { skill: -20, depth: 1, movetime: 200 },
	2: { skill: -14, depth: 2, movetime: 300 },
	3: { skill: -8, depth: 4, movetime: 500 },
	4: { skill: 0, depth: 7, movetime: 700 },
	5: { skill: 10, depth: 11, movetime: 1100 },
	6: { skill: 20, depth: 18, movetime: 1500 }
};

/** The USI position command for a Shogi fen. The engine needs the moves to see repetitions. */
export function usiPosition(fen: string): string {
	const moves = shogiMoves(fen).map(toUsiMove);
	return 'position startpos' + (moves.length ? ' moves ' + moves.join(' ') : '');
}

/** Blob URL of our host worker, made once. */
let hostUrl: string | null = null;

/** Fairy-Stockfish (GPL-3.0) for Shogi, over USI. Needs a cross-origin-isolated page. */
export class FairyEngine implements EngineController {
	private worker: Worker | null = null;
	private closed = false;
	private initPromise: Promise<void> | null = null;
	private urls: string[] = [];
	private onLine: ((line: string) => void) | null = null;
	private onCrash: ((err: Error) => void) | null = null;
	private queue: Promise<unknown> = Promise.resolve();
	private current: { reject: (err: Error) => void } | null = null;
	private level = FAIRY_LEVELS[3];
	/** Stopped searches whose answer is still on the way: their lines are not for the next one. */
	private stale = 0;
	source: 'stored' | 'network' = 'network';
	pack: Pack = fairyPack();

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		if (this.closed) return Promise.reject(new Error('Engine stopped'));
		this.initPromise ??= this.start().catch((err) => {
			this.initPromise = null;
			throw err;
		});
		return this.initPromise;
	}

	private async files(): Promise<{ jsUrl: string; wasmUrl: string; workerUrl: string }> {
		const net = { jsUrl: BASE + FILES[0], wasmUrl: BASE + FILES[1], workerUrl: BASE + FILES[2] };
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
			const url = async (name: string, type: 'text/javascript' | 'application/wasm') => {
				const file = byName.get(name);
				if (!file) throw new Error('missing ' + name);
				const u = await memoryUrl(file, type);
				this.urls.push(u);
				return u;
			};
			return {
				jsUrl: await url(FILES[0], 'text/javascript'),
				wasmUrl: await url(FILES[1], 'application/wasm'),
				workerUrl: await url(FILES[2], 'text/javascript')
			};
		} catch (err) {
			if ((err as { reason?: string }).reason !== 'unavailable') throw err;
			return net;
		}
	}

	private async start(): Promise<void> {
		this.onStatus?.({ phase: 'starting' });
		try {
			if (globalThis.crossOriginIsolated !== true || typeof SharedArrayBuffer === 'undefined')
				throw new Error('the page is not cross-origin isolated');
			const files = await this.files();
			if (this.closed) throw new Error('Engine stopped');
			hostUrl ??= URL.createObjectURL(new Blob([FAIRY_HOST_SOURCE], { type: 'text/javascript' }));
			const worker = new Worker(hostUrl);
			this.worker = worker;
			await new Promise<void>((resolve, reject) => {
				const timer = setTimeout(() => reject(new Error('no answer within 60s')), 60000);
				const fail = (err: Error) => {
					clearTimeout(timer);
					reject(err);
					this.onCrash?.(err);
				};
				worker.onmessage = (e: MessageEvent<{ type: string; line?: string; error?: string }>) => {
					const d = e.data;
					if (d.type === 'ready') this.send('usi');
					else if (d.type === 'error') fail(new Error(d.error ?? 'Shogi engine failed'));
					else if (d.line === 'usiok') {
						this.send('setoption name USI_Variant value shogi');
						this.send('isready');
					} else if (d.line === 'readyok') {
						clearTimeout(timer);
						resolve();
					} else if (d.line !== undefined) {
						if (!this.stale) this.onLine?.(d.line);
						else if (d.line.startsWith('bestmove ')) this.stale--;
					}
				};
				worker.onerror = (e) => fail(new Error(e.message || 'Shogi engine worker failed'));
				worker.postMessage({ type: 'init', ...files });
			});
			this.onStatus?.({ phase: 'ready' });
		} catch (err) {
			this.drop();
			const error = err instanceof Error ? err : new Error(String(err));
			this.onStatus?.(failure(error));
			throw error;
		}
	}

	private send(command: string): void {
		this.worker?.postMessage({ type: 'command', command });
	}

	private search(
		fen: string,
		go: string,
		opts: { onInfo?: (info: EngineInfo) => void; multiPV?: number; skill?: number } = {}
	): Promise<Analysis> {
		const job = this.queue.then(async () => {
			await this.init();
			return await withRecovery(
				() => this.searchOnce(fen, go, opts),
				async () => {
					this.drop();
					await this.init();
				},
				(err) => this.onStatus?.(failure(err))
			);
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	private async searchOnce(
		fen: string,
		go: string,
		opts: { onInfo?: (info: EngineInfo) => void; multiPV?: number; skill?: number }
	): Promise<Analysis> {
		await this.init();
		if (!this.worker) throw new EngineDied('Shogi engine worker is gone');
		let alive = () => {};
		let die: (e: Error) => void = () => {};
		const run = new Promise<Analysis>((resolve, reject) => {
			this.current = { reject };
			const infos: EngineInfo[] = [];
			this.onLine = (line) => {
				alive();
				const info = parseInfo(line);
				if (info) {
					info.pv = info.pv.map(fromUsiMove);
					infos.push(info);
					opts.onInfo?.(info);
				}
				const parsed = parseBestMove(line);
				if (parsed === undefined) return;
				const best =
					!parsed || parsed === 'resign' || parsed === 'win' ? null : fromUsiMove(parsed);
				this.onLine = null;
				this.current = null;
				const last = [...infos].reverse().find((i) => i.multipv === 1) ?? null;
				const lines = collectMultiPvLines(infos);
				resolve({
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
			};
			this.onCrash = (err) => die(err);
			this.send('setoption name Skill_Level value ' + (opts.skill ?? 20));
			this.send('setoption name MultiPV value ' + Math.max(1, opts.multiPV ?? 1));
			this.send(usiPosition(fen));
			this.send(go);
		});
		try {
			return await watchSearch(run, SILENCE_MS, (a, d) => {
				alive = a;
				die = d;
			});
		} catch (err) {
			this.current = null;
			this.onLine = null;
			throw err;
		}
	}

	setDifficulty(level: number): Promise<void> {
		this.level = FAIRY_LEVELS[Math.min(6, Math.max(1, Math.round(level)))];
		return Promise.resolve();
	}

	async bestMove(fen: string, _movetimeMs?: number, onInfo?: (info: EngineInfo) => void) {
		const { skill, depth, movetime } = this.level;
		const a = await this.search(fen, `go depth ${depth} movetime ${movetime}`, { skill, onInfo });
		return a.bestMove;
	}

	analyze(
		fen: string,
		depth: number,
		onInfo?: (info: EngineInfo) => void,
		multiPV = 1
	): Promise<Analysis> {
		return this.search(fen, `go depth ${depth} movetime 1500`, { onInfo, multiPV });
	}

	analyzeStrong(fen: string, opts: StrongAnalyzeOptions = {}): Promise<Analysis> {
		return this.search(fen, `go depth ${opts.depth ?? 14} movetime ${opts.movetimeMs ?? 1100}`, {
			onInfo: opts.onInfo,
			multiPV: opts.multiPV
		});
	}

	stop(): void {
		if (!this.current) return;
		this.send('stop');
		this.stale++;
		this.current.reject(new Error('Engine stopped'));
		this.current = null;
		this.onLine = null;
	}

	/** Stop for good: a queued or recovering search must not start a new worker. */
	terminate(): void {
		this.closed = true;
		this.current?.reject(new Error('Engine stopped'));
		this.current = null;
		this.drop();
	}

	private drop(): void {
		this.worker?.terminate();
		this.worker = null;
		this.initPromise = null;
		this.stale = 0;
		this.onLine = null;
		this.onCrash = null;
		for (const url of this.urls) URL.revokeObjectURL(url);
		this.urls = [];
	}
}
