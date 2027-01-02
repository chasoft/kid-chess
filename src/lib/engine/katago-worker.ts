/**
 * KataGo (MIT) analysis engine for Go, in a module worker.
 * Messages in: { type: 'init', js, wasm, model, apple? } and { type: 'query', id, query }.
 * Messages out: { type: 'ready' }, { type: 'result', id, result }, { type: 'error', id?, error }.
 */
interface KataModule {
	FS: { writeFile(path: string, data: Uint8Array | string): void };
	ccall(fn: string, result: null, types: string[], args: string[]): void;
}
type Factory = (options: Record<string, unknown>) => Promise<KataModule>;

// katago.wasm imports shared memory with a 96 MB minimum (1536 pages) and a 2 GB ceiling.
// Leaving maximum at 2 GB fails on iPad Safari with RangeError: Out of memory (WebKit bug 255103).
const INITIAL_PAGES = 1536;
const MAX_PAGES = [8192, 4096, 3072, 2048];
const APPLE_MAX_PAGES = [4096, 3072, 2048];

/** Reserve shared WASM memory without asking WebKit for a 2 GB address-space block. */
export function reserveKatagoMemory(
	apple: boolean,
	create: (desc: WebAssembly.MemoryDescriptor) => WebAssembly.Memory = (d) =>
		new WebAssembly.Memory(d)
): WebAssembly.Memory {
	const caps = apple ? APPLE_MAX_PAGES : MAX_PAGES;
	for (let i = 0; i < caps.length; i++) {
		try {
			return create({ initial: INITIAL_PAGES, maximum: caps[i], shared: true });
		} catch (err) {
			if (!(err instanceof RangeError) || i === caps.length - 1) throw err;
		}
	}
	throw new RangeError('Out of memory');
}

/** KataGo engine config: one search thread and a smaller NN cache on Apple WebKit to halve worker count. */
export function katagoConfig(
	apple: boolean,
	cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2
): string {
	const threads = apple ? 1 : Math.max(1, Math.min(4, cores - 1));
	return [
		'logToStderr = false',
		'reportAnalysisWinratesAs = BLACK',
		'numSearchThreads = ' + threads,
		'numAnalysisThreads = 1',
		'maxBoardSizeForNNBuffer = 13',
		'nnCacheSizePowerOfTwo = ' + (apple ? 14 : 16)
	].join('\n');
}

let engine: Promise<KataModule> | null = null;
const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg);

async function gunzip(data: ArrayBuffer): Promise<Uint8Array> {
	const bytes = new Uint8Array(data);
	if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
	const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function start(
	js: string,
	wasmUrl: string,
	modelUrl: string,
	apple: boolean
): Promise<KataModule> {
	const [factory, wasm, model] = await Promise.all([
		import(/* @vite-ignore */ js) as Promise<{ default: Factory }>,
		fetch(wasmUrl)
			.then((r) => r.arrayBuffer())
			.then((b) => WebAssembly.compile(b)),
		fetch(modelUrl)
			.then((r) => r.arrayBuffer())
			.then(gunzip)
	]);
	const wasmMemory = reserveKatagoMemory(apple);
	const cfg = katagoConfig(apple);
	let detail = '';
	return await factory.default({
		wasmMemory,
		mainScriptUrlOrBlob: js,
		arguments: [
			'analysis',
			'-config',
			'/engine.cfg',
			'-model',
			'/model.bin',
			'-quit-without-waiting'
		],
		instantiateWasm: (
			imports: WebAssembly.Imports,
			ready: (i: WebAssembly.Instance, m: WebAssembly.Module) => void
		) => {
			void WebAssembly.instantiate(wasm, imports).then(
				(i) => ready(i, wasm),
				(err) => post({ type: 'error', error: String(err) })
			);
		},
		preRun: [
			(m: KataModule) => {
				m.FS.writeFile('/engine.cfg', cfg);
				m.FS.writeFile('/model.bin', model);
			}
		],
		print: (line: string) => {
			if (!line.startsWith('{')) return;
			const result = JSON.parse(line) as { id: string; isDuringSearch?: boolean };
			if (!result.isDuringSearch) post({ type: 'result', id: result.id, result });
		},
		printErr: (line: string) => {
			if (/error|exception|failed/i.test(line)) detail = line.slice(0, 300);
		},
		onAbort: () => post({ type: 'error', error: detail || 'KataGo aborted' })
	});
}

if (typeof self !== 'undefined') {
	self.onmessage = (e: MessageEvent) => {
		const d = e.data as {
			type: string;
			id?: string;
			js?: string;
			wasm?: string;
			model?: string;
			apple?: boolean;
			query?: unknown;
		};
		if (d.type === 'init') {
			engine = start(d.js!, d.wasm!, d.model!, Boolean(d.apple));
			void engine.then(
				() => post({ type: 'ready' }),
				(err) => post({ type: 'error', error: String(err) })
			);
			return;
		}
		if (d.type === 'query') {
			void engine?.then(
				(mod) => mod.ccall('katago_input', null, ['string'], [JSON.stringify(d.query)]),
				(err) => post({ type: 'error', id: d.id, error: String(err) })
			);
		}
	};
}
