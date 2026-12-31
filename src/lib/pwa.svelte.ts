import { browser, version } from '$app/env';

interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type UpdatePhase = 'success' | 'failed' | null;
export type UpdateMode = 'open' | 'press';

const UPDATED_FLAG = 'kid-chess-updated';
const TOAST_MS = 4000;
const MODE_KEY = 'kid-chess-updates';

export const isUpdateMode = (v: unknown): v is UpdateMode => v === 'open' || v === 'press';

/** The URL param wins over the stored choice, like the other settings. */
export function updateMode(): UpdateMode {
	try {
		const q = location.search.match(/[?&]updates=([^&]*)/);
		if (q && isUpdateMode(q[1])) return q[1];
	} catch {
		// ignore
	}
	return storedUpdateMode();
}

export function storedUpdateMode(): UpdateMode {
	try {
		const stored = localStorage.getItem(MODE_KEY);
		if (isUpdateMode(stored)) return stored;
	} catch {
		// ignore
	}
	return 'open';
}

export function storeUpdateMode(mode: UpdateMode) {
	try {
		localStorage.setItem(MODE_KEY, mode);
	} catch {
		// ignore
	}
}

interface WorkerState {
	worker: string;
	chosen: string;
	ready: boolean;
}

/** Ask the controlling worker; resolves null if it does not answer (for example an older worker). */
function ask(message: object, reply: string, ms = 600): Promise<WorkerState | null> {
	const controller = navigator.serviceWorker?.controller;
	if (!controller) return Promise.resolve(null);
	return new Promise((resolve) => {
		const channel = new MessageChannel();
		const timer = setTimeout(() => resolve(null), ms);
		channel.port1.onmessage = (event) => {
			clearTimeout(timer);
			const data = event.data as WorkerState & { type?: string };
			resolve(data?.type === reply ? data : null);
		};
		controller.postMessage(message, [channel.port2]);
	});
}

class PwaState {
	canInstall = $state(false);
	installed = $state(false);
	isIOS = $state(false);
	standalone = $state(false);
	online = $state(true);
	offlineReady = $state(false);
	updatePhase = $state<UpdatePhase>(null);
	/** A newer version is fully cached and active, and this page runs an older one. */
	waiting = $state(false);
	/** Update now is in progress. */
	applying = $state(false);
	nextVersion = $state<{ version: string; builtAt: string } | null>(null);
	#deferred: BeforeInstallPromptEvent | null = null;
	#started = false;
	#reloading = false;
	#startupDone = false;
	#toastTimer: ReturnType<typeof setTimeout> | undefined;

