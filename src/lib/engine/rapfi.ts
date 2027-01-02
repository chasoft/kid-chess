import { gomokuCoords, gomokuSquare, GOMOKU_SIZE } from '#lib/game/gomoku.js';
import type { Side } from '#lib/game/types.js';
import { EngineDied, SILENCE_MS, watchSearch, withRecovery } from './recovery.js';
import { failure, type StatusListener } from './status.js';
import { rapfiPack, rapfiSimd, type Pack } from './packs.js';
import { RAPFI_HOST_SOURCE } from './rapfi-host.js';
import { engineRoot, ensureStored } from './store.js';
import { memoryUrl } from './blob-url.js';
import type { Analysis, EngineController, EngineInfo } from './types.js';

const BASE = '/engines/gomoku/';

/** Bot strength per level: node cap (0 = none), search depth cap and time per move. */
export const RAPFI_LEVELS: Record<number, { nodes: number; depth: number; timeMs: number }> = {
	1: { nodes: 60, depth: 2, timeMs: 300 },
	2: { nodes: 400, depth: 4, timeMs: 400 },
	3: { nodes: 3000, depth: 6, timeMs: 600 },
	4: { nodes: 20000, depth: 10, timeMs: 900 },
	5: { nodes: 120000, depth: 20, timeMs: 1300 },
	6: { nodes: 0, depth: 64, timeMs: 2000 }
};

let hostUrl: string | null = null;

/** Our square (file a-o, rank 0 at the bottom) to Piskvork "x,y" (y counted from the top). */
export function toPiskvork(square: string): string | null {
	const c = gomokuCoords(square);
	return c ? c.file + ',' + (GOMOKU_SIZE - 1 - c.rank) : null;
}

export function fromPiskvork(text: string): string | null {
	const m = /^(\d+),(\d+)$/.exec(text.trim());
	if (!m) return null;
	const x = Number(m[1]);
	const y = Number(m[2]);
	if (x >= GOMOKU_SIZE || y >= GOMOKU_SIZE) return null;
	return gomokuSquare(x, GOMOKU_SIZE - 1 - y);
}

/**
 * BOARD block for a Gomoku fen ("h7 h8 w"): stones in play order, 1 = the side to move
 * (the engine), 2 = the other side.
 */
export function boardCommand(fen: string): string[] {
	const parts = fen.trim().split(/\s+/).filter(Boolean);
	const side = parts.pop() as Side;
	const lines = ['BOARD'];
	parts.forEach((sq, i) => {
		const stone: Side = i % 2 === 0 ? 'w' : 'b';
		lines.push(toPiskvork(sq) + ',' + (stone === side ? 1 : 2));
	});
	lines.push('DONE');
	return lines;
}

interface Files {
	js: string;
	wasm: string;
	config: string;
	model: string;
	net: string;
	unxz: string;
}

