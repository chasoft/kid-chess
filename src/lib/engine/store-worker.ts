// Writes one OPFS file with a sync access handle, the one write path that works in
// Safari 15.2+ as well as Chrome and Firefox (createWritable only came to Safari in 26).
// Sync access handles exist only in dedicated workers.
//
// The worker gets path segments, never a file handle: Safari before 26 cannot send
// FileSystemHandle objects to a worker (DataCloneError). It is a classic worker built
// from this source, so it does not depend on module worker support.

interface SyncAccess {
	write(data: Uint8Array, options?: { at?: number }): unknown;
	truncate(size: number): unknown;
	flush(): unknown;
	close(): unknown;
}

type Dir = {
	getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<Dir>;
	getFileHandle(
		name: string,
		options?: { create?: boolean }
	): Promise<{ createSyncAccessHandle(): Promise<SyncAccess> }>;
	removeEntry(name: string): Promise<void>;
};

/** Older Safari returned promises from truncate, flush and close; awaiting handles both. */
export async function writeSync(
	handle: { createSyncAccessHandle(): Promise<SyncAccess> },
	data: ArrayBuffer
) {
	const access = await handle.createSyncAccessHandle();
	try {
		await access.truncate(0);
		const bytes = new Uint8Array(data);
		let at = 0;
		while (at < bytes.byteLength) {
			const n = await access.write(bytes.subarray(at), { at });
			// Some versions return nothing when they wrote everything.
			if (typeof n !== 'number') break;
			if (n === 0) throw new Error('Storage write made no progress');
			at += n;
		}
		await access.flush();
	} finally {
		await access.close();
	}
}

async function folder(segments: string[], create: boolean): Promise<Dir> {
	let dir = (await navigator.storage.getDirectory()) as unknown as Dir;
	for (const segment of segments) dir = await dir.getDirectoryHandle(segment, { create });
	return dir;
}

/** Write segments (folders..., file name) and data. On failure the file is removed, never left empty or half. */
export async function writeAtPath(segments: string[], data: ArrayBuffer) {
	const dir = await folder(segments.slice(0, -1), true);
	const name = segments[segments.length - 1];
	try {
		const handle = await dir.getFileHandle(name, { create: true });
		await writeSync(handle, data);
	} catch (err) {
		await dir.removeEntry(name).catch(() => undefined);
		throw err;
	}
}

export const STORE_WORKER_SOURCE = `
self.onmessage = async (event) => {
	const msg = event.data;
	if (!msg || msg.type !== 'write') return;
	try {
		let dir = await navigator.storage.getDirectory();
		for (const segment of msg.segments.slice(0, -1)) dir = await dir.getDirectoryHandle(segment, { create: true });
		const name = msg.segments[msg.segments.length - 1];
		try {
			const handle = await dir.getFileHandle(name, { create: true });
			const access = await handle.createSyncAccessHandle();
			try {
				await access.truncate(0);
				const bytes = new Uint8Array(msg.data);
				let at = 0;
				while (at < bytes.byteLength) {
					const n = await access.write(bytes.subarray(at), { at });
					if (typeof n !== 'number') break;
					if (n === 0) throw new Error('Storage write made no progress');
					at += n;
				}
				await access.flush();
			} finally {
				await access.close();
			}
		} catch (err) {
			await dir.removeEntry(name).catch(() => undefined);
			throw err;
		}
		self.postMessage({ id: msg.id, ok: true });
	} catch (err) {
		self.postMessage({ id: msg.id, ok: false, message: err && err.name ? err.name + ': ' + err.message : String(err) });
	}
};
`;
