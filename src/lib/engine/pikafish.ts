import type { PikafishEngine, AnalysisInfo } from 'pikafish-js';
import workerUrl from 'pikafish-js/engine.worker.js?url';
import { getLevel } from './levels.js';
import type { Analysis, EngineController, EngineInfo, Score } from './types.js';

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
	private queue: Promise<unknown> = Promise.resolve();

	constructor(private onProgress?: LoadProgress) {}

	init(): Promise<void> {
		this.engine ??= (async () => {
			const { createEngine } = await import('pikafish-js');
			const build = (name: string) => ({
				js: `${BASE}w256-${name}.pikafish.js`,
				wasm: `${BASE}w256-${name}.pikafish.wasm`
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
		onInfo?: (info: EngineInfo) => void
	): Promise<Analysis> {
		const job = this.queue.then(async () => {
			await this.init();
			const engine = this.live!;
			const handle = await engine.analyze({ fen, ...limits });
			const infos: EngineInfo[] = [];
			const pump = (async () => {
				for await (const info of handle.updates) {
					const parsed = toInfo(info);
					if (parsed.score) {
						infos.push(parsed);
						onInfo?.(parsed);
					}
				}
			})();
			const result = await handle.result;
			await pump.catch(() => undefined);
			const last = [...infos].reverse().find((i) => i.multipv === 1) ?? null;
			const best = result.bestmove && result.bestmove !== '(none)' ? result.bestmove : null;
			return {
				bestMove: best,
				score: last?.score ?? (result.lastInfo ? toScore(result.lastInfo) : null),
				pv: last?.pv ?? [],
				lines: best ? [{ move: best, score: last?.score ?? null }] : []
			};
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	async setDifficulty(level: number): Promise<void> {
		await this.init();
		const l = getLevel(level);
		this.depth = l.depth;
		await this.live!.setOption('Skill Level', l.skill).catch(() => undefined);
	}

	async bestMove(fen: string, movetimeMs = 800): Promise<string | null> {
		const a = await this.run(fen, { depth: this.depth, movetime: movetimeMs });
		return a.bestMove;
	}

	analyze(fen: string, depth: number, onInfo?: (info: EngineInfo) => void): Promise<Analysis> {
		return this.run(fen, { depth }, onInfo);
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