/** Rapfi for Cờ ca rô, single-threaded, run in its own worker. */
export class RapfiEngine implements EngineController {
	private worker: Worker | null = null;
	private closed = false;
	private initPromise: Promise<void> | null = null;
	private urls: string[] = [];
	private listeners = new Set<(line: string) => void>();
	private queue: Promise<unknown> = Promise.resolve();
	private current: { reject: (err: Error) => void } | null = null;
	private level = RAPFI_LEVELS[3];
	source: 'stored' | 'network' = 'network';
	pack: Pack = rapfiPack();

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		if (this.closed) return Promise.reject(new Error('Engine stopped'));
		this.initPromise ??= this.start();
		return this.initPromise;
	}

	private async files(): Promise<Files> {
		const simd = rapfiSimd();
		const names = {
			js: simd ? 'rapfi.js' : 'rapfi-nosimd.js',
			wasm: simd ? 'rapfi.wasm' : 'rapfi-nosimd.wasm',
			config: 'config.data',
			model: 'model210901.data',
			net: 'freestyle.net.data',
			unxz: 'unxz.wasm'
		};
		const net = Object.fromEntries(
			Object.entries(names).map(([k, n]) => [k, BASE + n])
		) as unknown as Files;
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
			const out = {} as Files;
			for (const [k, n] of Object.entries(names)) {
				const file = byName.get(n);
				if (!file) throw new Error('missing ' + n);
				const url = await memoryUrl(
					file,
					n.endsWith('.js') ? 'text/javascript' : 'application/wasm'
				);
				this.urls.push(url);
				(out as unknown as Record<string, string>)[k] = url;
			}
			return out;
		} catch (err) {
			if ((err as { reason?: string }).reason !== 'unavailable') throw err;
			return net;
		}
	}

	private async start(): Promise<void> {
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
			hostUrl ??= URL.createObjectURL(new Blob([RAPFI_HOST_SOURCE], { type: 'text/javascript' }));
			worker = new Worker(hostUrl);
			this.worker = worker;
			const w = worker;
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
						reject(new Error(d.error ?? d.message ?? 'engine worker failed'));
					} else if (d.type === 'stderr' && d.line !== undefined) {
						stderr.push(d.line);
						if (stderr.length > 3) stderr.shift();
					}
				};
				w.onerror = (e) => {
					clearTimeout(timer);
					reject(new Error(e.message || 'engine worker failed to load'));
				};
				w.postMessage({
					type: 'init',
					jsUrl: f.js,
					wasmUrl: f.wasm,
					configUrl: f.config,
					modelUrl: f.model,
					netUrl: f.net,
					unxzUrl: f.unxz
				});
			});
			w.onmessage = (e: MessageEvent<{ type: string; line?: string; error?: string }>) => {
				if (e.data.line !== undefined && e.data.type !== 'stderr') {
					for (const fn of this.listeners) fn(e.data.line);
				} else if (e.data.type === 'error') {
					this.current?.reject(new Error(e.data.error ?? 'Cờ ca rô engine failed'));
				}
			};
			this.send('START 15');
			this.send('INFO RULE 0');
			this.send('INFO THREAD_NUM 1');
			this.send('INFO MAX_MEMORY 67108864');
			this.onStatus?.({ phase: 'ready' });
		} catch (err) {
			worker?.terminate();
			this.worker = null;
			const why = err instanceof Error ? err.message : String(err);
			const extra = stderr.length ? ' (' + stderr.join(' | ') + ')' : '';
			const where = this.source === 'stored' ? 'saved files' : 'network files';
			const error = new Error(
				'Cờ ca rô engine failed while ' + step + ', ' + where + ': ' + why + extra
			);
			this.onStatus?.(failure(error));
			throw error;
		}
	}

	private send(command: string): void {
		this.worker?.postMessage({ type: 'command', command });
	}

	private search(fen: string): Promise<string | null> {
		const job = this.queue.then(async () => {
			await this.init();
			return await withRecovery(
				() => this.searchOnce(fen),
				() => this.restart(),
				(err) => this.onStatus?.(failure(err))
			);
		});
		this.queue = job.catch(() => undefined);
		return job;
	}

	private async searchOnce(fen: string): Promise<string | null> {
		await this.init();
		const worker = this.worker;
		if (!worker) throw new EngineDied('Cờ ca rô engine worker is gone');
		let alive = () => {};
		let die: (e: Error) => void = () => {};
		const run = new Promise<string | null>((resolve, reject) => {
			this.current = { reject };
			const onLine = (line: string) => {
				alive();
				const move = fromPiskvork(line);
				if (move) {
					this.listeners.delete(onLine);
					this.current = null;
					resolve(move);
				}
			};
			this.listeners.add(onLine);
			worker.onerror = () => {
				this.listeners.delete(onLine);
				die(new Error('Cờ ca rô engine worker failed'));
			};
			const l = this.level;
			this.send('INFO TIMEOUT_TURN ' + l.timeMs);
			this.send('INFO MAX_DEPTH ' + l.depth);
			this.send('INFO MAX_NODE ' + l.nodes);
			const parts = fen.trim().split(/\s+/).filter(Boolean);
			if (parts.length <= 1) this.send('BEGIN');
			else this.send(boardCommand(fen).join('\n'));
		});
		try {
			return await watchSearch(run, Math.max(SILENCE_MS, this.level.timeMs + 5000), (a, d) => {
				alive = a;
				die = d;
			});
		} catch (err) {
			this.current = null;
			throw err;
		}
	}

	private async restart(): Promise<void> {
		this.drop();
		await this.init();
	}

	setDifficulty(level: number): Promise<void> {
		this.level = RAPFI_LEVELS[Math.min(6, Math.max(1, Math.round(level)))];
		return Promise.resolve();
	}

	async bestMove(fen: string): Promise<string | null> {
		return await this.search(fen);
	}

	async analyze(fen: string): Promise<Analysis> {
		const bestMove = await this.search(fen);
		return { bestMove, score: null, pv: bestMove ? [bestMove] : [], lines: [] };
	}

	analyzeStrong(fen: string): Promise<Analysis> {
		const saved = this.level;
		this.level = RAPFI_LEVELS[6];
		return this.analyze(fen).finally(() => (this.level = saved));
	}

	stop(): void {
		if (!this.current) return;
		this.send('STOP');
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

export type { EngineInfo };
