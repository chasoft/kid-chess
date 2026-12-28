import { browser } from '$app/env';

interface BeforeInstallPromptEvent extends Event {
	prompt(): Promise<void>;
	userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

class PwaState {
	canInstall = $state(false);
	installed = $state(false);
	isIOS = $state(false);
	standalone = $state(false);
	online = $state(true);
	offlineReady = $state(false);
	updateReady = $state(false);
	#deferred: BeforeInstallPromptEvent | null = null;
	#waiting: ServiceWorker | null = null;
	#started = false;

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

	#watch(reg: ServiceWorkerRegistration) {
		if (reg.waiting && navigator.serviceWorker.controller) {
			this.#waiting = reg.waiting;
			this.updateReady = true;
		}
		reg.addEventListener('updatefound', () => {
			const worker = reg.installing;
			worker?.addEventListener('statechange', () => {
				if (worker.state === 'installed' && navigator.serviceWorker.controller) {
					this.#waiting = worker;
					this.updateReady = true;
				}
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

	applyUpdate() {
		if (!this.#waiting) return;
		navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), {
			once: true
		});
		this.#waiting.postMessage('SKIP_WAITING');
	}
}

export const pwa = new PwaState();
