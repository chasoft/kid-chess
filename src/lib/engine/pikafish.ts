import type { PikafishEngine, AnalysisInfo } from 'pikafish-js';
import workerUrl from 'pikafish-js/engine.worker.js?url';
import { getLevel } from './levels.js';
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
const BOOT_TIMEOUT_MS = 15000;

export type LoadProgress = (fraction: number) => void;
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

/**
 * Detect Safari / Apple WebKit (including iPadOS Safari, which reports Macintosh + touch points).
 * On iPadOS Safari, Pikafish's `threads-simd` build reserves 1 GB of shared WASM memory and
 * spawns nested pthread workers that frequently fail or OOM. Preferring `single-simd` (512 MB max,
 * zero nested workers) with smaller hash keeps Pikafish fast and stable on iPad.
 */
export function isAppleWebKit(): boolean {
	if (typeof navigator === 'undefined') return false;
	const ua = navigator.userAgent ?? '';
	const isIOS =
		/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
	const isSafari = /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(ua);
	return isIOS || isSafari;
}

function canUseSharedWasm(): boolean {
	return (
		typeof WebAssembly === 'object' &&
		globalThis.crossOriginIsolated === true &&
		typeof SharedArrayBuffer !== 'undefined'
	);
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		const timer = setTimeout(() => reject(new Error(label)), ms);
		promise.then(
			(val) => {
				clearTimeout(timer);
				resolve(val);
			},
			(err) => {
				clearTimeout(timer);
				reject(err instanceof Error ? err : new Error(String(err)));
			}
		);
	});
}

/**
 * Pikafish with the L1=256 net (~12.6 MB), served same-origin and cached by the library.
 * Automatically falls back to the built-in JS Xiangqi engine if WASM cannot boot
 * (e.g. non-cross-origin-isolated HTTP context, WebKit OOM, or worker load timeout).
 */
export class PikafishController implements EngineController {
	private initPromise: Promise<void> | null = null;
	private live: PikafishEngine | null = null;
	private fallback: XiangqiFallbackEngine | null = null;
	private depth = 8;
	private skill = 20;
	private level = 4;
	private queue: Promise<unknown> = Promise.resolve();
	backend: XiangqiBackend = 'pikafish-wasm';

	constructor(private onProgress?: LoadProgress) {}

	private activateFallback(): XiangqiFallbackEngine {
		if (!this.fallback) {
			this.fallback = new XiangqiFallbackEngine();
			void this.fallback.setDifficulty(this.level);
		}
		this.backend = 'js-fallback';
		this.onProgress?.(1);
		return this.fallback;
	}

	init(): Promise<void> {
		this.initPromise ??= (async () => {
			if (!canUseSharedWasm()) {
				this.activateFallback();
				return;
			}
			try {
				const { createEngine } = await import('pikafish-js');
				const build = (name: string) => ({
					js: BASE + 'w256-' + name + '.pikafish.js',
					wasm: BASE + 'w256-' + name + '.pikafish.wasm'
				});
				const apple = isAppleWebKit();
				const hasCryptoSubtle = typeof globalThis.crypto?.subtle !== 'undefined';
				const engine = await withTimeout(
					createEngine({
						build: apple ? 'single-simd' : 'auto',
						builds: {
							'threads-simd': build('threads-simd'),
							'single-simd': build('single-simd'),
							'single-nosimd': build('single-nosimd')
						},
						netUrl: BASE + 'pikafish-w256.nnue',
						netSha256: '316da3939d66edacc730a313a1bdddb0619ad1b8158b1dc5bd8244af335c552b',
						verifyNet: hasCryptoSubtle,
						workerFactory: () => new Worker(workerUrl, { type: 'classic' }),
						hashMB: apple ? 16 : 32,
						onNetProgress: (p) => {
							if (p.total > 0) this.onProgress?.(Math.min(1, p.loaded / p.total));
						}
					}),
					BOOT_TIMEOUT_MS,
					'Pikafish boot timed out'
				);
				this.live = engine;
				this.backend = 'pikafish-wasm';
				this.onProgress?.(1);
			} catch (err) {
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
			const engine = this.live;
			const multiPV = Math.max(1, opts?.multiPV ?? 1);
			const strong = opts?.strong ?? false;
			if (strong) {
				await engine.setOption('Skill Level', 20).catch(() => undefined);
			}
			if (multiPV !== 1) {
				await engine.setOption('MultiPV', multiPV).catch(() => undefined);
			}
			try {
				const handle = await engine.analyze({ fen, ...limits });
				const infos: EngineInfo[] = [];
				const pump = (async () => {
					for await (const info of handle.updates) {
						const parsed = toInfo(info);
						if (parsed.score || parsed.pv.length > 0) {
							infos.push(parsed);
							opts?.onInfo?.(parsed);
						}
					}
				})();
				const result = await handle.result;
				await pump.catch(() => undefined);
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
				console.warn('Pikafish search failed, falling back to JS Xiangqi engine:', err);
				this.live?.dispose();
				this.live = null;
				const fb = this.activateFallback();
				return fb.analyze(fen, limits.depth ?? this.depth, opts?.onInfo, opts?.multiPV ?? 1);
			} finally {
				if (this.live) {
					if (multiPV !== 1) {
						await this.live.setOption('MultiPV', 1).catch(() => undefined);
					}
					if (strong) {
						await this.live.setOption('Skill Level', this.skill).catch(() => undefined);
					}
				}
			}
		});
		this.queue = job.catch(() => undefined);
		return job;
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
		this.live?.dispose();
		this.live = null;
		this.fallback?.terminate();
		this.fallback = null;
		this.initPromise = null;
	}
}
