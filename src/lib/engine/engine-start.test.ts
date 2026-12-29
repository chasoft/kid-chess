import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { failWhenStalled, type EngineStatus } from './status.js';
import { StockfishEngine } from './stockfish.js';

const IPAD =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const DESKTOP =
	'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

let started: string[];
let behave: (url: string) => 'ok' | 'error' | 'silent';

class FakeWorker {
	onmessage: ((e: { data: string }) => void) | null = null;
	onerror: (() => void) | null = null;
	constructor(private url: string) {
		started.push(url);
	}
	postMessage(msg: string) {
		const mode = behave(this.url);
		if (mode === 'silent') return;
		queueMicrotask(() => {
			if (mode === 'error') this.onerror?.();
			else if (msg === 'uci') this.onmessage?.({ data: 'uciok' });
			else if (msg === 'isready') this.onmessage?.({ data: 'readyok' });
		});
	}
	terminate() {}
}

function browser(userAgent: string, maxTouchPoints: number) {
	vi.stubGlobal('navigator', { userAgent, maxTouchPoints });
}

beforeEach(() => {
	started = [];
	behave = () => 'ok';
	vi.useFakeTimers();
	vi.spyOn(console, 'warn').mockImplementation(() => undefined);
	vi.stubGlobal('Worker', FakeWorker);
	vi.stubGlobal('crossOriginIsolated', true);
	vi.stubGlobal('fetch', () => Promise.resolve(new Response(new Uint8Array(1000))));
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('starting the chess engine', () => {
	it('uses only the single-threaded build on iPad', async () => {
		browser(IPAD, 5);
		await new StockfishEngine().init();
		expect(started).toEqual(['/engines/stockfish/stockfish-19-lite-single.js']);
	});

	it.each(['error', 'silent'] as const)(
		'falls back to the single-threaded build when threads fail (%s)',
		async (mode) => {
			browser(DESKTOP, 0);
			behave = (url) => (url.includes('single') ? 'ok' : mode);
			const ready = new StockfishEngine().init();
			await vi.advanceTimersByTimeAsync(30000);
			await ready;
			expect(started).toHaveLength(2);
		}
	);

	it('reports download, starting, then ready', async () => {
		browser(IPAD, 5);
		const phases: string[] = [];
		await new StockfishEngine((s) => phases.push(s.phase)).init();
		expect([...new Set(phases)]).toEqual(['download', 'starting', 'ready']);
	});

	it('says why it failed', async () => {
		browser(IPAD, 5);
		behave = () => 'silent';
		const seen: EngineStatus[] = [];
		const ready = new StockfishEngine((s) => seen.push(s)).init().catch(() => undefined);
		await vi.advanceTimersByTimeAsync(30000);
		await ready;
		expect(seen.at(-1)).toEqual({ phase: 'failed', reason: 'stalled' });
	});

	it('can start again after a failed start', async () => {
		browser(IPAD, 5);
		behave = () => 'error';
		const engine = new StockfishEngine();
		await expect(engine.init()).rejects.toThrow();
		behave = () => 'ok';
		await expect(engine.init()).resolves.toBeUndefined();
	});
});

describe('failWhenStalled', () => {
	it('waits for slow work that keeps moving, and rejects once it stops', async () => {
		let alive = () => {};
		let failed = false;
		failWhenStalled(
			(a) => {
				alive = a;
				return new Promise<void>(() => {});
			},
			1000,
			'stalled'
		).catch(() => (failed = true));
		for (let i = 0; i < 5; i++) {
			await vi.advanceTimersByTimeAsync(900);
			alive();
		}
		expect(failed).toBe(false);
		await vi.advanceTimersByTimeAsync(1000);
		expect(failed).toBe(true);
	});
});
