/**
 * Engine files kept in the Origin Private File System (OPFS).
 *
 * kid-chess-engines/<pack id>/<version>/<file>   verified files
 * kid-chess-engines/<pack id>/<version>/<file>.part   download in progress
 *
 * Every file is downloaded and verified in memory before anything is written.
 * Every write truncates first, so a half file is smaller than its real size and the
 * size check never accepts it. A failed write removes its file.
 * Older versions go only after the new one is verified.
 */
import type { Pack, PackFile } from './packs.js';
import { STORE_WORKER_SOURCE } from './store-worker.js';

const ROOT = 'kid-chess-engines';

export class StoreError extends Error {
	constructor(
		message: string,
		readonly reason: 'offline' | 'corrupt' | 'quota' | 'unavailable' | 'error' = 'error'
	) {
		super(message);
	}
}

export interface Progress {
	loaded: number;
	total: number;
}

let rootPromise: Promise<FileSystemDirectoryHandle | null> | null = null;

/** The OPFS folder for engines, or null when OPFS is missing or blocked (private mode). */
export function engineRoot(): Promise<FileSystemDirectoryHandle | null> {
	rootPromise ??= (async () => {
		try {
			if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) return null;
			const root = await navigator.storage.getDirectory();
			return await root.getDirectoryHandle(ROOT, { create: true });
		} catch {
			return null;
		}
	})();
	return rootPromise;
}

/** Forget a failed OPFS open, for tests and the doctor. */
export function resetEngineRoot() {
	rootPromise = null;
}

async function dir(
	parent: FileSystemDirectoryHandle,
	name: string,
	create: boolean
): Promise<FileSystemDirectoryHandle | null> {
	try {
		return await parent.getDirectoryHandle(name, { create });
	} catch {
		return null;
	}
}

async function fileOf(dir: FileSystemDirectoryHandle, name: string): Promise<File | null> {
	try {
		const handle = await dir.getFileHandle(name);
		return await handle.getFile();
	} catch {
		return null;
	}
}

async function remove(dir: FileSystemDirectoryHandle, name: string) {
	await dir.removeEntry(name, { recursive: true }).catch(() => undefined);
}

async function names(dir: FileSystemDirectoryHandle): Promise<string[]> {
	const out: string[] = [];
	for await (const name of dir.keys()) out.push(name);
	return out;
}

// Writes go through one classic worker, one at a time, so two sync access handles never collide.
// The worker receives path segments and opens the file itself: Safari before 26 cannot
// send FileSystemHandle objects to a worker.
const WRITE_TIMEOUT_MS = 30000;
let writer: Worker | null = null;
let writerUrl: string | null = null;
let writeQueue: Promise<unknown> = Promise.resolve();
let nextWrite = 0;
const pendingWrites = new Map<
	number,
	{ resolve: () => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }
>();

/** The last storage write error, for the engine doctor. */
let lastWriteError: string | null = null;
export function storageWriteError(): string | null {
	return lastWriteError;
}

function settle(id: number) {
	const pending = pendingWrites.get(id);
	if (pending) clearTimeout(pending.timer);
	pendingWrites.delete(id);
	return pending;
}

function dropWriter(err: Error) {
	for (const [id, pending] of pendingWrites) {
		clearTimeout(pending.timer);
		pending.reject(err);
		pendingWrites.delete(id);
	}
	writer?.terminate();
	writer = null;
	if (writerUrl) URL.revokeObjectURL(writerUrl);
	writerUrl = null;
}

function storageWriter(): Worker {
	if (writer) return writer;
	writerUrl = URL.createObjectURL(new Blob([STORE_WORKER_SOURCE], { type: 'text/javascript' }));
	const worker = new Worker(writerUrl);
	worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; message?: string }>) => {
		const pending = settle(e.data.id);
		if (!pending) return;
		if (e.data.ok) pending.resolve();
		else pending.reject(new StoreError(e.data.message ?? 'Storage write failed'));
	};
	worker.onerror = (e) =>
		dropWriter(new StoreError('Storage worker failed: ' + (e.message || 'unknown')));
	worker.onmessageerror = () =>
		dropWriter(new StoreError('Storage worker reply could not be read'));
	writer = worker;
	return worker;
}

