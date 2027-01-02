import type { PikafishEngine, AnalysisInfo } from 'pikafish-js';
import workerUrl from 'pikafish-js/engine.worker.js?url';
import { getLevel } from './levels.js';
import { isAppleWebKit } from './platform.js';
import { failure, failWhenStalled, type StatusListener } from './status.js';
import { EngineDied, SILENCE_MS, isStopped, watchSearch, withRecovery } from './recovery.js';
import { pikafishPackForDevice, type Pack, type PikafishBuild } from './packs.js';
import { engineRoot, ensureStored, removeStored, verifyStored } from './store.js';
import { memoryUrl } from './blob-url.js';
import {
	collectMultiPvLines,
	type Analysis,
	type EngineController,
	type EngineInfo,
	type Score,
	type StrongAnalyzeOptions
} from './types.js';
import { XiangqiFallbackEngine } from './xiangqi-fallback.js';

const BASE = '/engines/pikafish/';
const NET_SHA = '316da3939d66edacc730a313a1bdddb0619ad1b8158b1dc5bd8244af335c552b';
/** Longest wait without download progress. A slow download that keeps moving is fine. */
const STALL_MS = 60000;

export type XiangqiBackend = 'pikafish-wasm' | 'js-fallback';

function toScore(info: AnalysisInfo): Score | null {
	return info.score ? { type: info.score.type, value: info.score.value } : null;
}

function toInfo(info: AnalysisInfo): EngineInfo {
	return {
		depth: info.depth ?? 0,
		multipv: info.multipv ?? 1,
		score: toScore(info),
		pv: info.pv ?? []
	};
}

function canUseSharedWasm(): boolean {
	return (
		typeof WebAssembly === 'object' &&
		globalThis.crossOriginIsolated === true &&
		typeof SharedArrayBuffer !== 'undefined'
	);
}

/**
 * Pikafish with the L1=256 net (~12.6 MB), served same-origin and cached by the library.
 * Automatically falls back to the built-in JS Xiangqi engine if WASM cannot boot
 * (e.g. non-cross-origin-isolated HTTP context, WebKit OOM, or worker load timeout).
 */
export class PikafishController implements EngineController {
	private initPromise: Promise<void> | null = null;
	private live: PikafishEngine | null = null;
	private closed = false;
	private fallback: XiangqiFallbackEngine | null = null;
	private depth = 8;
	private skill = 20;
	private level = 4;
	private queue: Promise<unknown> = Promise.resolve();
	backend: XiangqiBackend = 'pikafish-wasm';

	/** Where the engine files came from. */
	source: 'stored' | 'network' = 'network';
	pack: Pack | null = null;
	private urls: string[] = [];

	constructor(private onStatus?: StatusListener) {}

	/** Stored files as blob URLs and net bytes, or null to use the network path. */
	private async loadStored(): Promise<{
		build: PikafishBuild;
		js: string;
		wasm: string;
		net: ArrayBuffer;
	} | null> {
		if (!(await engineRoot())) {
			this.source = 'network';
			return null;
		}
		const pack = pikafishPackForDevice();
		this.pack = pack;
		try {
			const files = await ensureStored(pack, {
				onProgress: ({ loaded, total }) =>
					this.onStatus?.(
						loaded < total ? { phase: 'download', loaded, total } : { phase: 'starting' }
					)
			});
			this.source = 'stored';
			const make = async () => {
				const js = await memoryUrl(files[0], 'text/javascript');
				const wasm = await memoryUrl(files[1], 'application/wasm');
				this.urls.push(js, wasm);
				return {
					build: pack.id.replace('pikafish-', '') as PikafishBuild,
					js,
					wasm,
					net: await files[2].arrayBuffer()
				};
			};
			return await make();
		} catch (err) {
			if ((err as { reason?: string }).reason === 'unavailable') {
				this.source = 'network';
				return null;
			}
			throw err;
		}
	}

