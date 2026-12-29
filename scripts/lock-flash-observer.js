(() => {
	const state = {
		loaderSeen: false,
		loaderLabel: '',
		lockSeen: false,
		shellBeforeLock: false,
		loaderBeforeLock: false
	};
	window.__kc24 = state;
	const shellSel =
		'.rail, .topbar, .tabbar, .shell, [data-testid="game-chooser"], [data-testid="board-canvas"], [data-testid="active-profile"], [data-testid="active-profile-rail"]';
	const visible = (el) => el && getComputedStyle(el).display !== 'none';
	const check = () => {
		const loader = document.getElementById('boot-loader');
		if (loader) {
			state.loaderSeen = true;
			if (!state.lockSeen) state.loaderBeforeLock = true;
			const vi = loader.querySelector('.boot-vi');
			const en = loader.querySelector('.boot-en');
			if (visible(en)) state.loaderLabel = (en.textContent || '').trim();
			else if (visible(vi)) state.loaderLabel = (vi.textContent || '').trim();
		}
		if (document.querySelector('.lock-screen')) state.lockSeen = true;
		if (!state.lockSeen && document.querySelector(shellSel)) state.shellBeforeLock = true;
	};
	const start = () => {
		check();
		new MutationObserver(check).observe(document, { childList: true, subtree: true });
	};
	if (document.documentElement) start();
	else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
