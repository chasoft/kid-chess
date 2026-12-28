import { browser } from '$app/env';

interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type UpdatePhase = 'updating' | 'success' | 'failed' | null;

const UPDATED_FLAG = 'kid-chess-updated';
const TOAST_MS = 4000;

class PwaState {
	canInstall = $state(false);
	installed = $state(false);
	isIOS = $state(false);
	standalone = $state(false);
	online = $state(true);
	offlineReady = $state(false);
	updatePhase = $state<UpdatePhase>(null);
	#deferred: BeforeInstallPromptEvent | null = null;
	#started = false;
	#hadController = false;
	#reloading = false;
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
			this.#hadController = !!navigator.serviceWorker.controller;
			if (this.#takeUpdatedFlag()) this.#toast('success');

			navigator.serviceWorker.addEventListener('controllerchange', () => {
				// First install claims the page: remember it, never reload for it.
				if (!this.#hadController) {
					this.#hadController = true;
					return;
				}
				if (this.#reloading) return;
				this.#reloading = true;
				try {
					sessionStorage.setItem(UPDATED_FLAG, '1');
				} catch {
					// Storage blocked: still reload, just without the success toast.
				}
				location.reload();
			});

			void navigator.serviceWorker.ready.then(() => (this.offlineReady = true));
			void navigator.serviceWorker.getRegistration().then((reg) => {
				if (!reg) return;
				this.#watch(reg);
				// Pick up new deployments while the app stays open (installed PWAs especially).
				setInterval(() => void reg.update().catch(() => {}), 60 * 60 * 1000);
				document.addEventListener('visibilitychange', () => {
					if (document.visibilityState === 'visible') void reg.update().catch(() => {});
				});
			});
		}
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

	#activate(worker: ServiceWorker) {
		if (!this.#hadController) return;
		this.#toast('updating', 0);
		worker.addEventListener('statechange', () => {
			if (worker.state === 'redundant' && !this.#reloading) this.#toast('failed');
		});
		try {
			worker.postMessage('SKIP_WAITING');
		} catch {
			this.#toast('failed');
		}
	}

	#watch(reg: ServiceWorkerRegistration) {
		if (reg.waiting) this.#activate(reg.waiting);
		reg.addEventListener('updatefound', () => {
			const worker = reg.installing;
			if (!worker || !this.#hadController) return;
			this.#toast('updating', 0);
			worker.addEventListener('statechange', () => {
				if (worker.state === 'installed') this.#activate(worker);
				else if (worker.state === 'redundant' && !this.#reloading) this.#toast('failed');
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
