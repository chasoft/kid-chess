// Host worker for Rapfi (Gomoku). Loads the engine module, puts its config and network
// into the module file system, then passes Gomocup commands through and output lines back.

export const RAPFI_HOST_SOURCE = String.raw`/* Host worker for Rapfi (Gomoku). */

let mod = null;
let step = 'loading rapfi.js';

function fail(error) {
	const text = error instanceof Error ? error.name + ': ' + error.message : String(error);
	self.postMessage({ type: 'error', error: step + ': ' + text });
}

self.addEventListener('error', (event) => fail(event.message || 'worker error'));
self.addEventListener('unhandledrejection', (event) => fail(event.reason ?? 'unhandled rejection'));

async function bytes(url) {
	const res = await fetch(url);
	if (!res.ok) throw new Error(res.status + ' for ' + url);
	return new Uint8Array(await res.arrayBuffer());
}

async function unpackXz(unxzUrl, input) {
	const env = { emscripten_notify_memory_growth: function () {} };
	const { instance } = await WebAssembly.instantiate(await bytes(unxzUrl), { env: env });
	const e = instance.exports;
	if (e._initialize) e._initialize();
	const ip = e.malloc(input.length);
	new Uint8Array(e.memory.buffer).set(input, ip);
	const cap = 32 * 1024 * 1024;
	const op = e.malloc(cap);
	const n = e.unpack(ip, input.length, op, cap);
	if (n < 0) throw new Error('could not unpack the network (' + n + ')');
	const out = new Uint8Array(e.memory.buffer, op, n).slice();
	e.free(ip);
	e.free(op);
	return out;
}

// xxHash32, for the LZ4 frame header and content checksums.
function xxh32(buf, seed) {
	const P1 = 2654435761, P2 = 2246822519, P3 = 3266489917, P4 = 668265263, P5 = 374761393;
	const rot = (x, r) => ((x << r) | (x >>> (32 - r))) >>> 0;
	const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
	const n = buf.length;
	let i = 0, h;
	if (n >= 16) {
		let v1 = (seed + P1 + P2) >>> 0, v2 = (seed + P2) >>> 0, v3 = seed >>> 0, v4 = (seed - P1) >>> 0;
		const round = (v, x) => Math.imul(rot((v + Math.imul(x, P2)) >>> 0, 13), P1) >>> 0;
		for (; i <= n - 16; i += 16) {
			v1 = round(v1, view.getUint32(i, true));
			v2 = round(v2, view.getUint32(i + 4, true));
			v3 = round(v3, view.getUint32(i + 8, true));
			v4 = round(v4, view.getUint32(i + 12, true));
		}
		h = (rot(v1, 1) + rot(v2, 7) + rot(v3, 12) + rot(v4, 18)) >>> 0;
	} else h = (seed + P5) >>> 0;
	h = (h + n) >>> 0;
	for (; i <= n - 4; i += 4) h = Math.imul(rot((h + Math.imul(view.getUint32(i, true), P3)) >>> 0, 17), P4) >>> 0;
	for (; i < n; i++) h = Math.imul(rot((h + Math.imul(buf[i], P5)) >>> 0, 11), P1) >>> 0;
	h ^= h >>> 15; h = Math.imul(h, P2) >>> 0; h ^= h >>> 13; h = Math.imul(h, P3) >>> 0; h ^= h >>> 16;
	return h >>> 0;
}

// Rapfi reads .lz4 weights. Wrap the raw network in an LZ4 frame of uncompressed 4 MB blocks.
function lz4Wrap(data) {
	const desc = new Uint8Array([0x64, 0x70]);
	const parts = [new Uint8Array([0x04, 0x22, 0x4d, 0x18]), desc, new Uint8Array([(xxh32(desc, 0) >>> 8) & 0xff])];
	const B = 4 * 1024 * 1024;
	for (let o = 0; o < data.length; o += B) {
		const chunk = data.subarray(o, Math.min(data.length, o + B));
		const sz = new Uint8Array(4);
		new DataView(sz.buffer).setUint32(0, (chunk.length | 0x80000000) >>> 0, true);
		parts.push(sz, chunk);
	}
	parts.push(new Uint8Array(4));
	const cc = new Uint8Array(4);
	new DataView(cc.buffer).setUint32(0, xxh32(data, 0), true);
	parts.push(cc);
	let total = 0;
	for (const p of parts) total += p.length;
	const out = new Uint8Array(total);
	let at = 0;
	for (const p of parts) { out.set(p, at); at += p.length; }
	return out;
}

self.addEventListener('message', async (event) => {
	const m = event.data;
	if (m?.type === 'init') {
		try {
			importScripts(m.jsUrl);
			if (typeof self.Rapfi !== 'function') throw new Error('Rapfi factory missing after script load');
			step = 'starting the engine module';
			mod = await self.Rapfi({
				noInitialRun: true,
				locateFile: () => m.wasmUrl,
				onReceiveStdout: (line) => self.postMessage({ type: 'line', line: String(line) }),
				onReceiveStderr: (line) => self.postMessage({ type: 'stderr', line: String(line) })
			});
			step = 'loading the network';
			const [config, model, net, unxz] = await Promise.all([
				bytes(m.configUrl),
				bytes(m.modelUrl),
				bytes(m.netUrl),
				Promise.resolve(m.unxzUrl)
			]);
			const raw = await unpackXz(unxz, net);
			step = 'preparing the engine files';
			mod.FS.writeFile('config.toml', config);
			mod.FS.writeFile('model210901.bin', model);
			mod.FS.writeFile('freestyle.bin.lz4', lz4Wrap(raw));
			step = 'initializing the engine';
			mod._main();
			step = 'running';
			self.postMessage({ type: 'ready' });
		} catch (error) {
			fail(error);
		}
		return;
	}
	if (m?.type === 'command' && typeof m.command === 'string') {
		if (!mod) {
			self.postMessage({ type: 'error', error: 'Rapfi worker is not ready' });
			return;
		}
		try {
			mod.sendCommand(m.command);
		} catch (error) {
			step = 'running "' + m.command + '"';
			fail(error);
		}
	}
});
`;
