/**
 * KataGo (MIT) analysis engine for Go, in a module worker.
 * Messages in: { type: 'init', js, wasm, model } and { type: 'query', id, query }.
 * Messages out: { type: 'ready' }, { type: 'result', id, result }, { type: 'error', id?, error }.
 */
interface KataModule {
	FS: { writeFile(path: string, data: Uint8Array | string): void };
	ccall(fn: string, result: null, types: string[], args: string[]): void;
}
type Factory = (options: Record<string, unknown>) => Promise<KataModule>;

let engine: Promise<KataModule> | null = null;
const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg);

async function gunzip(data: ArrayBuffer): Promise<Uint8Array> {
	const bytes = new Uint8Array(data);
	if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
	const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
	return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function start(js: string, wasmUrl: string, modelUrl: string): Promise<KataModule> {
	const [factory, wasm, model] = await Promise.all([
		import(/* @vite-ignore */ js) as Promise<{ default: Factory }>,
		fetch(wasmUrl)
			.then((r) => r.arrayBuffer())
			.then((b) => WebAssembly.compile(b)),
		fetch(modelUrl)
			.then((r) => r.arrayBuffer())
			.then(gunzip)
	]);
	const threads = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
	const cfg = [
		'logToStderr = false',
		'reportAnalysisWinratesAs = BLACK',
		'numSearchThreads = ' + threads,
		'numAnalysisThreads = 1',
		'maxBoardSizeForNNBuffer = 13',
		'nnCacheSizePowerOfTwo = 16'
	].join('\n');
	let detail = '';
	return await factory.default({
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
			void WebAssembly.instantiate(wasm, imports).then((i) => ready(i, wasm));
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

self.onmessage = (e: MessageEvent) => {
	const d = e.data as {
		type: string;
		id?: string;
		js?: string;
		wasm?: string;
		model?: string;
		query?: unknown;
	};
	if (d.type === 'init') {
		engine = start(d.js!, d.wasm!, d.model!);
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