async function writeOnce(segments: string[], data: Blob | BufferSource) {
	const bytes =
		data instanceof Blob
			? await data.arrayBuffer()
			: ArrayBuffer.isView(data)
				? new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice().buffer
				: data.slice(0);
	const worker = storageWriter();
	const id = ++nextWrite;
	await new Promise<void>((resolve, reject) => {
		const timer = setTimeout(() => {
			settle(id);
			dropWriter(new StoreError('Storage write timed out'));
			reject(new StoreError('Storage write timed out'));
		}, WRITE_TIMEOUT_MS);
		pendingWrites.set(id, { resolve, reject, timer });
		try {
			// bytes is a copy, so the caller can still read its own data.
			worker.postMessage({ id, type: 'write', segments, data: bytes }, [bytes]);
		} catch (err) {
			settle(id);
			reject(err instanceof Error ? err : new Error(String(err)));
		}
	});
}

function writeFile(segments: string[], data: Blob | BufferSource) {
	const job = writeQueue.then(() => writeOnce(segments, data));
	writeQueue = job.catch(() => undefined);
	return job.catch((err: unknown) => {
		lastWriteError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
		throw err;
	});
}

let hasher: Worker | null | undefined;
let hashQueue: Promise<unknown> = Promise.resolve();

/** SHA-256 in a worker, so hashing 12.6 MB never blocks the board. */
export function sha256(data: ArrayBuffer): Promise<string> {
	const job = hashQueue.then(() => hashOnce(data));
	hashQueue = job.catch(() => undefined);
	return job;
}

async function hashOnce(data: ArrayBuffer): Promise<string> {
	if (hasher === undefined) {
		try {
			hasher = new Worker(new URL('./hash-worker.ts', import.meta.url), { type: 'module' });
		} catch {
			hasher = null;
		}
	}
	if (!hasher) {
		const digest = await crypto.subtle.digest('SHA-256', data);
		return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
	}
	const worker = hasher;
	return new Promise((resolve, reject) => {
		worker.onmessage = (e: MessageEvent<string>) => resolve(e.data);
		worker.onerror = () => reject(new StoreError('Hash worker failed'));
		worker.postMessage(data, [data]);
	});
}

async function hashFile(file: Blob): Promise<string> {
	return sha256(await file.arrayBuffer());
}

/** Cheap check used at every start: the file exists and has the right size. */
async function sizeOk(dir: FileSystemDirectoryHandle, f: PackFile): Promise<boolean> {
	const file = await fileOf(dir, f.name);
	return !!file && file.size === f.size;
}

export interface StoredInfo {
	/** Version folder found, if any. */
	version: string | null;
	stored: boolean;
	bytes: number;
}

/** What is stored for this pack, without hashing. Leftover download folders do not count. */
export async function storedInfo(pack: Pack): Promise<StoredInfo> {
	const root = await engineRoot();
	const packDir = root && (await dir(root, pack.id, false));
	if (!packDir) return { version: null, stored: false, bytes: 0 };
	const versions = (await names(packDir)).filter((v) => !v.endsWith('-next'));
	let bytes = 0;
	for (const v of versions) {
		const vd = await dir(packDir, v, false);
		if (!vd) continue;
		for (const n of await names(vd)) bytes += (await fileOf(vd, n))?.size ?? 0;
	}
	const current = await dir(packDir, pack.version, false);
	const stored =
		!!current && (await Promise.all(pack.files.map((f) => sizeOk(current, f)))).every(Boolean);
	const other = versions.find((v) => v !== pack.version) ?? null;
	return { version: stored ? pack.version : other, stored, bytes };
}

/** Files of the current version, only when every file has the right size. */
async function completeFiles(pack: Pack): Promise<File[] | null> {
	const root = await engineRoot();
	const packDir = root && (await dir(root, pack.id, false));
	const current = packDir && (await dir(packDir, pack.version, false));
	if (!current) return null;
	const files: File[] = [];
	for (const f of pack.files) {
		const file = await fileOf(current, f.name);
		if (!file || file.size !== f.size) return null;
		files.push(file);
	}
	return files;
}

