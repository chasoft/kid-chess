import { browser } from '$app/env';

interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type UpdatePhase = 'success' | 'failed' | null;

const UPDATED_FLAG = 'kid-chess-updated';
const TOAST_MS = 4000;
const TAKEOVER_MS = 2000;
// Asking while the old worker still serves this page's startup files can delay the switch by 30 s.
const SETTLE_MS = 300;
const RELOAD_FLAG = 'kid-chess-update-reload';

class PwaState {
	canInstall = $state(false);
	installed = $state(false);
	isIOS = $state(false);
	standalone = $state(false);
	online = $state(true);
	offlineReady = $state(false);
	updatePhase = $state<UpdatePhase>(null);
	/** A new version is fully downloaded and waiting. */
	waiting = $state(false);
	/** Update now is in progress. */
	applying = $state(false);
	blocked = $state(false);
	nextVersion = $state<{ version: string; builtAt: string } | null>(null);
	#deferred: BeforeInstallPromptEvent | null = null;
	#started = false;
	#reloading = false;
	#startupDone = false;
	#registration: ServiceWorkerRegistration | null = null;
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
			if (this.#takeUpdatedFlag()) this.#toast('success');

			// A page already in use never reloads on its own. Only startup and Update now reload.
			navigator.serviceWorker.addEventListener('message', (event) => {
				if (event.data === 'UPDATE_BLOCKED') this.blocked = true;
			});

			void navigator.serviceWorker.ready.then(() => (this.offlineReady = true));
			void navigator.serviceWorker.getRegistration().then((reg) => {
				if (!reg) return;
				this.#registration = reg;
				this.#watch(reg);
				document.addEventListener('visibilitychange', () => {
					if (document.visibilityState === 'visible' && this.#startupDone)
						void reg.update().catch(() => {});
				});
			});
		}
	}

	/**
	 * Called while the loading screen is up. If a downloaded version is waiting and this is
	 * the only open window, apply it and reload once. Otherwise continue with this version.
	 */
	async startup(): Promise<void> {
		if (!browser || !('serviceWorker' in navigator)) return;
		try {
			if (sessionStorage.getItem(RELOAD_FLAG)) {
				sessionStorage.removeItem(RELOAD_FLAG);
				this.#startupDone = true;
				return;
			}
		} catch {
			// ignore
		}
		const reg = await navigator.serviceWorker.getRegistration();
		const waiting = reg?.waiting;
		if (!waiting || !navigator.serviceWorker.controller) {
			this.#startupDone = true;
			void reg?.update().catch(() => {});
			return;
		}
		this.#setBootLabel(true);
		const took = await this.#takeOver(waiting);
		if (took) {
			this.#reloadOnce();
			await new Promise(() => {});
		}
		this.#setBootLabel(false);
		this.#startupDone = true;
		this.#refreshWaiting();
		void reg?.update().catch(() => {});
	}

	#setBootLabel(updating: boolean) {
		const loader = document.getElementById('boot-loader');
		if (!loader) return;
		const vi = loader.querySelector('.boot-vi');
		const en = loader.querySelector('.boot-en');
		if (vi) vi.textContent = updating ? 'Đang cập nhật…' : 'Đang tải…';
		if (en) en.textContent = updating ? 'Updating…' : 'Loading…';
	}

	async #takeOver(worker: ServiceWorker): Promise<boolean> {
		this.blocked = false;
		if (document.readyState !== 'complete')
			await new Promise((resolve) => addEventListener('load', resolve, { once: true }));
		await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
		return new Promise((resolve) => {
			const timer = setTimeout(() => finish(false), TAKEOVER_MS);
			const onChange = () => finish(true);
			const onMsg = (event: MessageEvent) => {
				if (event.data === 'UPDATE_BLOCKED') finish(false);
			};
			const finish = (ok: boolean) => {
				clearTimeout(timer);
				navigator.serviceWorker.removeEventListener('controllerchange', onChange);
				navigator.serviceWorker.removeEventListener('message', onMsg);
				resolve(ok);
			};
			navigator.serviceWorker.addEventListener('controllerchange', onChange);
			navigator.serviceWorker.addEventListener('message', onMsg);
			try {
				worker.postMessage('SKIP_WAITING');
			} catch {
				finish(false);
			}
		});
	}

	#reloadOnce() {
		if (this.#reloading) return;
		this.#reloading = true;
		try {
			sessionStorage.setItem(UPDATED_FLAG, '1');
			sessionStorage.setItem(RELOAD_FLAG, '1');
		} catch {
			// Storage blocked: still reload, just without the success toast.
		}
		location.reload();
	}

	#refreshWaiting() {
		const waiting = !!this.#registration?.waiting && !!navigator.serviceWorker.controller;
		this.waiting = waiting;
		if (waiting) void this.#loadNextVersion();
	}

	async #loadNextVersion() {
		try {
			const res = await fetch('/version.json', { cache: 'no-store' });
			if (!res.ok) return;
			const data = (await res.json()) as { version?: string; builtAt?: string };
			if (data.version) this.nextVersion = { version: data.version, builtAt: data.builtAt ?? '' };
		} catch {
			// Offline: the popover works without the number.
		}
	}

	/** Update now: the only in-session path that activates the waiting version and reloads. */
	async updateNow(): Promise<void> {
		const waiting = this.#registration?.waiting;
		if (!waiting || this.applying) return;
		this.applying = true;
		this.blocked = false;
		const took = await this.#takeOver(waiting);
		if (took) {
			this.#reloadOnce();
			return;
		}
		this.applying = false;
		if (!this.blocked) this.#toast('failed');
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
		this.#refreshWaiting();
		reg.addEventListener('updatefound', () => {
			const worker = reg.installing;
			if (!worker) return;
			worker.addEventListener('statechange', () => {
				if (worker.state === 'installed') this.#refreshWaiting();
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
