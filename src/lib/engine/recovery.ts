/** A search that stopped answering: the worker died or went silent. */
export class EngineDied extends Error {}

/** Longest silence during a search before the engine counts as hung. Searches take about a second. */
export const SILENCE_MS = 8000;

export function isStopped(err: unknown): boolean {
	return err instanceof Error && /stopped|abort/i.test(err.message);
}

/**
 * Runs a search. When the worker dies or goes silent, restart it once and search again.
 * A stop, a new game or an undo rejects with "stopped" and is never retried.
 */
export async function withRecovery<T>(
	search: () => Promise<T>,
	restart: () => Promise<void>,
	onFail: (err: unknown) => void
): Promise<T> {
	try {
		return await search();
	} catch (err) {
		if (!(err instanceof EngineDied)) throw err;
		try {
			await restart();
			return await search();
		} catch (again) {
			if (!isStopped(again)) onFail(again);
			throw again;
		}
	}
}

/** Rejects with EngineDied when nothing calls alive() for ms, or when died() rejects. */
export function watchSearch<T>(
	run: Promise<T>,
	ms: number,
	bind: (alive: () => void, die: (err: Error) => void) => void
): Promise<T> {
	return new Promise<T>((resolve, reject) => {
		let timer: ReturnType<typeof setTimeout>;
		let done = false;
		const finish = (fn: () => void) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			fn();
		};
		const alive = () => {
			clearTimeout(timer);
			timer = setTimeout(() => finish(() => reject(new EngineDied('Engine went silent'))), ms);
		};
		bind(alive, (err) => finish(() => reject(new EngineDied(err.message))));
		alive();
		run.then(
			(v) => finish(() => resolve(v)),
			(e) => finish(() => reject(e instanceof Error ? e : new Error(String(e))))
		);
	});
}
