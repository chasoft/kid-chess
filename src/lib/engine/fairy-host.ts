// Host worker for Fairy-Stockfish (Shogi), a classic worker built from this source.
// The engine's threads are workers of this one, so terminating it stops them all.
// The build asks for a 2 GB shared memory maximum, which iPad Safari fails to reserve
// (WebKit bug 255103). The wasm accepts a smaller maximum, so we pass it our own memory.

export const FAIRY_HOST_SOURCE = String.raw`/* Host worker for Fairy-Stockfish. */

let engine = null;
let step = 'loading stockfish.js';

function fail(error) {
	const text = error instanceof Error ? error.name + ': ' + error.message : String(error);
	self.postMessage({ type: 'error', error: step + ': ' + text });
}

// Pages of 64 KB: 256 MB, then less when the device refuses.
function reserveMemory() {
	for (const maximum of [4096, 3072]) {
		try {
			return new WebAssembly.Memory({ initial: 2048, maximum, shared: true });
		} catch (error) {
			if (!(error instanceof RangeError)) throw error;
		}
	}
	return new WebAssembly.Memory({ initial: 2048, maximum: 2048, shared: true });
}

self.addEventListener('error', (event) => fail(event.message || 'worker error'));
self.addEventListener('unhandledrejection', (event) => fail(event.reason ?? 'unhandled rejection'));

self.addEventListener('message', async (event) => {
	const m = event.data;
	if (m?.type === 'init') {
		try {
			importScripts(m.jsUrl);
			if (typeof self.Stockfish !== 'function') throw new Error('factory missing after script load');
			step = 'reserving shared memory';
			const wasmMemory = reserveMemory();
			step = 'starting the module and its threads';
			engine = await self.Stockfish({
				wasmMemory,
				locateFile: (file) =>
					file.endsWith('.wasm') ? m.wasmUrl : file.endsWith('.worker.js') ? m.workerUrl : file,
				mainScriptUrlOrBlob: m.jsUrl
			});
			engine.addMessageListener((line) => self.postMessage({ type: 'line', line: String(line) }));
			step = 'running';
			self.postMessage({ type: 'ready' });
		} catch (error) {
			fail(error);
		}
		return;
	}
	if (m?.type === 'command' && typeof m.command === 'string') {
		if (!engine) {
			self.postMessage({ type: 'error', error: 'Shogi engine worker is not ready' });
			return;
		}
		try {
			engine.postMessage(m.command);
		} catch (error) {
			step = 'running "' + m.command + '"';
			fail(error);
		}
	}
});
`;