	private activateFallback(): XiangqiFallbackEngine {
		if (!this.fallback) {
			this.fallback = new XiangqiFallbackEngine();
			void this.fallback.setDifficulty(this.level);
		}
		this.backend = 'js-fallback';
		this.onStatus?.({ phase: 'basic' });
		return this.fallback;
	}

	init(): Promise<void> {
		if (this.closed) return Promise.reject(new Error('Engine stopped'));
		this.initPromise ??= (async () => {
			if (!canUseSharedWasm()) {
				this.activateFallback();
				return;
			}
			let abandoned = false;
			try {
				const { createEngine } = await import('pikafish-js');
				const apple = isAppleWebKit();
				const stored = await this.loadStored();
				if (this.closed) throw new Error('Engine stopped');
				const build = (name: PikafishBuild) => ({
					js: BASE + 'w256-' + name + '.pikafish.js',
					wasm: BASE + 'w256-' + name + '.pikafish.wasm'
				});
				const builds = stored
					? { [stored.build]: { js: stored.js, wasm: stored.wasm } }
					: {
							'threads-simd': build('threads-simd'),
							'single-simd': build('single-simd'),
							'single-nosimd': build('single-nosimd')
						};
				const engine = await failWhenStalled(
					(alive) =>
						createEngine({
							build: stored ? stored.build : apple ? 'single-simd' : 'auto',
							builds,
							...(stored
								? { netData: stored.net, cacheNet: false, verifyNet: false }
								: {
										netUrl: BASE + 'pikafish-w256.nnue',
										netSha256: NET_SHA,
										verifyNet: typeof globalThis.crypto?.subtle !== 'undefined'
									}),
							workerFactory: () => new Worker(workerUrl, { type: 'classic' }),
							hashMB: apple ? 16 : 32,
							onNetProgress: (p) => {
								alive();
								if (stored) return;
								this.onStatus?.(
									p.loaded < p.total
										? { phase: 'download', loaded: p.loaded, total: p.total }
										: { phase: 'starting' }
								);
							}
						}).then((late) => {
							if (abandoned || this.closed) late.dispose();
							return late;
						}),
					STALL_MS,
					'Pikafish start stalled'
				);
				if (this.closed) throw new Error('Engine stopped');
				this.live = engine;
				this.backend = 'pikafish-wasm';
				this.onStatus?.({ phase: 'ready' });
			} catch (err) {
				if (this.closed) {
					for (const url of this.urls) URL.revokeObjectURL(url);
					this.urls = [];
					throw err;
				}
				// A stored file of the right size can still be damaged: check it fully and replace it once.
				const pack = this.pack;
				if (this.source === 'stored' && pack && !abandoned && !(await verifyStored(pack))) {
					abandoned = true;
					this.live?.dispose();
					this.live = null;
					await removeStored(pack);
					this.initPromise = null;
					return this.init();
				}
				abandoned = true;
				console.warn('Pikafish WASM unavailable, switching to built-in JS Xiangqi engine:', err);
				this.live?.dispose();
				this.live = null;
				this.activateFallback();
			}
		})();
		return this.initPromise;
	}