/** Full check: size and SHA-256 of every stored file of the current version. */
export async function verifyStored(pack: Pack): Promise<boolean> {
	const files = await completeFiles(pack);
	if (!files) return false;
	for (let i = 0; i < files.length; i++) {
		if ((await hashFile(files[i])) !== pack.files[i].sha256) return false;
	}
	return true;
}

/** Files of the stored current version, or null. */
export async function readStored(pack: Pack): Promise<File[] | null> {
	return completeFiles(pack);
}

async function withLock<T>(name: string, fn: () => Promise<T>): Promise<T> {
	if (typeof navigator !== 'undefined' && navigator.locks?.request) {
		return navigator.locks.request(name, fn);
	}
	return fn();
}

let persisted = false;
async function askPersist() {
	if (persisted) return;
	persisted = true;
	try {
		if (!(await navigator.storage.persisted?.())) await navigator.storage.persist?.();
	} catch {
		// Not supported: the browser decides.
	}
}

/** Remove copies kept elsewhere: the service worker engine cache and the pikafish-js net cache. */
export async function dropDuplicateCaches() {
	if (typeof caches === 'undefined') return;
	for (const key of await caches.keys()) {
		if (key.startsWith('kid-chess-engines-') || key === 'pikafish-net-v1') await caches.delete(key);
	}
}

async function fetchPart(
	f: PackFile,
	part: File | null,
	onBytes: (n: number) => void
): Promise<Blob> {
	const have = part && part.size < f.size ? part.size : 0;
	let res: Response;
	try {
		res = await fetch(f.url, have ? { headers: { Range: `bytes=${have}-` } } : undefined);
	} catch {
		throw new StoreError(`${f.name}: download failed`, 'offline');
	}
	if (!res.ok || !res.body) throw new StoreError(`${f.name}: HTTP ${res.status}`);
	const resumed = have > 0 && res.status === 206;
	const chunks: BlobPart[] = resumed && part ? [part] : [];
	let loaded = resumed ? have : 0;
	onBytes(loaded);
	const reader = res.body.getReader();
	try {
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			chunks.push(value);
			loaded += value.byteLength;
			onBytes(loaded);
		}
	} catch {
		// Keep what arrived, so the next try can continue when the server honours Range.
		throw Object.assign(new StoreError(`${f.name}: download interrupted`, 'offline'), {
			partial: new Blob(chunks)
		});
	}
	return new Blob(chunks);
}

export interface EnsureOptions {
	onProgress?: (p: Progress) => void;
	/** Download again even when a good copy is stored. The stored copy stays until the new one is verified. */
	fresh?: boolean;
}

function asFiles(pack: Pack, blobs: Blob[]): File[] {
	return blobs.map((b, i) => (b instanceof File ? b : new File([b], pack.files[i].name)));
}

/** Leftover folders from interrupted installs: old -next staging and .tmp copies. */
async function cleanLeftovers(packDir: FileSystemDirectoryHandle) {
	for (const v of await names(packDir)) {
		if (v.endsWith('-next')) {
			await remove(packDir, v);
			continue;
		}
		const vd = await dir(packDir, v, false);
		if (!vd) continue;
		for (const n of await names(vd)) {
			if (n.endsWith('.tmp')) await remove(vd, n);
		}
	}
}

/** Write every verified file. Each write truncates first, so a half file fails the size check. */
async function commit(pack: Pack, blobs: Blob[]) {
	for (let i = 0; i < pack.files.length; i++) {
		await writeFile([ROOT, pack.id, pack.version, pack.files[i].name], blobs[i]);
		const folder = await versionDir(pack);
		if (folder) await remove(folder, pack.files[i].name + '.part');
	}
}

async function versionDir(pack: Pack) {
	const root = await engineRoot();
	const packDir = root && (await dir(root, pack.id, false));
	return packDir ? dir(packDir, pack.version, false) : null;
}