	init() {
		if (!browser || this.#started) return;
		this.#started = true;

		const nav = navigator as Navigator & { standalone?: boolean };
		this.standalone = matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
		this.installed = this.standalone;
		this.isIOS =
			/iPad|iPhone|iPod/.test(navigator.userAgent) ||
			(navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
		this.online = navigator.onLine;

		addEventListener('online', () => (this.online = true));
		addEventListener('offline', () => (this.online = false));
		addEventListener('beforeinstallprompt', (event) => {
			event.preventDefault();
			this.#deferred = event as BeforeInstallPromptEvent;
			this.canInstall = true;
		});
		addEventListener('appinstalled', () => {
			this.installed = true;
			this.canInstall = false;
			this.#deferred = null;
		});

		if ('serviceWorker' in navigator) {
			if (this.#takeUpdatedFlag()) this.#toast('success', 0);

			// Tell the worker which version this page runs, so it never deletes that version's files.
			const report = () =>
				navigator.serviceWorker.controller?.postMessage({ type: 'version', version });
			report();
			navigator.serviceWorker.addEventListener('controllerchange', () => {
				report();
				void this.#refresh();
			});

			void navigator.serviceWorker.ready.then(() => (this.offlineReady = true));
			void navigator.serviceWorker.getRegistration().then((reg) => {
				if (!reg) return;
				this.#watch(reg);
				document.addEventListener('visibilitychange', () => {
					if (document.visibilityState === 'visible' && this.#startupDone)
						void reg.update().catch(() => {});
				});
			});
		}
	}

	/**
	 * Called while the loading screen is up. In "when the app opens" mode, if a newer version
	 * is ready, switch to it and reload once. Otherwise continue with the current version.
	 */
	async startup(): Promise<void> {
		if (!browser || !('serviceWorker' in navigator)) return;
		// Only a worker of this design keeps kid-chess-meta; an older one never answers, so don't wait for it.
		if (!navigator.serviceWorker.controller || !(await caches.keys()).includes('kid-chess-meta')) {
			this.#startupDone = true;
			return;
		}
		const state = await ask({ type: 'state' }, 'state');
		const reg = await navigator.serviceWorker.getRegistration();
		if (state && state.ready && state.chosen !== state.worker && updateMode() === 'open') {
			this.#setBootLabel(state.worker);
			if (await this.#choose(state.worker)) {
				this.#reloadOnce();
				await new Promise(() => {});
			}
			this.#setBootLabel(null);
		}
		this.#startupDone = true;
		await this.#refresh();
		void reg?.update().catch(() => {});
	}

	#setBootLabel(next: string | null) {
		const loader = document.getElementById('boot-loader');
		if (!loader) return;
		const vi = loader.querySelector('.boot-vi');
		const en = loader.querySelector('.boot-en');
		if (vi) vi.textContent = next ? 'Đang cập nhật lên bản ' + next + '…' : 'Đang tải…';
		if (en) en.textContent = next ? 'Updating to version ' + next + '…' : 'Loading…';
	}

	async #choose(v: string): Promise<boolean> {
		const res = await ask({ type: 'choose', version: v }, 'chosen');
		return res?.chosen === v;
	}

	#reloadOnce() {
		if (this.#reloading) return;
		this.#reloading = true;
		try {
			sessionStorage.setItem(UPDATED_FLAG, '1');
		} catch {
			// Storage blocked: still reload, just without the success toast.
		}
		location.reload();
	}

	async #refresh() {
		const state = await ask({ type: 'state' }, 'state');
		this.waiting =
			!!state && state.ready && state.chosen !== state.worker && version !== state.worker;
		if (this.waiting && state) this.nextVersion = { version: state.worker, builtAt: '' };
	}

	/** Update now: switch to the newest version and reload once. */
	async updateNow(): Promise<void> {
		if (!this.waiting || this.applying) return;
		this.applying = true;
		const state = await ask({ type: 'state' }, 'state');
		if (state && (await this.#choose(state.worker))) {
			this.#reloadOnce();
			return;
		}
		this.applying = false;
		this.#toast('failed');
	}

	#takeUpdatedFlag(): boolean {
		try {
			const flagged = sessionStorage.getItem(UPDATED_FLAG) !== null;
			if (flagged) sessionStorage.removeItem(UPDATED_FLAG);
			return flagged;
		} catch {
			return false;
		}
	}

	#toast(phase: UpdatePhase, ms = TOAST_MS) {
		clearTimeout(this.#toastTimer);
		this.updatePhase = phase;
		if (phase && ms > 0) this.#toastTimer = setTimeout(() => (this.updatePhase = null), ms);
	}

	dismissUpdate() {
		clearTimeout(this.#toastTimer);
		this.updatePhase = null;
	}

	#watch(reg: ServiceWorkerRegistration) {
		void this.#refresh();
		reg.addEventListener('updatefound', () => {
			const worker = reg.installing;
			if (!worker) return;
			worker.addEventListener('statechange', () => {
				if (worker.state === 'activated') void this.#refresh();
			});
		});
	}

	async install(): Promise<boolean> {
		if (!this.#deferred) return false;
		await this.#deferred.prompt();
		const { outcome } = await this.#deferred.userChoice;
		this.#deferred = null;
		this.canInstall = false;
		return outcome === 'accepted';
	}
}

export const pwa = new PwaState();
