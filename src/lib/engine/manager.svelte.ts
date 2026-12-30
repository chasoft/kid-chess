import type { GameType } from '#lib/types.js';
import type { EngineController } from './types.js';
import { failure, type EngineStatus } from './status.js';
import { devicePack, jieqiPack, type Pack } from './packs.js';

/** Engines the manager owns. `jieqi` (Cờ Úp) is not a chooser game yet, so it is not in GAMES. */
export type EngineId = GameType | 'jieqi';
import {
	dropDuplicateCaches,
	engineRoot,
	ensureStored,
	storageWriteError,
	storedInfo,
	verifyStored
} from './store.js';

export type DoctorAction = 'restart' | 'check' | 'redownload' | 'update';

export interface DoctorState {
	busy: DoctorAction | null;
	progress: { loaded: number; total: number } | null;
	/** Result of the last action, as a message key suffix. */
	result: 'ok' | 'bad' | 'failed' | null;
	checkedAt: number | null;
	verified: boolean | null;
	testMove: string | null;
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
			verified: null,
			testMove: null
		}
	};
}

const START_FEN: Record<EngineId, string> = {
	jieqi:
		'xxxxkxxxx/9/1x5x1/x1x1x1x1x/9/9/X1X1X1X1X/1X5X1/9/XXXXKXXXX w R2A2C2P5N2B2r2a2c2p5n2b2 0 1',
	chess: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
	xiangqi: 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR w - - 0 1'
};

type Listener = () => void;

/** Owns both engines and their status, shared by Play and Settings. */
class EngineManager {
	records: Record<EngineId, EngineRecord> = $state({
		chess: blank(),
		xiangqi: blank(),
		jieqi: blank()
	});
	private engines: Partial<Record<EngineId, Promise<EngineController>>> = {};
	private instances: Partial<
		Record<EngineId, EngineController & { source?: 'stored' | 'network' }>
	> = {};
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
		return game === 'jieqi' ? jieqiPack() : devicePack(game);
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
				game === 'jieqi'
					? new (await import('./jieqi.js')).JieqiEngine(onStatus)
					: game === 'xiangqi'
						? new (await import('./pikafish.js')).PikafishController(onStatus)
						: new (await import('./stockfish.js')).StockfishEngine(onStatus);
			this.instances[game] = e;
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
		if (root) {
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

	async run(game: EngineId, action: DoctorAction): Promise<void> {
		const rec = this.records[game];
		if (rec.doctor.busy) return;
		rec.doctor = { ...rec.doctor, busy: action, progress: null, result: null };
		this.changed();
		try {
			if (action === 'restart') {
				await this.restart(game);
			} else if (action === 'redownload' || action === 'update') {
				const root = await engineRoot();
				if (!root) throw new Error('OPFS is not available');
				await ensureStored(this.pack(game), {
					fresh: action === 'redownload',
					onProgress: (progress) => {
						rec.doctor = { ...rec.doctor, progress };
						this.changed();
					}
				});
				await this.refreshStored(game);
				// Downloaded and verified, but not stored: say so instead of restarting and calling it damaged.
				if (rec.opfs && !rec.stored) {
					rec.doctor.result = 'failed';
					rec.lastError = {
						message: storageWriteError() ?? 'The engine was downloaded but not saved',
						at: Date.now()
					};
					return;
				}
				await this.restart(game);
			}
			if (action === 'check' || action === 'redownload' || action === 'update') {
				const verified = (await engineRoot()) ? await verifyStored(this.pack(game)) : null;
				rec.doctor.verified = verified;
				rec.doctor.checkedAt = Date.now();
				if (verified === false) {
					await this.refreshStored(game);
					// Nothing usable stored is a storage failure, not a damaged engine.
					if (!rec.stored) {
						rec.doctor.result = 'failed';
						const why = storageWriteError();
						if (why) rec.lastError = { message: why, at: Date.now() };
						return;
					}
					rec.doctor.result = 'bad';
					return;
				}
			}
			const engine = await this.engineFor(game);
			if (action !== 'restart') {
				const move = await engine.bestMove(START_FEN[game], 500);
				rec.doctor.testMove = move;
				rec.doctor.result = move ? 'ok' : 'failed';
			} else {
				rec.doctor.result = 'ok';
			}
		} catch (err) {
			rec.doctor.result = 'failed';
			rec.lastError = { message: err instanceof Error ? err.message : String(err), at: Date.now() };
		} finally {
			rec.doctor = { ...rec.doctor, busy: null };
			await this.refreshStored(game);
		}
	}
}

export const engineManager = new EngineManager();
export { GAMES };
