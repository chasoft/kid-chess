import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { engineManager } from './manager.svelte.js';

let workers: FakeWorker[];
let silent: boolean;

class FakeWorker {
	onmessage: ((e: { data: string }) => void) | null = null;
	onerror: (() => void) | null = null;
	terminated = false;
	constructor() {
		workers.push(this);
	}
	postMessage(msg: string) {
		if (silent) return;
		queueMicrotask(() => {
			if (msg === 'uci') this.onmessage?.({ data: 'uciok' });
			else if (msg === 'isready') this.onmessage?.({ data: 'readyok' });
		});
	}
	terminate() {
		this.terminated = true;
	}
}

const alive = () => workers.filter((w) => !w.terminated).length;

beforeEach(() => {
	workers = [];
	silent = false;
	vi.stubGlobal('Worker', FakeWorker);
	vi.stubGlobal('fetch', () => Promise.resolve(new Response(new Uint8Array(1000))));
});

afterEach(() => {
	engineManager.stop('chess');
	engineManager.stop('checkers');
	vi.unstubAllGlobals();
});

describe('engines in memory', () => {
	it('stops the previous engine when another game starts one', async () => {
		const chess = await engineManager.engineFor('chess');
		expect(alive()).toBe(1);

		await engineManager.engineFor('checkers');

		expect(workers[0].terminated).toBe(true);
		expect(alive()).toBe(1);
		expect(engineManager.records.chess.status).toBeNull();
		// A search still queued on the stopped engine must not load it again.
		await expect(chess.analyze('startpos', 1)).rejects.toThrow('Engine stopped');
		expect(alive()).toBe(1);
	});

	it('stops an engine that is still starting', async () => {
		silent = true;
		const starting = engineManager.engineFor('chess');
		const rejected = expect(starting).rejects.toThrow('Engine stopped');
		await vi.waitFor(() => expect(workers).toHaveLength(1));

		engineManager.stop('chess');

		await rejected;
		expect(alive()).toBe(0);
		expect(engineManager.records.chess.status).toBeNull();
		expect(engineManager.records.chess.lastError).toBeNull();
	});
});
