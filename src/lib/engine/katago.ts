import { GoGame, fromGtp, parseGoFen } from '#lib/game/go.js';
import { failure, type StatusListener } from './status.js';
import { isAppleWebKit } from './platform.js';
import { katagoPack } from './packs.js';
import { engineRoot, ensureStored } from './store.js';
import { memoryUrl } from './blob-url.js';
import type { Analysis, EngineController, Score, StrongAnalyzeOptions } from './types.js';

const BASE = '/engines/go/';

/** Kid levels: visits, and a temperature that spreads weak play over the top moves. */
export const KATAGO_LEVELS: Record<
	number,
	{ visits: number; temperature: number; timeMs: number }
> = {
	1: { visits: 2, temperature: 2.5, timeMs: 1500 },
	2: { visits: 6, temperature: 1.6, timeMs: 2000 },
	3: { visits: 20, temperature: 1.0, timeMs: 2500 },
	4: { visits: 60, temperature: 0.5, timeMs: 3000 },
	5: { visits: 160, temperature: 0.2, timeMs: 4000 },
	6: { visits: 400, temperature: 0, timeMs: 6000 }
};

interface MoveInfo {
	move: string;
	visits: number;
}

interface QueryResult {
	moveInfos?: MoveInfo[];
	rootInfo?: { scoreLead?: number; winrate?: number; visits?: number };
	ownership?: number[];
}

function relaxedSimd(): boolean {
	try {
		return WebAssembly.validate(
			Uint8Array.of(
				0,
				97,
				115,
				109,
				1,
				0,
				0,
				0,
				1,
				5,
				1,
				96,
				0,
				1,
				123,
				3,
				2,
				1,
				0,
				10,
				19,
				1,
				17,
				0,
				65,
				0,
				253,
				15,
				65,
				0,
				253,
				15,
				65,
				0,
				253,
				15,
				253,
				133,
				2,
				11
			)
		);
	} catch {
		return false;
	}
}

/** Pick a move: the most visited, or a temperature sample over the candidates for weak levels. */
export function pickMove(
	infos: MoveInfo[],
	temperature: number,
	random = Math.random
): string | null {
	if (!infos.length) return null;
	const sorted = [...infos].sort((a, b) => b.visits - a.visits).slice(0, 8);
	if (temperature <= 0 || sorted.length === 1) return sorted[0].move;
	const weights = sorted.map((m) => Math.pow(Math.max(1, m.visits), 1 / temperature));
	let r = random() * weights.reduce((a, b) => a + b, 0);
	for (let i = 0; i < sorted.length; i++) {
		r -= weights[i];
		if (r <= 0) return sorted[i].move;
	}
	return sorted[0].move;
}

