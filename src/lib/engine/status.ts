/** Where an engine is on its way to being usable. `basic` is the weaker built-in Xiangqi engine. */
export type EngineStatus =
	| { phase: 'download'; loaded: number; total: number }
	| { phase: 'starting' }
	| { phase: 'ready' }
	| { phase: 'basic' }
	| { phase: 'failed'; reason: 'offline' | 'stalled' | 'error' };

export type StatusListener = (status: EngineStatus) => void;

export class StalledError extends Error {}

export function failure(err: unknown): EngineStatus {
	if (typeof navigator !== 'undefined' && navigator.onLine === false)
		return { phase: 'failed', reason: 'offline' };
	return { phase: 'failed', reason: err instanceof StalledError ? 'stalled' : 'error' };
}

/** Rejects when `start` goes `ms` without finishing or reporting progress through `alive`. */
export function failWhenStalled<T>(
	start: (alive: () => void) => Promise<T>,
	ms: number,
	label: string
): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		let timer: ReturnType<typeof setTimeout>;
		const alive = () => {
			clearTimeout(timer);
			timer = setTimeout(() => reject(new StalledError(label)), ms);
		};
		alive();
		start(alive)
			.then(resolve, reject)
			.finally(() => clearTimeout(timer));
	});
}

/** Reads a file to the end so the browser cache has it, reporting bytes on the way. */
export async function download(
	url: string,
	bytes: number,
	onProgress: (loaded: number, total: number) => void
): Promise<void> {
	const res = await fetch(url);
	if (!res.ok || !res.body) throw new Error(`${url}: HTTP ${res.status}`);
	const reader = res.body.getReader();
	let loaded = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return;
		loaded += value.byteLength;
		onProgress(loaded, Math.max(loaded, bytes));
	}
}
