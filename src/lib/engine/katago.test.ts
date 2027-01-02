import { describe, expect, it } from 'vitest';
import { KatagoEngine } from './katago.js';
import { katagoConfig, reserveKatagoMemory } from './katago-worker.js';

describe('KataGo shared memory and config', () => {
	it('caps shared memory at 256 MB on Apple WebKit and steps down on RangeError', () => {
		const tried: number[] = [];
		const mem = reserveKatagoMemory(true, (desc) => {
			expect(desc.initial).toBe(1536);
			expect(desc.shared).toBe(true);
			tried.push(desc.maximum!);
			if (desc.maximum! > 2048) throw new RangeError('Out of memory');
			return new WebAssembly.Memory(desc);
		});
		expect(tried).toEqual([4096, 3072, 2048]);
		expect(mem.buffer.byteLength).toBe(1536 * 65536);
	});

	it('caps shared memory at 512 MB on other browsers and steps down on RangeError', () => {
		const tried: number[] = [];
		reserveKatagoMemory(false, (desc) => {
			tried.push(desc.maximum!);
			if (desc.maximum! > 4096) throw new RangeError('Out of memory');
			return new WebAssembly.Memory(desc);
		});
		expect(tried).toEqual([8192, 4096]);
	});

	it('rethrows RangeError when even the smallest cap is refused', () => {
		expect(() =>
			reserveKatagoMemory(true, () => {
				throw new RangeError('Out of memory');
			})
		).toThrow(RangeError);
	});

	it('uses one search thread and a smaller NN cache on Apple WebKit', () => {
		const apple = katagoConfig(true, 8);
		expect(apple).toContain('numSearchThreads = 1');
		expect(apple).toContain('nnCacheSizePowerOfTwo = 14');

		const desktop = katagoConfig(false, 8);
		expect(desktop).toContain('numSearchThreads = 4');
		expect(desktop).toContain('nnCacheSizePowerOfTwo = 16');
	});

	it('refuses to start a terminated KataGo engine', async () => {
		const engine = new KatagoEngine();
		engine.terminate();
		await expect(engine.init()).rejects.toThrow('Engine stopped');
	});
});
