import type { GameType } from '#lib/types.js';
import type { EngineController } from './types.js';
import { failure, type EngineStatus } from './status.js';
import {
	devicePack,
	edaxPack,
	fairyPack,
	jieqiPack,
	katagoPack,
	rapfiPack,
	storeIds,
	type Pack
} from './packs.js';

/** Engines the manager owns. `jieqi` (Cờ Úp) is not a chooser game yet, so it is not in GAMES. */
export type EngineId = GameType;
import {
	dropDuplicateCaches,
	engineRoot,
	ensureStored,
	removeStored,
	storageWriteError,
	storedBytes,
	storedInfo,
	verifyStored
} from './store.js';

export type DoctorAction = 'check' | 'redownload' | 'update' | 'remove';

export interface DoctorState {
	busy: DoctorAction | null;
	progress: { loaded: number; total: number } | null;
	/** Result of the last action, as a message key suffix. */
	result: 'saved' | 'checked' | 'removed' | 'bad' | 'failed' | null;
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
	/** Bytes saved for every build of this engine. */
	savedBytes: number;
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
		savedBytes: 0,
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

/** One started engine. Closing it rejects `ready`, even while it is still starting. */
interface Running {
	ready: Promise<EngineController>;
	controller: EngineController | null;
	closed: boolean;
	close: () => void;
}

/**
 * Owns the engines and their status, shared by Play and Settings.
 * Only one engine is in memory at a time: phones and iPads run out when several stay loaded.
 */
class EngineManager {
	records: Record<EngineId, EngineRecord> = $state({
		chess: blank(),
		xiangqi: blank(),
		jieqi: blank(),
		gomoku: blank(),
		checkers: blank(),
		go: blank(),
		othello: blank(),
		shogi: blank(),
		backgammon: blank()
	});
	private running: Partial<Record<EngineId, Running>> = {};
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
		if (game === 'othello') return edaxPack();
		if (game === 'shogi') return fairyPack();
		if (game === 'backgammon')
			return { game: 'backgammon', id: 'backgammon-builtin', version: '1.0.0', files: [] };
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

	/** The running engine for this game. Starting one stops every other engine first. */
	engineFor(game: EngineId): Promise<EngineController> {
		const current = this.running[game];
		if (current) return current.ready;
		for (const other of Object.keys(this.running) as EngineId[]) this.stop(other);

		let reject: (err: Error) => void = () => {};
		const closed = new Promise<never>((_, r) => (reject = r));
		const run: Running = {
			ready: closed,
			controller: null,
			closed: false,
			close: () => {
				run.closed = true;
				run.controller?.terminate();
				reject(new Error('Engine stopped'));
			}
		};
		this.running[game] = run;
		run.ready = Promise.race([this.boot(game, run), closed]).catch((err) => {
			if (run.closed) throw err;
			run.close();
			delete this.running[game];
			if (this.records[game].status?.phase !== 'failed') this.setStatus(game, failure(err));
			this.records[game].lastError = {
				message: err instanceof Error ? err.message : String(err),
				at: Date.now()
			};
			this.changed();
			throw err;
		});
		return run.ready;
	}

	private async boot(game: EngineId, run: Running): Promise<EngineController> {
		this.setStatus(game, { phase: 'starting' });
		// A stopped engine may still report progress or a late failure: ignore it.
		const onStatus = (status: EngineStatus) => {
			if (!run.closed) this.setStatus(game, status);
		};
		const e = await this.create(game, onStatus);
		if (run.closed) throw new Error('Engine stopped');
		run.controller = e;
		await e.init();
		if (run.closed) throw new Error('Engine stopped');
		const rec = this.records[game];
		rec.source = e.source;
		if (e.source === 'network') rec.opfs = !!(await engineRoot());
		await this.refreshStored(game);
		return e;
	}

	private async create(game: EngineId, onStatus: (status: EngineStatus) => void) {
		if (game === 'go') return new (await import('./katago.js')).KatagoEngine(onStatus);
		if (game === 'othello') return new (await import('./edax.js')).EdaxEngine(onStatus);
		if (game === 'shogi') return new (await import('./fairy.js')).FairyEngine(onStatus);
		if (game === 'backgammon')
			return new (await import('./backgammon.js')).BackgammonEngine(onStatus);
		if (game === 'checkers') return new (await import('./draughts.js')).DraughtsEngine(onStatus);
		if (game === 'gomoku') return new (await import('./rapfi.js')).RapfiEngine(onStatus);
		if (game === 'jieqi') return new (await import('./jieqi.js')).JieqiEngine(onStatus);
		if (game === 'xiangqi') return new (await import('./pikafish.js')).PikafishController(onStatus);
		return new (await import('./stockfish.js')).StockfishEngine(onStatus);
	}

	async refreshStored(game: EngineId) {
		const rec = this.records[game];
		const root = await engineRoot();
		rec.opfs = !!root;
		if (game === 'checkers') {
			rec.stored = true;
			rec.storedVersion = '2.0.1';
		} else if (game === 'backgammon') {
			rec.stored = true;
			rec.storedVersion = '1.0.0';
		} else if (root) {
			const info = await storedInfo(this.pack(game));
			rec.stored = info.stored;
			rec.storedVersion = info.version;
			rec.bytes = info.bytes;
			rec.savedBytes = await storedBytes(storeIds(game));
			if (info.stored) void dropDuplicateCaches();
		}
		this.changed();
	}

	async restart(game: EngineId) {
		this.stop(game);
		await this.engineFor(game);
	}

	/** Delete this engine from the device and from memory. It downloads again when next played. */
	async remove(game: EngineId): Promise<void> {
		const rec = this.records[game];
		if (rec.doctor.busy) return;
		rec.doctor = { ...rec.doctor, busy: 'remove', progress: null, result: null };
		this.stop(game);
		this.changed();
		try {
			for (const id of storeIds(game)) await removeStored({ id });
			await dropDuplicateCaches();
			await this.refreshStored(game);
			const left = rec.savedBytes > 0;
			if (!left) rec.lastError = null;
			rec.doctor = {
				...rec.doctor,
				result: left ? 'failed' : 'removed',
				verified: null,
				checkedAt: null
			};
		} catch (err) {
			rec.doctor.result = 'failed';
			rec.lastError = { message: err instanceof Error ? err.message : String(err), at: Date.now() };
		} finally {
			rec.doctor = { ...rec.doctor, busy: null };
			this.changed();
		}
	}

	/** Doctor actions only touch stored files. No doctor action starts an engine. */
	async run(game: EngineId, action: Exclude<DoctorAction, 'remove'>): Promise<void> {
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
				this.stop(game);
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

	/** Stop a running engine and free its memory, without starting one. */
	stop(game: EngineId): void {
		const run = this.running[game];
		if (!run) return;
		delete this.running[game];
		run.close();
		this.records[game].status = null;
		this.changed();
	}
}

export const engineManager = new EngineManager();
export { GAMES };
