import { getLevel } from './levels.js';
import { EngineDied, SILENCE_MS, watchSearch, withRecovery } from './recovery.js';
import { failure, type StatusListener } from './status.js';
import { jieqiPack, type Pack } from './packs.js';
import { JIEQI_HOST_SOURCE } from './jieqi-host.js';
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

const BASE = '/engines/jieqi/';
/** Blob URL of our host worker, made once. */
let hostUrl: string | null = null;

/**
 * PikaJieQi (Pikafish jieqi_old) for Cờ Úp. The build uses pthreads, so it needs a
 * cross-origin-isolated page. It takes a public jieqi FEN (see `engineFen`).
 */
export class JieqiEngine implements EngineController {
	private worker: Worker | null = null;
	private closed = false;
	private initPromise: Promise<void> | null = null;
	private urls: string[] = [];
	private listeners = new Set<(line: string) => void>();
	private queue: Promise<unknown> = Promise.resolve();
	private current: { reject: (err: Error) => void } | null = null;
	private depth = 6;
	private movetime = 800;
	source: 'stored' | 'network' = 'network';
	pack: Pack = jieqiPack();

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		if (this.closed) return Promise.reject(new Error('Engine stopped'));
		this.initPromise ??= this.start();
		return this.initPromise;
	}

	private async files(): Promise<{ js: string; wasm: string }> {
		const net = {
			js: BASE + 'pikajieqi.js',
			wasm: BASE + 'pikajieqi.wasm'
		};
		if (!(await engineRoot())) return net;
		try {
			const files = await ensureStored(this.pack, {
				onProgress: ({ loaded, total }) =>
					this.onStatus?.(
						loaded < total ? { phase: 'download', loaded, total } : { phase: 'starting' }
					)
			});
			this.source = 'stored';
			const urls = await Promise.all([
				memoryUrl(files[1], 'text/javascript'),
				memoryUrl(files[2], 'application/wasm')
			]);
			this.urls.push(...urls);
			return { js: urls[0], wasm: urls[1] };
		} catch (err) {
			if ((err as { reason?: string }).reason !== 'unavailable') throw err;
			return net;
		}
	}

	private async start(): Promise<void> {
		if (globalThis.crossOriginIsolated !== true || typeof SharedArrayBuffer === 'undefined') {
			const error = new Error(
				'Cờ Úp engine failed while checking the page: it is not cross-origin isolated'
			);
			this.onStatus?.(failure(error));
			throw error;
		}
		this.onStatus?.({ phase: 'starting' });
		let step = 'loading the engine files';
		let worker: Worker | null = null;
		const stderr: string[] = [];
		try {
			const f = await this.files();
			if (this.closed) {
				this.drop();
				throw new Error('Engine stopped');
			}
			step = 'loading the engine worker';
			hostUrl ??= URL.createObjectURL(new Blob([JIEQI_HOST_SOURCE], { type: 'text/javascript' }));
			worker = new Worker(hostUrl);
			this.worker = worker;
			const w = worker;
			const lines: string[] = [];
			const waiters: ((line: string) => void)[] = [];
			let crash: ((err: Error) => void) | null = null;
			const onLine = (line: string) => {
				const waiter = waiters.shift();
				if (waiter) waiter(line);
				else lines.push(line);
			};
			const nextLine = (ms: number) =>
				new Promise<string>((resolve, reject) => {
					const queued = lines.shift();
					if (queued !== undefined) return resolve(queued);
					const timer = setTimeout(
						() => reject(new Error('no answer within ' + ms / 1000 + 's')),
						ms
					);
					const fail = (err: Error) => {
						clearTimeout(timer);
						reject(err);
					};
					crash = fail;
					waiters.push((line) => {
						clearTimeout(timer);
						crash = null;
						resolve(line);
					});
				});
			const waitFor = async (want: string) => {
				for (;;) if ((await nextLine(60000)).trim() === want) return;
			};
			step = 'starting the engine module';
			await new Promise<void>((resolve, reject) => {
				const timer = setTimeout(() => reject(new Error('no answer within 60s')), 60000);
				w.onmessage = (
					e: MessageEvent<{ type: string; line?: string; error?: string; message?: string }>
				) => {
					const d = e.data;
					if (d.type === 'ready') {
						clearTimeout(timer);
						resolve();
					} else if (d.type === 'error') {
						clearTimeout(timer);
						const err = new Error(d.error ?? d.message ?? 'engine worker failed');
						if (crash) crash(err);
						else reject(err);
					} else if (d.type === 'stderr' && d.line !== undefined) {
						stderr.push(d.line);
						if (stderr.length > 3) stderr.shift();
					} else if (d.line !== undefined) {
						onLine(d.line);
					}
				};
				w.onerror = (e) => {
					clearTimeout(timer);
					const err = new Error(e.message || 'engine worker failed to load');
					if (crash) crash(err);
					else reject(err);
				};
				w.postMessage({ type: 'init', jsUrl: f.js, wasmUrl: f.wasm });
			});
			// Full handshake, one thread: the pthread build can hang on iPad when it starts more.
			step = 'waiting for uciok';
			this.send('uci');
			await waitFor('uciok');
			step = 'waiting for readyok';
			this.send('setoption name Threads value 1');
			this.send('isready');
			await waitFor('readyok');
			w.onmessage = (e: MessageEvent<{ type: string; line?: string; error?: string }>) => {
				if (e.data.line !== undefined && e.data.type !== 'stderr') {
					for (const fn of this.listeners) fn(e.data.line);
				} else if (e.data.type === 'error') {
					this.current?.reject(new Error(e.data.error ?? 'Cờ Úp engine failed'));
				}
			};
			this.onStatus?.({ phase: 'ready' });
		} catch (err) {
			worker?.terminate();
			this.worker = null;
			const why = err instanceof Error ? err.message : String(err);
			const extra = stderr.length ? ' (' + stderr.join(' | ') + ')' : '';
			const where = this.source === 'stored' ? 'saved files' : 'network files';
			const error = new Error(
				'Cờ Úp engine failed while ' + step + ', ' + where + ': ' + why + extra
			);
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
		onInfo?: (info: EngineInfo) => void,
		multiPV = 1
	): Promise<Analysis> {
		const job = this.queue.then(async () => {
			await this.init();
			return await withRecovery(
				() => this.searchOnce(fen, go, onInfo, multiPV),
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
		onInfo?: (info: EngineInfo) => void,
		multiPV = 1
	): Promise<Analysis> {
		await this.init();
		const worker = this.worker;
		if (!worker) throw new EngineDied('Cờ Úp engine worker is gone');
		let alive = () => {};
		let die: (e: Error) => void = () => {};
		const run = new Promise<Analysis>((resolve, reject) => {
			this.current = { reject };
			const infos: EngineInfo[] = [];
			const onLine = (line: string) => {
				alive();
				const info = parseInfo(line);
				if (info) {
					infos.push(info);
					onInfo?.(info);
				}
				const best = parseBestMove(line);
				if (best !== undefined) {
					this.listeners.delete(onLine);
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
									? [{ multipv: 1, move: best, score: last?.score ?? null, pv: last?.pv ?? [] }]
									: []
					});
				}
			};
			this.listeners.add(onLine);
			worker.onerror = () => {
				this.listeners.delete(onLine);
				die(new Error('Cờ Úp engine worker failed'));
			};
			this.send('setoption name MultiPV value ' + Math.max(1, multiPV));
			this.send('position fen ' + fen);
			this.send(go);
		});
		try {
			return await watchSearch(run, SILENCE_MS, (a, d) => {
				alive = a;
				die = d;
			});
		} catch (err) {
			this.current = null;
			throw err;
		}
	}

	/** Drop the worker and start a fresh one from the stored files. */
	private async restart(): Promise<void> {
		this.drop();
		await this.init();
	}

	setDifficulty(level: number): Promise<void> {
		const l = getLevel(level);
		this.depth = l.depth;
		this.movetime = l.movetimeMs;
		return Promise.resolve();
	}

	async bestMove(fen: string, movetimeMs = this.movetime, onInfo?: (info: EngineInfo) => void) {
		const a = await this.search(fen, `go depth ${this.depth} movetime ${movetimeMs}`, onInfo);
		return a.bestMove;
	}

	analyze(
		fen: string,
		depth: number,
		onInfo?: (info: EngineInfo) => void,
		multiPV = 1
	): Promise<Analysis> {
		return this.search(fen, `go depth ${depth}`, onInfo, multiPV);
	}

	analyzeStrong(fen: string, opts: StrongAnalyzeOptions = {}): Promise<Analysis> {
		const depth = opts.depth ?? 12;
		return this.search(
			fen,
			opts.movetimeMs ? `go movetime ${opts.movetimeMs}` : `go depth ${depth}`,
			opts.onInfo,
			opts.multiPV ?? 1
		);
	}

	stop(): void {
		if (!this.current) return;
		this.send('stop');
		this.current.reject(new Error('Engine stopped'));
		this.current = null;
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
		for (const url of this.urls) URL.revokeObjectURL(url);
		this.urls = [];
	}
}