/**
 * Make sure the current version of this pack is stored and verified.
 * Resolves with the files to run. If only storing fails, the verified bytes are returned anyway.
 * Throws StoreError when the download fails or is damaged, or OPFS is missing.
 */
export async function ensureStored(pack: Pack, opts: EnsureOptions = {}): Promise<File[]> {
	const root = await engineRoot();
	if (!root) throw new StoreError('OPFS is not available', 'unavailable');
	return withLock('kid-chess-engine-' + pack.id, async () => {
		const packDir = await dir(root, pack.id, true);
		if (!packDir) throw new StoreError('OPFS folder failed', 'unavailable');
		await cleanLeftovers(packDir);
		if (!opts.fresh) {
			const have = await readStored(pack);
			if (have) return have;
		}
		const folder = await dir(packDir, pack.version, true);
		if (!folder) throw new StoreError('OPFS folder failed', 'unavailable');

		const total = pack.files.reduce((n, f) => n + f.size, 0);
		const blobs: Blob[] = [];
		let before = 0;
		for (const f of pack.files) {
			if (!opts.fresh && (await sizeOk(folder, f))) {
				const file = (await fileOf(folder, f.name))!;
				if ((await hashFile(file)) === f.sha256) {
					blobs.push(file);
					before += f.size;
					opts.onProgress?.({ loaded: before, total });
					continue;
				}
				// Same size but wrong content: do not leave it where a size check would accept it.
				await remove(folder, f.name);
			}
			const part = opts.fresh ? null : await fileOf(folder, f.name + '.part');
			const base = before;
			let blob: Blob;
			try {
				blob = await fetchPart(f, part, (n) =>
					opts.onProgress?.({ loaded: Math.min(base + n, total), total })
				);
			} catch (err) {
				const partial = (err as { partial?: Blob }).partial;
				if (partial && !opts.fresh)
					await writeFile([ROOT, pack.id, pack.version, f.name + '.part'], partial).catch(
						() => undefined
					);
				// Keep files already verified in this attempt, without marking the install done.
				if (!opts.fresh) {
					for (let i = 0; i < blobs.length; i++) {
						if (!(blobs[i] instanceof File))
							await writeFile([ROOT, pack.id, pack.version, pack.files[i].name], blobs[i]).catch(
								() => undefined
							);
					}
				}
				throw err;
			}
			const ok = blob.size === f.size && (await sha256(await blob.arrayBuffer())) === f.sha256;
			if (!ok) {
				await remove(folder, f.name + '.part');
				throw new StoreError(`${f.name}: the download is damaged`, 'corrupt');
			}
			blobs.push(blob);
			before += f.size;
		}

		// Fresh download of a damaged copy must not replace a good stored copy: already checked above.
		try {
			await commit(pack, blobs);
			for (const v of await names(packDir)) {
				if (v !== pack.version) await remove(packDir, v);
			}
		} catch (err) {
			// Verified bytes are in hand: the engine can run from memory even if storing failed.
			lastWriteError ??= err instanceof Error ? `${err.name}: ${err.message}` : String(err);
			return asFiles(pack, blobs);
		}
		lastWriteError = null;
		void askPersist();
		void dropDuplicateCaches();
		const stored = await readStored(pack);
		return stored ?? asFiles(pack, blobs);
	});
}

/** Delete every stored version of this pack. Waits for a download of it to finish. */
export async function removeStored(pack: Pick<Pack, 'id'>) {
	const root = await engineRoot();
	if (root) await withLock('kid-chess-engine-' + pack.id, () => remove(root, pack.id));
}

/** Bytes kept in these pack folders, including unfinished downloads. */
export async function storedBytes(ids: string[]): Promise<number> {
	const root = await engineRoot();
	let bytes = 0;
	for (const id of ids) {
		const packDir = root && (await dir(root, id, false));
		if (!packDir) continue;
		for (const v of await names(packDir)) {
			const vd = await dir(packDir, v, false);
			if (!vd) continue;
			for (const n of await names(vd)) bytes += (await fileOf(vd, n))?.size ?? 0;
		}
	}
	return bytes;
}
