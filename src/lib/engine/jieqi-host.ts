// Host worker for PikaJieQi, a classic worker built from this source.
// Same messages as the engine's own worker.js, plus two changes:
// - The shared memory is capped at 512 MB. The engine asks for a 2 GB maximum, and iPad Safari
//   fails to reserve that much shared memory (WebKit bug 255103). The wasm accepts a smaller maximum.
// - Errors name the step that failed, and stderr lines are forwarded as type "stderr".

export const JIEQI_HOST_SOURCE = String.raw`/* Host worker for PikaJieQi. Same messages as the engine's own worker.js, plus two changes:
 * - The shared memory is capped at 512 MB. The engine asks for a 2 GB maximum, and iPad Safari
 *   fails to reserve that much shared memory (WebKit bug 255103). The wasm accepts a smaller maximum.
 * - Errors name the step that failed, and stderr lines are forwarded as type "stderr".
 */

let command = null;
let step = 'loading pikajieqi.js';

function fail(error) {
	const text = error instanceof Error ? error.name + ': ' + error.message : String(error);
	self.postMessage({ type: 'error', error: step + ': ' + text });
}

self.addEventListener('error', (event) => fail(event.message || 'worker error'));
self.addEventListener('unhandledrejection', (event) => fail(event.reason ?? 'unhandled rejection'));

self.addEventListener('message', async (event) => {
	const message = event.data;
	if (message?.type === 'init') {
		try {
			importScripts(message.jsUrl);
			const factory = self.PikaJieQi;
			if (typeof factory !== 'function') {
				throw new Error('PikaJieQi factory missing after script load');
			}
			step = 'reserving shared memory';
			const wasmMemory = new WebAssembly.Memory({ initial: 1024, maximum: 8192, shared: true });
			step = 'starting the module and its threads';
			const module = await factory({
				wasmMemory,
				locateFile: (file) => (file.endsWith('.wasm') ? message.wasmUrl : file),
				mainScriptUrlOrBlob: message.jsUrl,
				print: (line) => self.postMessage({ type: 'line', line: String(line) }),
				printErr: (line) => self.postMessage({ type: 'stderr', line: String(line) })
			});
			step = 'initializing the engine';
			const initialize = module.cwrap('pikajieqi_initialize', null, []);
			command = module.cwrap('pikajieqi_command', null, ['string']);
			initialize();
			step = 'running';
			self.postMessage({ type: 'ready' });
		} catch (error) {
			fail(error);
		}
		return;
	}

	if (message?.type === 'command' && typeof message.command === 'string') {
		if (!command) {
			self.postMessage({ type: 'error', error: 'PikaJieQi worker is not ready' });
			return;
		}
		try {
			command(message.command);
		} catch (error) {
			step = 'running "' + message.command + '"';
			fail(error);
		}
	}
});
`;