	private run(
		fen: string,
		limits: { depth?: number; movetime?: number },
		opts?: {
			onInfo?: (info: EngineInfo) => void;
			multiPV?: number;
			strong?: boolean;
		}
	): Promise<Analysis> {
		const job = this.queue.then(async () => {
			await this.init();
			if (this.fallback || !this.live) {
				const fb = this.activateFallback();
				if (opts?.strong) {
					return fb.analyzeStrong(fen, {
						depth: limits.depth,
						movetimeMs: limits.movetime,
						multiPV: opts.multiPV,
						onInfo: opts.onInfo
					});
				}
				return fb.analyze(fen, limits.depth ?? this.depth, opts?.onInfo, opts?.multiPV ?? 1);
			}
			return await withRecovery(
				() => this.searchLive(fen, limits, opts),
				() => this.restartLive(),
				(err) => this.onStatus?.(failure(err))
			);
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	private async searchLive(
		fen: string,
		limits: { depth?: number; movetime?: number },
		opts?: { onInfo?: (info: EngineInfo) => void; multiPV?: number; strong?: boolean }
	): Promise<Analysis> {
		const engine = this.live;
		if (!engine) throw new EngineDied('Pikafish worker is gone');
		const multiPV = Math.max(1, opts?.multiPV ?? 1);
		let alive = () => {};
		const infos: EngineInfo[] = [];
		// Options and analyze are inside the watched time: a dead worker can leave them hanging forever.
		const attempt = (async () => {
			// Every attempt sets its options on the current engine, so a restarted one keeps the kid's level.
			await engine.setOption('Skill Level', opts?.strong ? 20 : this.skill).catch(() => undefined);
			await engine.setOption('MultiPV', multiPV).catch(() => undefined);
			if (this.live !== engine) throw new EngineDied('Pikafish worker is gone');
			const handle = await engine.analyze({ fen, ...limits });
			// Handled from creation: disposing the engine rejects the updates stream after the result fails.
			const pumped = (async () => {
				for await (const info of handle.updates) {
					const parsed = toInfo(info);
					if (parsed.score || parsed.pv.length > 0) {
						infos.push(parsed);
						alive();
						opts?.onInfo?.(parsed);
					}
				}
			})().catch(() => undefined);
			const result = await handle.result;
			await pumped;
			return result;
		})();
		try {
			const result = await watchSearch(attempt, SILENCE_MS, (a) => (alive = a));
			const last = [...infos].reverse().find((i) => i.multipv === 1) ?? null;
			const best = result.bestmove && result.bestmove !== '(none)' ? result.bestmove : null;
			const lines = collectMultiPvLines(infos);
			const fallbackScore = last?.score ?? (result.lastInfo ? toScore(result.lastInfo) : null);
			return {
				bestMove: best,
				score: fallbackScore,
				pv: last?.pv ?? [],
				lines:
					lines.length > 0
						? lines
						: best
							? [{ multipv: 1, move: best, score: fallbackScore, pv: [best] }]
							: []
			};
		} catch (err) {
			if (isStopped(err)) throw err;
			throw err instanceof EngineDied ? err : new EngineDied(String(err));
		}
	}

	/** Drop the worker and start a fresh one from the stored files. */
	private async restartLive(): Promise<void> {
		this.live?.dispose();
		this.live = null;
		this.initPromise = null;
		await this.init();
		if (!this.live) throw new EngineDied('Pikafish did not restart');
	}

	async setDifficulty(level: number): Promise<void> {
		const l = getLevel(level);
		this.level = l.level;
		this.depth = l.depth;
		this.skill = l.skill;
		const job = this.queue.then(async () => {
			await this.init();
			if (this.fallback) {
				await this.fallback.setDifficulty(level);
			} else if (this.live) {
				await this.live.setOption('Skill Level', l.skill).catch(() => undefined);
			}
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	async bestMove(
		fen: string,
		movetimeMs = 800,
		onInfo?: (info: EngineInfo) => void
	): Promise<string | null> {
		const a = await this.run(fen, { depth: this.depth, movetime: movetimeMs }, { onInfo });
		return a.bestMove;
	}

	analyze(
		fen: string,
		depth: number,
		onInfo?: (info: EngineInfo) => void,
		multiPV = 1
	): Promise<Analysis> {
		return this.run(fen, { depth }, { onInfo, multiPV });
	}

	analyzeStrong(fen: string, opts: StrongAnalyzeOptions = {}): Promise<Analysis> {
		const depth = opts.depth ?? 14;
		const movetime = opts.movetimeMs ?? 1100;
		const multiPV = opts.multiPV ?? 1;
		return this.run(fen, { depth, movetime }, { onInfo: opts.onInfo, multiPV, strong: true });
	}

	stop(): void {
		this.live?.stop();
		this.fallback?.stop();
	}

	terminate(): void {
		this.closed = true;
		for (const url of this.urls) URL.revokeObjectURL(url);
		this.urls = [];
		this.live?.dispose();
		this.live = null;
		this.fallback?.terminate();
		this.fallback = null;
		this.initPromise = null;
	}
}
