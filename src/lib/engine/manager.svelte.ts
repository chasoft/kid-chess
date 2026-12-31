import type { GameType } from '#lib/types.js';
import type { EngineController } from './types.js';
import { failure, type EngineStatus } from './status.js';
import { devicePack, jieqiPack, katagoPack, rapfiPack, type Pack } from './packs.js';

/** Engines the manager owns. `jieqi` (Cờ Úp) is not a chooser game yet, so it is not in GAMES. */
export type EngineId = GameType;
import {
	dropDuplicateCaches,
	engineRoot,
	ensureStored,
	storageWriteError,
	storedInfo,
	verifyStored
} from './store.js';

export type DoctorAction = 'check' | 'redownload' | 'update';

export interface DoctorState {
	busy: DoctorAction | null;
	progress: { loaded: number; total: number } | null;
	/** Result of the last action, as a message key suffix. */
	result: 'saved' | 'checked' | 'bad' | 'failed' | null;
	checkedAt: number | null;
	verified: boolean | null;
}

export interface EngineRecord {
	status: EngineStatus | null;
	source: 'stored' | 'network' | null;
	lastError: { message: string; at: number } | null;
	storedVersion: string | null;
	stored: boolean;
	bytes: number;
	opfs: boolean;
	doctor: DoctorState;
}

const GAMES: GameType[] = ['chess', 'xiangqi'];

function blank(): EngineRecord {
	return {
		status: null,
		source: null,
		lastError: null,
		storedVersion: null,
		stored: false,
		bytes: 0,
		opfs: true,
		doctor: {
			busy: null,
			progress: null,
			result: null,
			checkedAt: null,
			verified: null
		}
	};
}

type Listener = () => void;

/** Owns both engines and their status, shared by Play and Settings. */
class EngineManager {
	records: Record<EngineId, EngineRecord> = $state({
		chess: blank(),
		xiangqi: blank(),
		jieqi: blank(),
		gomoku: blank(),
		checkers: blank(),
		go: blank()
	});
	private engines: Partial<Record<EngineId, Promise<EngineController>>> = {};
	private listeners = new Set<Listener>();
	version = 0;

	subscribe(fn: Listener): () => void {
		this.listeners.add(fn);
		return () => this.listeners.delete(fn);
	}

	private changed() {
		this.version++;
		for (const fn of this.listeners) fn();
	}

	pack(game: EngineId): Pack {
		if (game === 'jieqi') return jieqiPack();
		if (game === 'gomoku') return rapfiPack();
		if (game === 'go') return katagoPack();
		if (game === 'checkers')
			return { game: 'checkers', id: 'rapid-draughts', version: '2.0.1', files: [] };
		return devicePack(game);
	}

	private setStatus(game: EngineId, status: EngineStatus) {
		const rec = this.records[game];
		rec.status = status;
		if (status.phase === 'failed') {
			rec.lastError = { message: status.reason, at: Date.now() };
		}
		this.changed();
	}

	engineFor(game: EngineId): Promise<EngineController> {
		this.engines[game] ??= (async () => {
			this.setStatus(game, { phase: 'starting' });
			const onStatus = (status: EngineStatus) => this.setStatus(game, status);
			const e =
				game === 'go'
					? new (await import('./katago.js')).KatagoEngine(onStatus)
					: game === 'checkers'
						? new (await import('./draughts.js')).DraughtsEngine(onStatus)
						: game === 'gomoku'
							? new (await import('./rapfi.js')).RapfiEngine(onStatus)
							: game === 'jieqi'
								? new (await import('./jieqi.js')).JieqiEngine(onStatus)
								: game === 'xiangqi'
									? new (await import('./pikafish.js')).PikafishController(onStatus)
									: new (await import('./stockfish.js')).StockfishEngine(onStatus);
			await e.init();
			const rec = this.records[game];
			rec.source = e.source;
			if (e.source === 'network') rec.opfs = !!(await engineRoot());
			await this.refreshStored(game);
			return e;
		})().catch((err) => {
			delete this.engines[game];
			if (this.records[game].status?.phase !== 'failed') this.setStatus(game, failure(err));
			this.records[game].lastError = {
				message: err instanceof Error ? err.message : String(err),
				at: Date.now()
			};
			this.changed();
			throw err;
		});
		return this.engines[game];
	}

	async refreshStored(game: EngineId) {
		const rec = this.records[game];
		const root = await engineRoot();
		rec.opfs = !!root;
		if (game === 'checkers') {
			rec.stored = true;
			rec.storedVersion = '2.0.1';
		} else if (root) {
			const info = await storedInfo(this.pack(game));
			rec.stored = info.stored;
			rec.storedVersion = info.version;
			rec.bytes = info.bytes;
			if (info.stored) void dropDuplicateCaches();
		}
		this.changed();
	}

	async restart(game: EngineId) {
		const old = this.engines[game];
		delete this.engines[game];
		(await old?.catch(() => null))?.terminate();
		this.records[game].status = null;
		await this.engineFor(game);
	}

	/** Doctor actions only touch stored files. No doctor action starts an engine. */
	async run(game: EngineId, action: DoctorAction): Promise<void> {
		const rec = this.records[game];
		if (rec.doctor.busy) return;
		rec.doctor = { ...rec.doctor, busy: action, progress: null, result: null };
		this.changed();
		try {
			const root = await engineRoot();
			if (action === 'redownload' || action === 'update') {
				if (!root) throw new Error('OPFS is not available');
				await ensureStored(this.pack(game), {
					fresh: action === 'redownload',
					onProgress: (progress) => {
						rec.doctor = { ...rec.doctor, progress };
						this.changed();
					}
				});
				await this.refreshStored(game);
				if (rec.opfs && !rec.stored) {
					rec.doctor.result = 'failed';
					rec.lastError = {
						message: storageWriteError() ?? 'The engine was downloaded but not saved',
						at: Date.now()
					};
					return;
				}
				// A running engine keeps its old files; stop it so the next game loads the new ones.
				await this.stop(game);
			}
			const verified = root ? await verifyStored(this.pack(game)) : null;
			rec.doctor.verified = verified;
			rec.doctor.checkedAt = Date.now();
			if (verified === false) {
				await this.refreshStored(game);
				if (!rec.stored) {
					rec.doctor.result = 'failed';
					const why = storageWriteError();
					if (why) rec.lastError = { message: why, at: Date.now() };
					return;
				}
				rec.doctor.result = 'bad';
				return;
			}
			rec.doctor.result = action === 'check' ? 'checked' : 'saved';
		} catch (err) {
			rec.doctor.result = 'failed';
			rec.lastError = { message: err instanceof Error ? err.message : String(err), at: Date.now() };
		} finally {
			rec.doctor = { ...rec.doctor, busy: null };
			await this.refreshStored(game);
		}
	}

	/** Stop a running engine without starting one. */
	private async stop(game: EngineId) {
		const old = this.engines[game];
		if (!old) return;
		delete this.engines[game];
		(await old.catch(() => null))?.terminate();
		this.records[game].status = null;
		this.changed();
	}
}

export const engineManager = new EngineManager();
export { GAMES };
