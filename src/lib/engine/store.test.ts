import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pack } from './packs.js';
import { ensureStored, readStored, resetEngineRoot, storedInfo, verifyStored } from './store.js';

class FakeFile {
	kind = 'file' as const;
	constructor(public data = new Uint8Array()) {}
	getFile() {
		return new File([this.data.slice()], 'f');
	}
	createWritable() {
		const chunks: Uint8Array[] = [];
		return {
			write: async (d: Blob | Uint8Array | ArrayBuffer) => {
				if (d instanceof Blob) chunks.push(new Uint8Array(await d.arrayBuffer()));
				else if (d instanceof Uint8Array) chunks.push(d);
				else chunks.push(new Uint8Array(d));
			},
			close: () => {
				const size = chunks.reduce((n, c) => n + c.byteLength, 0);
				const out = new Uint8Array(size);
				let o = 0;
				for (const c of chunks) {
					out.set(c, o);
					o += c.byteLength;
				}
				this.data = out;
			}
		};
	}
}

class FakeDir {
	kind = 'directory' as const;
	children = new Map<string, FakeDir | FakeFile>();
	getDirectoryHandle(name: string, opts?: { create?: boolean }) {
		const hit = this.children.get(name);
		if (hit instanceof FakeDir) return hit;
		if (!opts?.create) throw new Error('missing');
		const d = new FakeDir();
		this.children.set(name, d);
		return d;
	}
	getFileHandle(name: string, opts?: { create?: boolean }) {
		const hit = this.children.get(name);
		if (hit instanceof FakeFile) return hit;
		if (!opts?.create) throw new Error('missing');
		const f = new FakeFile();
		this.children.set(name, f);
		return f;
	}
	removeEntry(name: string) {
		this.children.delete(name);
		return Promise.resolve();
	}
	async *keys() {
		await Promise.resolve();
		yield* [...this.children.keys()];
	}
}

const body = new TextEncoder().encode('engine-bytes-1234');
const sha = createHash('sha256').update(body).digest('hex');
const pack: Pack = {
	game: 'chess',
	id: 'stockfish-single',
	version: 'v1',
	files: [{ url: '/engines/a.wasm', name: 'a.wasm', size: body.byteLength, sha256: sha }]
};

let root: FakeDir;
let fetches: { url: string; range?: string }[];
let respond: (range?: string) => Response;

beforeEach(() => {
	root = new FakeDir();
	fetches = [];
	resetEngineRoot();
	respond = () => new Response(body);
	vi.stubGlobal('navigator', {
		storage: {
			getDirectory: () => Promise.resolve(root),
			persist: () => Promise.resolve(true),
			persisted: () => Promise.resolve(true)
		},
		locks: { request: (_n: string, fn: () => Promise<unknown>) => fn() }
	});
	vi.stubGlobal('Worker', undefined);
	vi.stubGlobal('caches', { keys: () => Promise.resolve([]), delete: () => Promise.resolve(true) });
	vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
		const range = (init?.headers as Record<string, string> | undefined)?.Range;
		fetches.push({ url, range });
		return respond(range);
	});
});

afterEach(() => vi.unstubAllGlobals());

describe('engine store', () => {
	it('downloads, verifies and stores a pack once', async () => {
		const files = await ensureStored(pack);
		expect(files).toHaveLength(1);
		expect(fetches).toHaveLength(1);
		expect(await verifyStored(pack)).toBe(true);
		await ensureStored(pack);
		expect(fetches).toHaveLength(1);
	});

	it('rejects a damaged download and keeps nothing current', async () => {
		respond = () => new Response(new TextEncoder().encode('engine-bytes-XXXX'));
		await expect(ensureStored(pack)).rejects.toThrow(/damaged/);
		expect(await readStored(pack)).toBeNull();
	});

	it('replaces a stored file whose size is wrong', async () => {
		await ensureStored(pack);
		const version = root
			.getDirectoryHandle('kid-chess-engines')
			.getDirectoryHandle('stockfish-single');
		const dir = version.getDirectoryHandle('v1');
		const file = dir.getFileHandle('a.wasm');
		file.data = body.slice(0, 4);
		expect(await readStored(pack)).toBeNull();
		await ensureStored(pack);
		expect(await verifyStored(pack)).toBe(true);
		expect(fetches).toHaveLength(2);
	});

	it('keeps a partial download and resumes it when the server honours Range', async () => {
		let first = true;
		let sent = false;
		respond = (range) => {
			if (first) {
				first = false;
				return new Response(
					new ReadableStream({
						pull(c) {
							if (!sent) {
								sent = true;
								c.enqueue(body.slice(0, 6));
							} else c.error(new Error('cut'));
						}
					})
				);
			}
			expect(range).toBe('bytes=6-');
			return new Response(body.slice(6), { status: 206 });
		};
		await expect(ensureStored(pack)).rejects.toThrow(/interrupted/);
		await ensureStored(pack);
		expect(await verifyStored(pack)).toBe(true);
	});

	it('restarts the file when the server ignores Range', async () => {
		let first = true;
		let sent = false;
		respond = () => {
			if (first) {
				first = false;
				return new Response(
					new ReadableStream({
						pull(c) {
							if (!sent) {
								sent = true;
								c.enqueue(body.slice(0, 6));
							} else c.error(new Error('cut'));
						}
					})
				);
			}
			return new Response(body, { status: 200 });
		};
		await expect(ensureStored(pack)).rejects.toThrow(/interrupted/);
		await ensureStored(pack);
		expect(fetches[1].range).toBe('bytes=6-');
		expect(await verifyStored(pack)).toBe(true);
	});

	it('keeps the working copy when Download again fails', async () => {
		await ensureStored(pack);
		respond = () => new Response(new Uint8Array(3));
		await expect(ensureStored(pack, { fresh: true })).rejects.toThrow(/damaged/);
		expect(await verifyStored(pack)).toBe(true);
	});

	it('removes an older version only after the new one is stored', async () => {
		const engines = root.getDirectoryHandle('kid-chess-engines', { create: true });
		const p = engines.getDirectoryHandle('stockfish-single', { create: true });
		p.getDirectoryHandle('old', { create: true });
		await ensureStored(pack);
		expect([...(await Array.fromAsync(p.keys()))]).toEqual(['v1']);
		expect((await storedInfo(pack)).stored).toBe(true);
	});

	it('says when OPFS is missing', async () => {
		resetEngineRoot();
		vi.stubGlobal('navigator', {});
		await expect(ensureStored(pack)).rejects.toMatchObject({ reason: 'unavailable' });
	});
});
