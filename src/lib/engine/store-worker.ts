// Writes one OPFS file with a sync access handle, the one write path that works in
// Safari 15.2+ as well as Chrome and Firefox (createWritable only came to Safari in 26).
// Sync access handles exist only in dedicated workers.

interface SyncAccess {
	write(data: Uint8Array, options?: { at?: number }): unknown;
	truncate(size: number): unknown;
	flush(): unknown;
	close(): unknown;
}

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

interface Scope {
	onmessage: ((event: MessageEvent) => void) | null;
	postMessage(message: unknown): void;
	document?: unknown;
}

const scope = globalThis as unknown as Scope;
// Only inside the worker, not when a unit test imports writeSync.
if (typeof scope.document === 'undefined' && typeof scope.postMessage === 'function') {
	scope.onmessage = (
		event: MessageEvent<{ id: number; handle: FileSystemFileHandle; data: ArrayBuffer }>
	) => {
		const { id, handle, data } = event.data;
		void writeSync(
			handle as unknown as { createSyncAccessHandle(): Promise<SyncAccess> },
			data
		).then(
			() => scope.postMessage({ id, ok: true }),
			(err: unknown) =>
				scope.postMessage({
					id,
					ok: false,
					message: err instanceof Error ? err.message : String(err)
				})
		);
	};
}
