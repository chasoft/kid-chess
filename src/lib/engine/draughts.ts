import type { StatusListener } from './status.js';
import type { Analysis, EngineController, EngineInfo, StrongAnalyzeOptions } from './types.js';
import { CHECKERS_LEVELS } from './draughts-search.js';
import { MarcherClient, MARCHER_LEVELS } from './marcher.js';

interface Reply {
	id: number;
	result?: {
		bestMove: string | null;
		score: number;
		pv: string[];
		lines: { move: string; score: number }[];
	};
	error?: string;
}

/**
 * Checkers engine, run in Web Workers. 8×8 English uses Marcher (MIT, NNUE); 10×10 International
 * and any MultiPV request (human-style pick) use rapid-draughts rules with our alpha-beta search.
 */
export class DraughtsEngine implements EngineController {
	private worker: Worker | null = null;
	private closed = false;
	private seq = 0;
	private level = 3;
	private marcher: MarcherClient | null = null;
	private pending = new Map<number, { resolve: (r: Reply) => void; reject: (e: Error) => void }>();
	source: 'stored' | 'network' = 'network';

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		if (this.closed) return Promise.reject(new Error('Engine stopped'));
		if (!this.worker) {
			this.onStatus?.({ phase: 'starting' });
			this.worker = new Worker(new URL('./draughts-worker.ts', import.meta.url), {
				type: 'module'
			});
			this.worker.onmessage = (event: MessageEvent<Reply>) => {
				const p = this.pending.get(event.data.id);
				if (!p) return;
				this.pending.delete(event.data.id);
				p.resolve(event.data);
			};
			this.worker.onerror = () => {
				for (const p of this.pending.values()) p.reject(new Error('Checkers engine failed'));
				this.pending.clear();
			};
			this.onStatus?.({ phase: 'ready' });
		}
		return Promise.resolve();
	}

	setDifficulty(level: number): Promise<void> {
		this.level = Math.min(6, Math.max(1, Math.round(level)));
		return Promise.resolve();
	}

	private async run(fen: string, depth: number, timeMs: number, multiPV: number) {
		await this.init();
		const id = ++this.seq;
		const reply = await new Promise<Reply>((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			this.worker!.postMessage({ id, fen, depth, timeMs, multiPV });
		});
		if (reply.error || !reply.result) throw new Error(reply.error ?? 'no result');
		return reply.result;
	}

	private english(fen: string): boolean {
		return !fen.startsWith('10');
	}

	async bestMove(fen: string): Promise<string | null> {
		if (this.english(fen)) {
			await this.init();
			this.marcher ??= new MarcherClient();
			const l = MARCHER_LEVELS[this.level];
			return (await this.marcher.bestMove(fen, l.depth, l.time)).move;
		}
		const l = CHECKERS_LEVELS[this.level];
		return (await this.run(fen, l.depth, l.timeMs, 1)).bestMove;
	}

	private toAnalysis(r: NonNullable<Reply['result']>): Analysis {
		const score = { type: 'cp' as const, value: r.score };
		return {
			bestMove: r.bestMove,
			score,
			pv: r.pv,
			lines: r.lines.map((l, i) => ({
				multipv: i + 1,
				move: l.move,
				score: { type: 'cp' as const, value: l.score },
				pv: [l.move]
			}))
		};
	}

	async analyze(fen: string, depth: number, _onInfo?: (info: EngineInfo) => void, multiPV = 1) {
		if (this.english(fen) && multiPV <= 1) return this.marcherAnalysis(fen, depth, 1500);
		return this.toAnalysis(await this.run(fen, depth, 1500, multiPV));
	}

	async analyzeStrong(fen: string, opts: StrongAnalyzeOptions = {}): Promise<Analysis> {
		if (this.english(fen) && (opts.multiPV ?? 1) <= 1)
			return this.marcherAnalysis(fen, Math.max(opts.depth ?? 8, 8), opts.movetimeMs ?? 1500);
		return this.toAnalysis(
			await this.run(fen, opts.depth ?? 8, opts.movetimeMs ?? 1500, opts.multiPV ?? 1)
		);
	}

	private async marcherAnalysis(fen: string, depth: number, timeMs: number): Promise<Analysis> {
		await this.init();
		this.marcher ??= new MarcherClient();
		const r = await this.marcher.bestMove(fen, depth, timeMs / 1000);
		return this.toAnalysis({
			bestMove: r.move,
			score: r.score,
			pv: r.move ? [r.move] : [],
			lines: r.move ? [{ move: r.move, score: r.score }] : []
		});
	}

	stop(): void {
		// A search ends by itself within its time budget; drop answers nobody waits for.
		for (const p of this.pending.values()) p.reject(new Error('Engine stopped'));
		this.pending.clear();
	}

	terminate(): void {
		this.closed = true;
		this.stop();
		this.worker?.terminate();
		this.worker = null;
		this.marcher?.terminate();
		this.marcher = null;
	}
}
