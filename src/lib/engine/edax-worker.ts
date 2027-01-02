/**
 * Edax (GPL-3.0) for Othello, in a module worker.
 * Messages in: { type: 'init', js, wasm, eval } and { type: 'search', id, board, depth }.
 * Messages out: { type: 'ready' }, { type: 'result', id, rows }, { type: 'error', id?, error }.
 * `board` is the Edax board string: 64 cells from a1 to h8, a space, then X (Black) or O (White) to move.
 */
interface EdaxModule {
	FS: {
		mkdir(path: string): void;
		writeFile(path: string, data: Uint8Array): void;
	};
	ccall(fn: string, result: string | null, types: string[], args: unknown[]): number;
}
type Factory = (options: Record<string, unknown>) => Promise<EdaxModule>;

export interface EdaxRow {
	move: string;
	score: number;
	depth: number;
}

const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg);

let rows: EdaxRow[] = [];

async function start(js: string, wasmUrl: string, evalUrl: string): Promise<EdaxModule> {
	const [factory, wasm, evalData] = await Promise.all([
		import(/* @vite-ignore */ js) as Promise<{ default: Factory }>,
		fetch(wasmUrl)
			.then((r) => r.arrayBuffer())
			.then((b) => WebAssembly.compile(b)),
		fetch(evalUrl).then((r) => r.arrayBuffer())
	]);
	const m = await factory.default({
		mainScriptUrlOrBlob: js,
		instantiateWasm: (
			imports: WebAssembly.Imports,
			ready: (i: WebAssembly.Instance, mod: WebAssembly.Module) => void
		) => {
			void WebAssembly.instantiate(wasm, imports).then((i) => ready(i, wasm));
		},
		print: (line: string) => {
			if (!line.startsWith('SOLVE_ROW')) return;
			const row = JSON.parse(line.slice(line.indexOf('{'))) as EdaxRow;
			rows.push(row);
		},
		printErr: () => undefined
	});
	m.ccall('flipsight_init', 'number', [], []);
	try {
		m.FS.mkdir('/data');
	} catch {
		// already there
	}
	m.FS.writeFile('/data/eval.dat', new Uint8Array(evalData));
	if (m.ccall('flipsight_load_eval', 'number', ['string'], ['/data/eval.dat']) !== 0)
		throw new Error('Edax could not load eval.dat');
	return m;
}

let engine: Promise<EdaxModule> | null = null;

self.onmessage = (e: MessageEvent) => {
	const d = e.data as {
		type: string;
		id?: string;
		js?: string;
		wasm?: string;
		eval?: string;
		board?: string;
		depth?: number;
	};
	if (d.type === 'init') {
		engine = start(d.js!, d.wasm!, d.eval!);
		void engine.then(
			() => post({ type: 'ready' }),
			(err) => post({ type: 'error', error: String(err) })
		);
		return;
	}
	if (d.type === 'search') {
		void engine?.then(
			(m) => {
				rows = [];
				const r = m.ccall(
					'flipsight_search_stream_run',
					'number',
					['string', 'number'],
					[d.board, d.depth]
				);
				if (r < 0) post({ type: 'error', id: d.id, error: 'Edax search failed' });
				else post({ type: 'result', id: d.id, rows });
			},
			(err) => post({ type: 'error', id: d.id, error: String(err) })
		);
		return;
	}
};
