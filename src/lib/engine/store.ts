/**
 * Engine files kept in the Origin Private File System (OPFS).
 *
 * kid-chess-engines/<pack id>/<version>/<file>   verified files
 * kid-chess-engines/<pack id>/<version>/<file>.part   download in progress
 *
 * A file becomes current only after its size and SHA-256 match the build manifest,
 * so a half or broken file is never used. Older versions go only after the new one is verified.
 */
import type { Pack, PackFile } from './packs.js';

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

async function writeFile(dir: FileSystemDirectoryHandle, name: string, data: Blob | BufferSource) {
	const handle = await dir.getFileHandle(name, { create: true });
	const writable = await handle.createWritable();
	await writable.write(data);
	await writable.close();
}

async function remove(dir: FileSystemDirectoryHandle, name: string) {
	await dir.removeEntry(name, { recursive: true }).catch(() => undefined);
}

async function names(dir: FileSystemDirectoryHandle): Promise<string[]> {
	const out: string[] = [];
	for await (const name of dir.keys()) out.push(name);
	return out;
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

async function hashFile(file: File): Promise<string> {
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

/** What is stored for this pack, without hashing. */
export async function storedInfo(pack: Pack): Promise<StoredInfo> {
	const root = await engineRoot();
	const packDir = root && (await dir(root, pack.id, false));
	if (!packDir) return { version: null, stored: false, bytes: 0 };
	const versions = await names(packDir);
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

/** Full check: size and SHA-256 of every stored file of the current version. */
export async function verifyStored(pack: Pack): Promise<boolean> {
	const root = await engineRoot();
	const packDir = root && (await dir(root, pack.id, false));
	const current = packDir && (await dir(packDir, pack.version, false));
	if (!current) return false;
	for (const f of pack.files) {
		const file = await fileOf(current, f.name);
		if (!file || file.size !== f.size) return false;
		if ((await hashFile(file)) !== f.sha256) return false;
	}
	return true;
}

/** Files of the stored current version, or null. */
export async function readStored(pack: Pack): Promise<File[] | null> {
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

/**
 * Make sure the current version of this pack is stored and verified.
 * Resolves with the stored files. Throws StoreError.
 */
export async function ensureStored(pack: Pack, opts: EnsureOptions = {}): Promise<File[]> {
	const root = await engineRoot();
	if (!root) throw new StoreError('OPFS is not available', 'unavailable');
	return withLock('kid-chess-engine-' + pack.id, async () => {
		const packDir = await dir(root, pack.id, true);
		if (!packDir) throw new StoreError('OPFS folder failed', 'unavailable');
		if (!opts.fresh) {
			const have = await readStored(pack);
			if (have) return have;
		}
		const staging = await dir(packDir, opts.fresh ? pack.version + '-next' : pack.version, true);
		if (!staging) throw new StoreError('OPFS folder failed', 'unavailable');
		const total = pack.files.reduce((n, f) => n + f.size, 0);
		let before = 0;
		for (const f of pack.files) {
			const done = !opts.fresh && (await sizeOk(staging, f));
			if (done) {
				const file = (await fileOf(staging, f.name))!;
				if ((await hashFile(file)) === f.sha256) {
					before += f.size;
					opts.onProgress?.({ loaded: before, total });
					continue;
				}
				await remove(staging, f.name);
			}
			const part = await fileOf(staging, f.name + '.part');
			const base = before;
			let blob: Blob;
			try {
				blob = await fetchPart(f, opts.fresh ? null : part, (n) =>
					opts.onProgress?.({ loaded: Math.min(base + n, total), total })
				);
			} catch (err) {
				const partial = (err as { partial?: Blob }).partial;
				if (partial && !opts.fresh)
					await writeFile(staging, f.name + '.part', partial).catch(() => undefined);
				throw err;
			}
			const ok = blob.size === f.size && (await sha256(await blob.arrayBuffer())) === f.sha256;
			if (!ok) {
				await remove(staging, f.name + '.part');
				throw new StoreError(`${f.name}: the download is damaged`, 'corrupt');
			}
			// Temp name first, then the real name, so a crash never leaves a half file under the real name.
			await writeFile(staging, f.name + '.tmp', blob);
			const tmp = (await fileOf(staging, f.name + '.tmp'))!;
			await writeFile(staging, f.name, tmp);
			await remove(staging, f.name + '.tmp');
			await remove(staging, f.name + '.part');
			before += f.size;
		}
		if (opts.fresh) {
			const target = await dir(packDir, pack.version, true);
			if (!target) throw new StoreError('OPFS folder failed', 'unavailable');
			for (const f of pack.files) {
				const file = (await fileOf(staging, f.name))!;
				await writeFile(target, f.name + '.tmp', file);
				await writeFile(target, f.name, (await fileOf(target, f.name + '.tmp'))!);
				await remove(target, f.name + '.tmp');
			}
			await remove(packDir, pack.version + '-next');
		}
		for (const v of await names(packDir)) {
			if (v !== pack.version) await remove(packDir, v);
		}
		void askPersist();
		void dropDuplicateCaches();
		const stored = await readStored(pack);
		if (!stored) throw new StoreError('Stored engine is incomplete', 'corrupt');
		return stored;
	});
}

/** Delete every stored version of this pack. */
export async function removeStored(pack: Pack) {
	const root = await engineRoot();
	if (root) await remove(root, pack.id);
}
