import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineDied, watchSearch, withRecovery } from './recovery.js';

describe('engine recovery', () => {
	it('restarts once and repeats the search when the worker dies', async () => {
		const search = vi
			.fn<() => Promise<string>>()
			.mockRejectedValueOnce(new EngineDied('crash'))
			.mockResolvedValueOnce('e2e4');
		const restart = vi.fn(() => Promise.resolve());
		const onFail = vi.fn();
		await expect(withRecovery(search, restart, onFail)).resolves.toBe('e2e4');
		expect(restart).toHaveBeenCalledTimes(1);
		expect(search).toHaveBeenCalledTimes(2);
		expect(onFail).not.toHaveBeenCalled();
	});

	it('reports the failure when the restart does not help', async () => {
		const search = vi.fn<() => Promise<string>>().mockRejectedValue(new EngineDied('crash'));
		const restart = vi.fn(() => Promise.resolve());
		const onFail = vi.fn();
		await expect(withRecovery(search, restart, onFail)).rejects.toBeInstanceOf(EngineDied);
		expect(restart).toHaveBeenCalledTimes(1);
		expect(onFail).toHaveBeenCalledTimes(1);
	});

	it('does not restart when the search was stopped', async () => {
		const search = vi.fn<() => Promise<string>>().mockRejectedValue(new Error('Engine stopped'));
		const restart = vi.fn(() => Promise.resolve());
		await expect(withRecovery(search, restart, vi.fn())).rejects.toThrow('stopped');
		expect(restart).not.toHaveBeenCalled();
	});

	it('treats silence during a search as a dead engine', async () => {
		vi.useFakeTimers();
		const hung = watchSearch(new Promise<string>(() => undefined), 1000, () => undefined);
		const failed = expect(hung).rejects.toBeInstanceOf(EngineDied);
		await vi.advanceTimersByTimeAsync(1000);
		await failed;
		vi.useRealTimers();
	});

	it('lets a search that keeps answering finish', async () => {
		vi.useFakeTimers();
		let alive = () => {};
		let done!: (v: string) => void;
		const run = watchSearch(new Promise<string>((r) => (done = r)), 1000, (a) => (alive = a));
		for (let i = 0; i < 4; i++) {
			await vi.advanceTimersByTimeAsync(800);
			alive();
		}
		done('e2e4');
		await expect(run).resolves.toBe('e2e4');
		vi.useRealTimers();
	});
});

// A Stockfish stand-in: answers the handshake, records options, and dies on the first "go".
class OptionWorker {
	static workers: OptionWorker[] = [];
	onmessage: ((e: { data: string }) => void) | null = null;
	onerror: (() => void) | null = null;
	messages: string[] = [];
	constructor() {
		OptionWorker.workers.push(this);
	}
	postMessage(msg: string) {
		this.messages.push(msg);
		queueMicrotask(() => {
			if (msg === 'uci') this.onmessage?.({ data: 'uciok' });
			else if (msg === 'isready') this.onmessage?.({ data: 'readyok' });
			else if (msg.startsWith('go')) {
				if (OptionWorker.workers[0] === this) this.onerror?.();
				else this.onmessage?.({ data: 'bestmove e2e4' });
			}
		});
	}
	terminate() {}
}

// A Pikafish stand-in with the same behaviour.
const pika = vi.hoisted(() => ({
	engines: [] as { options: [string, unknown][]; dead: boolean }[]
}));
vi.mock('pikafish-js', () => ({
	createEngine: () => {
		const self = { options: [] as [string, unknown][], dead: pika.engines.length === 0 };
		pika.engines.push(self);
		const engine = {
			setOption: (name: string, value: unknown) => {
				self.options.push([name, value]);
				return Promise.resolve();
			},
			analyze: () => {
				if (self.dead) throw new Error('worker died');
				return {
					updates: (async function* () {})(),
					result: Promise.resolve({ bestmove: 'h2e2' })
				};
			},
			dispose: () => undefined
		};
		return Promise.resolve(engine);
	}
}));

describe('options after a restart', () => {
	beforeEach(() => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		vi.stubGlobal('crossOriginIsolated', true);
		vi.stubGlobal('fetch', () => Promise.resolve(new Response(new Uint8Array(1000))));
		vi.stubGlobal('navigator', {
			userAgent:
				'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
			maxTouchPoints: 5
		});
	});
	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('chess: the restarted Stockfish gets the kid Skill Level and MultiPV before its search', async () => {
		OptionWorker.workers = [];
		vi.stubGlobal('Worker', OptionWorker);
		const { StockfishEngine } = await import('./stockfish.js');
		const engine = new StockfishEngine();
		await engine.setDifficulty(1);
		const analysis = await engine.analyze(
			'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
			1,
			undefined,
			3
		);
		expect(analysis.bestMove).toBe('e2e4');
		expect(OptionWorker.workers).toHaveLength(2);
		const retry = OptionWorker.workers[1].messages;
		const go = retry.findIndex((m) => m.startsWith('go'));
		expect(go).toBeGreaterThan(-1);
		expect(retry.slice(0, go)).toContain('setoption name Skill Level value 0');
		expect(retry.slice(0, go)).toContain('setoption name MultiPV value 3');
		expect(retry.slice(0, go)).not.toContain('setoption name Skill Level value 20');
	});

	it('xiangqi: the restarted Pikafish gets the kid Skill Level and MultiPV before its search', async () => {
		pika.engines = [];
		const { PikafishController } = await import('./pikafish.js');
		const engine = new PikafishController();
		await engine.setDifficulty(1);
		const analysis = await engine.analyze(
			'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1',
			1,
			undefined,
			3
		);
		expect(analysis.bestMove).toBe('h2e2');
		expect(pika.engines).toHaveLength(2);
		expect(pika.engines[1].options).toContainEqual(['Skill Level', 0]);
		expect(pika.engines[1].options).toContainEqual(['MultiPV', 3]);
	});
});
