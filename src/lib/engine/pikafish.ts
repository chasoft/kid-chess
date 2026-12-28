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

const BASE = '/engines/pikafish/';

export type LoadProgress = (fraction: number) => void;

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

/** Pikafish with the L1=256 net (~12.6 MB), served same-origin and cached by the library. */
export class PikafishController implements EngineController {
	private engine: Promise<PikafishEngine> | null = null;
	private live: PikafishEngine | null = null;
	private depth = 8;
	private skill = 20;
	private queue: Promise<unknown> = Promise.resolve();

	constructor(private onProgress?: LoadProgress) {}

	init(): Promise<void> {
		this.engine ??= (async () => {
			const { createEngine } = await import('pikafish-js');
			const build = (name: string) => ({
				js: BASE + 'w256-' + name + '.pikafish.js',
				wasm: BASE + 'w256-' + name + '.pikafish.wasm'
			});
			const engine = await createEngine({
				build: 'auto',
				builds: {
					'threads-simd': build('threads-simd'),
					'single-simd': build('single-simd'),
					'single-nosimd': build('single-nosimd')
				},
				netUrl: BASE + 'pikafish-w256.nnue',
				netSha256: '316da3939d66edacc730a313a1bdddb0619ad1b8158b1dc5bd8244af335c552b',
				workerFactory: () => new Worker(workerUrl, { type: 'classic' }),
				hashMB: 32,
				onNetProgress: (p) => {
					if (p.total > 0) this.onProgress?.(Math.min(1, p.loaded / p.total));
				}
			});
			this.live = engine;
			this.onProgress?.(1);
			return engine;
		})();
		return this.engine.then(() => undefined);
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
			const engine = this.live!;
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
			} finally {
				if (multiPV !== 1) {
					await engine.setOption('MultiPV', 1).catch(() => undefined);
				}
				if (strong) {
					await engine.setOption('Skill Level', this.skill).catch(() => undefined);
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
			await this.live!.setOption('Skill Level', l.skill).catch(() => undefined);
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
	}

	terminate(): void {
		this.live?.dispose();
		this.live = null;
		this.engine = null;
	}
}
