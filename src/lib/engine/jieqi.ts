import { getLevel } from './levels.js';
import { failure, type StatusListener } from './status.js';
import { jieqiPack, type Pack } from './packs.js';
import { engineRoot, ensureStored } from './store.js';
import {
	parseBestMove,
	parseInfo,
	type Analysis,
	type EngineController,
	type EngineInfo,
	type StrongAnalyzeOptions
} from './types.js';

const BASE = '/engines/jieqi/';

/**
 * PikaJieQi (Pikafish jieqi_old) for Cờ Úp. The build uses pthreads, so it needs a
 * cross-origin-isolated page. It takes a public jieqi FEN (see `engineFen`).
 */
export class JieqiEngine implements EngineController {
	private worker: Worker | null = null;
	private initPromise: Promise<void> | null = null;
	private urls: string[] = [];
	private listeners = new Set<(line: string) => void>();
	private queue: Promise<unknown> = Promise.resolve();
	private depth = 6;
	private movetime = 800;
	source: 'stored' | 'network' = 'network';
	pack: Pack = jieqiPack();

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		this.initPromise ??= this.start();
		return this.initPromise;
	}

	private async files(): Promise<{ worker: string; js: string; wasm: string }> {
		const net = {
			worker: BASE + 'worker.js',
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
			const blob = (b: Blob, type?: string) => {
				const url = URL.createObjectURL(type ? new Blob([b], { type }) : b);
				this.urls.push(url);
				return url;
			};
			return {
				worker: blob(files[0], 'text/javascript'),
				js: blob(files[1], 'text/javascript'),
				wasm: blob(files[2])
			};
		} catch (err) {
			if ((err as { reason?: string }).reason !== 'unavailable') throw err;
			return net;
		}
	}

	private async start(): Promise<void> {
		if (globalThis.crossOriginIsolated !== true || typeof SharedArrayBuffer === 'undefined')
			throw new Error('Cờ Úp engine needs a cross-origin-isolated page');
		this.onStatus?.({ phase: 'starting' });
		const f = await this.files();
		const worker = new Worker(f.worker);
		this.worker = worker;
		await new Promise<void>((resolve, reject) => {
			const timer = setTimeout(() => reject(new Error('Cờ Úp engine start timed out')), 20000);
			worker.onmessage = (e: MessageEvent<{ type: string; line?: string; error?: string }>) => {
				if (e.data.type === 'ready') {
					clearTimeout(timer);
					resolve();
				} else if (e.data.type === 'error') {
					clearTimeout(timer);
					reject(new Error(e.data.error ?? 'Cờ Úp engine failed'));
				} else if (e.data.line !== undefined) {
					for (const fn of this.listeners) fn(e.data.line);
				}
			};
			worker.onerror = (e) => {
				clearTimeout(timer);
				reject(new Error(e.message || 'Cờ Úp engine worker failed'));
			};
			worker.postMessage({ type: 'init', jsUrl: f.js, wasmUrl: f.wasm });
		});
		this.send('uci');
		this.onStatus?.({ phase: 'ready' });
	}

	private send(command: string): void {
		this.worker?.postMessage({ type: 'command', command });
	}

	private search(fen: string, go: string, onInfo?: (info: EngineInfo) => void): Promise<Analysis> {
		const job = this.queue
			.then(async () => {
				await this.init();
				return await new Promise<Analysis>((resolve, reject) => {
					const infos: EngineInfo[] = [];
					const onLine = (line: string) => {
						const info = parseInfo(line);
						if (info) {
							infos.push(info);
							onInfo?.(info);
						}
						const best = parseBestMove(line);
						if (best !== undefined) {
							this.listeners.delete(onLine);
							const last = infos.at(-1) ?? null;
							resolve({
								bestMove: best,
								score: last?.score ?? null,
								pv: last?.pv ?? [],
								lines: best
									? [{ multipv: 1, move: best, score: last?.score ?? null, pv: last?.pv ?? [] }]
									: []
							});
						}
					};
					this.listeners.add(onLine);
					this.worker!.onerror = () => {
						this.listeners.delete(onLine);
						reject(new Error('Cờ Úp engine worker failed'));
					};
					this.send('position fen ' + fen);
					this.send(go);
				});
			})
			.catch((err) => {
				this.onStatus?.(failure(err));
				throw err;
			});
		this.queue = job.catch(() => undefined);
		return job;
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

	analyze(fen: string, depth: number, onInfo?: (info: EngineInfo) => void): Promise<Analysis> {
		return this.search(fen, `go depth ${depth}`, onInfo);
	}

	analyzeStrong(fen: string, opts: StrongAnalyzeOptions = {}): Promise<Analysis> {
		const depth = opts.depth ?? 12;
		return this.search(
			fen,
			opts.movetimeMs ? `go movetime ${opts.movetimeMs}` : `go depth ${depth}`,
			opts.onInfo
		);
	}

	stop(): void {
		this.send('stop');
	}

	terminate(): void {
		this.worker?.terminate();
		this.worker = null;
		this.initPromise = null;
		for (const url of this.urls) URL.revokeObjectURL(url);
		this.urls = [];
	}
}
