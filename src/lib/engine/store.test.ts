import { createHash } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Pack } from './packs.js';
import {
	ensureStored,
	readStored,
	resetEngineRoot,
	storageWriteError,
	storedInfo,
	verifyStored
} from './store.js';
import { writeAtPath } from './store-worker.js';

class FakeFile {
	kind = 'file' as const;
	constructor(public data = new Uint8Array()) {}
	getFile() {
		return new File([this.data.slice()], 'f');
	}
	/** Safari before 26 has no createWritable; writing goes through a sync access handle. */
	createSyncAccessHandle() {
		return {
			truncate: (size: number) => {
				this.data = this.data.slice(0, size);
			},
			write: (chunk: Uint8Array, opts?: { at?: number }) => {
				if (shortWrites && chunk.byteLength > 1) chunk = chunk.subarray(0, 1);
				const at = opts?.at ?? 0;
				const out = new Uint8Array(Math.max(this.data.length, at + chunk.byteLength));
				out.set(this.data);
				out.set(chunk, at);
				this.data = out;
				return chunk.byteLength;
			},
			flush: () => undefined,
			close: () => undefined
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
let shortWrites = false;
let writesFail = false;
let writesHang = false;

beforeEach(() => {
	root = new FakeDir();
	shortWrites = false;
	writesFail = false;
	writesHang = false;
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
	vi.stubGlobal(
		'Worker',
		class {
			onmessage: ((e: { data: unknown }) => void) | null = null;
			onerror: (() => void) | null = null;
			postMessage(
				msg: ArrayBuffer | { id: number; handle?: unknown; segments: string[]; data: ArrayBuffer }
			) {
				queueMicrotask(() => {
					void (async () => {
						if (msg instanceof ArrayBuffer) {
							const digest = await crypto.subtle.digest('SHA-256', msg);
							const hex = Array.from(new Uint8Array(digest), (b) =>
								b.toString(16).padStart(2, '0')
							).join('');
							this.onmessage?.({ data: hex });
							return;
						}
						// Safari before 26 cannot clone a FileSystemHandle into a worker.
						if (msg.handle) throw new Error('DataCloneError: The object can not be cloned.');
						if (writesHang) return;
						if (writesFail) {
							this.onmessage?.({ data: { id: msg.id, ok: false, message: 'disk full' } });
							return;
						}
						try {
							await writeAtPath(msg.segments, msg.data);
							this.onmessage?.({ data: { id: msg.id, ok: true } });
						} catch (err) {
							this.onmessage?.({ data: { id: msg.id, ok: false, message: String(err) } });
						}
					})();
				});
			}
			terminate() {}
		}
	);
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
		expect(new Uint8Array(await files[0].arrayBuffer())).toEqual(body);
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

	it('stores files when short writes happen and createWritable is missing', async () => {
		shortWrites = true;
		await ensureStored(pack);
		expect(await verifyStored(pack)).toBe(true);
	});

	it('returns the verified bytes when storing them fails', async () => {
		writesFail = true;
		const files = await ensureStored(pack);
		expect(new Uint8Array(await files[0].arrayBuffer())).toEqual(body);
		expect(files).toHaveLength(1);
		expect(new Uint8Array(await files[0].arrayBuffer())).toEqual(body);
		expect(await readStored(pack)).toBeNull();
	});

	it('does not call a leftover -next folder an old version, and cleans it', async () => {
		const engines = root.getDirectoryHandle('kid-chess-engines', { create: true });
		const p = engines.getDirectoryHandle('stockfish-single', { create: true });
		p.getDirectoryHandle('v1-next', { create: true });
		const info = await storedInfo(pack);
		expect(info.stored).toBe(false);
		expect(info.version).toBeNull();
		await ensureStored(pack);
		expect([...(await Array.fromAsync(p.keys()))]).toEqual(['v1']);
	});

	it('does not treat a half-written file as stored', async () => {
		await ensureStored(pack);
		const dir = root
			.getDirectoryHandle('kid-chess-engines')
			.getDirectoryHandle('stockfish-single')
			.getDirectoryHandle('v1');
		dir.getFileHandle('a.wasm').data = body.slice(0, 3);
		expect(await readStored(pack)).toBeNull();
	});

	it('does not hang when the storage worker never answers', async () => {
		writesHang = true;
		const files = await ensureStored(pack);
		expect(new Uint8Array(await files[0].arrayBuffer())).toEqual(body);

		expect(await readStored(pack)).toBeNull();
		expect(storageWriteError()).toMatch(/timed out/);
	}, 45000);

	it('removes the file when the write fails', async () => {
		const engines = root.getDirectoryHandle('kid-chess-engines', { create: true });
		const p = engines.getDirectoryHandle('stockfish-single', { create: true });
		const v = p.getDirectoryHandle('v1', { create: true });
		const f = v.getFileHandle('a.wasm', { create: true });
		f.createSyncAccessHandle = (() =>
			Promise.reject(
				new Error('NoModificationAllowedError')
			)) as unknown as typeof f.createSyncAccessHandle;
		await expect(
			writeAtPath(['kid-chess-engines', 'stockfish-single', 'v1', 'a.wasm'], new ArrayBuffer(4))
		).rejects.toThrow(/NoModificationAllowedError/);
		expect(v.children.has('a.wasm')).toBe(false);
	});
});