/** KataGo for Cờ Vây, run in its own worker and downloaded on demand. */
export class KatagoEngine implements EngineController {
	private worker: Worker | null = null;
	private closed = false;
	private initPromise: Promise<void> | null = null;
	private urls: string[] = [];
	private pending = new Map<
		string,
		{ resolve: (r: QueryResult) => void; reject: (e: Error) => void }
	>();
	private seq = 0;
	private level = KATAGO_LEVELS[3];
	private queue: Promise<unknown> = Promise.resolve();
	source: 'stored' | 'network' = 'network';
	pack = katagoPack();

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		if (this.closed) return Promise.reject(new Error('Engine stopped'));
		this.initPromise ??= this.start();
		return this.initPromise;
	}

	private async files(): Promise<{ js: string; wasm: string; model: string }> {
		const names = {
			js: 'katago.mjs',
			wasm: relaxedSimd() ? 'katago-relaxed.wasm' : 'katago.wasm',
			model: 'model.bin.gz'
		};
		const net = { js: BASE + names.js, wasm: BASE + names.wasm, model: BASE + names.model };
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
			const url = async (
				name: string,
				type: 'text/javascript' | 'application/wasm' | 'application/gzip'
			) => {
				const file = byName.get(name);
				if (!file) throw new Error('missing ' + name);
				const u = await memoryUrl(file, type);
				this.urls.push(u);
				return u;
			};
			return {
				js: await url(names.js, 'text/javascript'),
				wasm: await url(names.wasm, 'application/wasm'),
				model: await url(names.model, 'application/gzip')
			};
		} catch (err) {
			if ((err as { reason?: string }).reason !== 'unavailable') throw err;
			return net;
		}
	}

	private async start(): Promise<void> {
		this.onStatus?.({ phase: 'starting' });
		try {
			const f = await this.files();
			if (this.closed) {
				this.terminate();
				throw new Error('Engine stopped');
			}
			const worker = new Worker(new URL('./katago-worker.ts', import.meta.url), { type: 'module' });
			this.worker = worker;
			await new Promise<void>((resolve, reject) => {
				const timer = setTimeout(() => reject(new Error('no answer within 60s')), 60000);
				worker.onmessage = (e: MessageEvent<{ type: string; error?: string }>) => {
					if (e.data.type === 'ready') {
						clearTimeout(timer);
						resolve();
					} else if (e.data.type === 'error') {
						clearTimeout(timer);
						reject(new Error(e.data.error ?? 'KataGo failed'));
					}
				};
				worker.onerror = (e) => {
					clearTimeout(timer);
					reject(new Error(e.message || 'KataGo worker failed'));
				};
				worker.postMessage({ type: 'init', ...f, apple: isAppleWebKit() });
			});
			worker.onmessage = (
				e: MessageEvent<{ type: string; id?: string; result?: QueryResult; error?: string }>
			) => {
				const d = e.data;
				const p = d.id ? this.pending.get(d.id) : undefined;
				if (!p || !d.id) return;
				this.pending.delete(d.id);
				if (d.type === 'result' && d.result) p.resolve(d.result);
				else p.reject(new Error(d.error ?? 'KataGo query failed'));
			};
			this.onStatus?.({ phase: 'ready' });
		} catch (err) {
			this.worker?.terminate();
			this.worker = null;
			for (const u of this.urls) URL.revokeObjectURL(u);
			this.urls = [];
			const error = err instanceof Error ? err : new Error(String(err));
			console.error('KATAGO', this.source, error.stack);
			this.onStatus?.(failure(error));
			throw error;
		}
	}

	private query(
		fen: string,
		visits: number,
		timeMs: number,
		ownership: boolean
	): Promise<QueryResult> {
		const job = this.queue.then(async () => {
			await this.init();
			const { size, moves } = parseGoFen(fen);
			const game = new GoGame(size);
			for (const m of moves) game.play(m);
			const id = 'q' + ++this.seq;
			const query = {
				id,
				moves: game.katagoMoves(),
				rules: {
					scoring: 'AREA',
					tax: 'NONE',
					suicide: false,
					ko: 'POSITIONAL',
					whiteHandicapBonus: '0'
				},
				komi: 7.5,
				boardXSize: size,
				boardYSize: size,
				analyzeTurns: [game.katagoMoves().length],
				maxVisits: visits,
				overrideSettings: { maxTime: timeMs / 1000 },
				includeOwnership: ownership
			};
			// rules object typo guard below
			return await new Promise<QueryResult>((resolve, reject) => {
				this.pending.set(id, { resolve, reject });
				this.worker!.postMessage({ type: 'query', id, query });
			});
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	private toSquare(fen: string, move: string | null): string | null {
		if (!move) return null;
		return fromGtp(move, parseGoFen(fen).size);
	}

	private analysis(fen: string, r: QueryResult, temperature: number): Analysis {
		const move = this.toSquare(fen, pickMove(r.moveInfos ?? [], temperature));
		const lead = r.rootInfo?.scoreLead;
		const turn = (() => {
			const { size, moves } = parseGoFen(fen);
			const g = new GoGame(size);
			for (const m of moves) g.play(m);
			return g.turn();
		})();
		// scoreLead is from Black's view; engine scores are from the side to move.
		const score: Score | null =
			lead === undefined
				? null
				: { type: 'cp', value: Math.round(lead * 100) * (turn === 'w' ? 1 : -1) };
		return { bestMove: move, score, pv: move ? [move] : [], lines: [] };
	}

	setDifficulty(level: number): Promise<void> {
		this.level = KATAGO_LEVELS[Math.min(6, Math.max(1, Math.round(level)))];
		return Promise.resolve();
	}

	async bestMove(fen: string): Promise<string | null> {
		const l = this.level;
		const r = await this.query(fen, l.visits, l.timeMs, false);
		return this.toSquare(fen, pickMove(r.moveInfos ?? [], l.temperature));
	}

	async analyze(fen: string): Promise<Analysis> {
		const l = this.level;
		return this.analysis(fen, await this.query(fen, l.visits, l.timeMs, false), 0);
	}

	async analyzeStrong(fen: string, opts: StrongAnalyzeOptions = {}): Promise<Analysis> {
		const l = KATAGO_LEVELS[6];
		return this.analysis(
			fen,
			await this.query(fen, l.visits, opts.movetimeMs ?? l.timeMs, false),
			0
		);
	}

	/** KataGo ownership for the final position, +1 Black, -1 White, row-major from the top. */
	async ownership(fen: string): Promise<{ ownership: number[]; scoreLead: number | null }> {
		const r = await this.query(fen, 200, 6000, true);
		return { ownership: r.ownership ?? [], scoreLead: r.rootInfo?.scoreLead ?? null };
	}

	stop(): void {}

	terminate(): void {
		this.closed = true;
		for (const p of this.pending.values()) p.reject(new Error('Engine stopped'));
		this.pending.clear();
		this.worker?.terminate();
		this.worker = null;
		this.initPromise = null;
		for (const u of this.urls) URL.revokeObjectURL(u);
		this.urls = [];
	}
}
