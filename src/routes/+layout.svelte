<script lang="ts">
	import ProfileChip from '#lib/components/ProfileChip.svelte';
	import ProfileList from '#lib/components/ProfileList.svelte';
	import ProfileSwitcher from '#lib/components/ProfileSwitcher.svelte';
	import { pinFade, pinRise, reducedMotion } from '#lib/pinMotion.js';
	import './layout.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { app } from '#lib/app.svelte.js';
	import { pwa } from '#lib/pwa.svelte.js';
	import Icon from '#lib/components/Icon.svelte';
	import NavIcon from '#lib/components/NavIcon.svelte';
	import BgArt from '#lib/components/BgArt.svelte';
	import PinPad from '#lib/components/PinPad.svelte';
	import UpdateBanner from '#lib/components/UpdateBanner.svelte';
	import UpdateNotice from '#lib/components/UpdateNotice.svelte';
	import GamePicker from '#lib/components/GamePicker.svelte';
	import { afterNavigate, beforeNavigate, preloadCode } from '$app/navigation';
	import { playHeader } from '#lib/play-header.svelte.js';
	import { applyLocale, t } from '#lib/i18n/index.svelte.js';
	import {
		config,
		keepParams,
		chooserHref,
		focusMode,
		preparePopstateConfig,
		resetConfigParams,
		syncConfigAfterNavigate
	} from '#lib/url-config.svelte.js';
	import { isGameType, type GameType, type Profile } from '#lib/types.js';
	import { withSection } from '#lib/components/settings/sections.js';

	import { applyTheme } from '#lib/themes.js';
	import { applyColorMode } from '#lib/color-mode.js';
	import { applyPieceStyle } from '#lib/board/pieces.js';
	import { applyXiangqiBoardStyle, applyXiangqiPieceStyle } from '#lib/board/xiangqi-styles.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const tabs: readonly {
		href: '/' | '/library' | '/progress' | '/profiles' | '/settings';
		label: 'nav.play' | 'nav.library' | 'nav.progress' | 'nav.profiles' | 'nav.settings';
		icon: 'play' | 'library' | 'progress' | 'profiles' | 'settings';
	}[] = [
		{ href: '/', label: 'nav.play', icon: 'play' },
		{ href: '/library', label: 'nav.library', icon: 'library' },
		{ href: '/progress', label: 'nav.progress', icon: 'progress' },
		{ href: '/profiles', label: 'nav.profiles', icon: 'profiles' },
		{ href: '/settings', label: 'nav.settings', icon: 'settings' }
	];

	const AVATAR_COLORS = [
		'#ea580c',
		'#475569',
		'#ca8a04',
		'#16a34a',
		'#7c3aed',
		'#d97706',
		'#0284c7',
		'#db2777',
		'#4f46e5',
		'#0891b2'
	];
	const AVATAR_LIST = ['🦊', '🐼', '🦁', '🐸', '🦄', '🐯', '🐧', '🐙', '🤖', '🚀'];
	const profileColor = $derived(
		AVATAR_COLORS[Math.max(0, AVATAR_LIST.indexOf(app.active?.avatar ?? ''))]
	);
	const artGame = $derived(
		page.url.pathname === '/' && !page.url.searchParams.has('game')
			? 'both'
			: config.game === 'xiangqi'
				? 'xiangqi'
				: 'chess'
	);

	let pinError = $state('');
	/** The lock screen shows the player list instead of the PIN pad. */
	let choosingPlayer = $state(false);
	const onChooser = $derived(page.url.pathname === '/' && !page.url.searchParams.has('game'));

	function playAs({ id }: Profile) {
		choosingPlayer = false;
		pinError = '';
		if (id === app.activeId) return;
		app.switchTo(id);
		void resetConfigParams();
	}

	function playAsGuest() {
		choosingPlayer = false;
		pinError = '';
		app.playAsGuest();
		void resetConfigParams();
	}

	// Play stays mounted once visited, hidden on other pages, so the game and board are kept.
	const onPlay = $derived(page.url.pathname === '/');
	let playVisited = $state(false);
	// Loaded on demand so the Play code is not part of the startup files.
	const loadPlay = () => import('#lib/components/PlayPage.svelte');
	let PlayPage = $state.raw<Awaited<ReturnType<typeof loadPlay>>['default'] | null>(null);
	let playLoading = false;
	let playFailed = $state(false);
	async function loadPlayPage() {
		playLoading = true;
		playFailed = false;
		try {
			PlayPage = (await loadPlay()).default;
		} catch {
			playFailed = true;
		}
		playLoading = false;
	}
	$effect(() => {
		if (onPlay && app.ready) {
			playVisited = true;
			if (!PlayPage && !playLoading) void loadPlayPage();
		}
	});

	// Load the other pages' code while idle so opening them paints at once.
	onMount(() => {
		const preload = () => {
			for (const id of ['/', '/library', '/progress', '/profiles', '/settings'] as const)
				void preloadCode(id);
		};
		if (typeof requestIdleCallback === 'function') requestIdleCallback(preload, { timeout: 4000 });
		else setTimeout(preload, 2000);
	});

	// Apply the URL-resolved appearance config whenever it (or the stored fallback) changes.
	$effect(() => {
		if (!app.ready) return;
		applyTheme(config.theme);
		applyPieceStyle(config.pieces);
		applyXiangqiPieceStyle(config.xqpieces);
		applyXiangqiBoardStyle(config.xqboard);
		applyLocale(config.lang);
		applyColorMode(config.scheme);
	});

	beforeNavigate(({ type, willUnload }) => {
		if (!willUnload && type === 'popstate') preparePopstateConfig();
	});
	afterNavigate(({ type }) => {
		void syncConfigAfterNavigate(type);
	});

	$effect(() => {
		if (!app.ready) return;
		const loader = document.getElementById('boot-loader');
		if (!loader) return;
		(window as Window & { __kcBootDone?: () => void }).__kcBootDone?.();
		if (!app.locked) {
			loader.remove();
			return;
		}
		loader.classList.add('boot-leave');
		const ms = reducedMotion() ? 60 : 220;
		const timer = window.setTimeout(() => loader.remove(), ms);
		return () => window.clearTimeout(timer);
	});

	onMount(() => {
		pwa.init();
		void pwa
			.startup()
			.catch(() => {})
			.then(() => app.load());

		// Native-app lock: block iOS/iPadOS Safari pinch-zoom gestures and Ctrl/Cmd+wheel zoom.
		const stopGesture = (e: Event) => e.preventDefault();
		const stopPinch = (e: TouchEvent) => {
			if (e.touches.length > 1) e.preventDefault();
		};
		const stopWheelZoom = (e: WheelEvent) => {
			if (e.ctrlKey || e.metaKey) e.preventDefault();
		};
		document.addEventListener('gesturestart', stopGesture, { passive: false });
		document.addEventListener('gesturechange', stopGesture, { passive: false });
		document.addEventListener('gestureend', stopGesture, { passive: false });
		document.addEventListener('touchmove', stopPinch, { passive: false });
		window.addEventListener('wheel', stopWheelZoom, { passive: false });

		return () => {
			document.removeEventListener('gesturestart', stopGesture);
			document.removeEventListener('gesturechange', stopGesture);
			document.removeEventListener('gestureend', stopGesture);
			document.removeEventListener('touchmove', stopPinch);
			window.removeEventListener('wheel', stopWheelZoom);
		};
	});

	async function unlock(pin: string) {
		if (!app.active) return;
		const ok = await app.unlock(app.active.id, pin);
		pinError = ok ? '' : t('lock.wrongPin');
	}

	// The Library uses `game` for its own game switch, so remember what Play last showed
	// and give that back to links that leave the Library.
	const LIBRARY_KEYS = ['shelf', 'book', 'g', 'path', 'view', 'tab', 'tag', 'page', 'q'];
	const PLAY_GAME_KEY = 'kid-chess-play-game';
	function storedPlayGame(): string | null {
		try {
			const g = sessionStorage.getItem(PLAY_GAME_KEY);
			return isGameType(g) ? g : null;
		} catch {
			return null;
		}
	}
	let playGame = $state<string | null>(null);
	$effect(() => {
		if (page.url.pathname !== '/') {
			if (playGame === null) playGame = storedPlayGame();
			return;
		}
		const g = page.url.searchParams.get('game');
		playGame = isGameType(g) ? g : null;
		try {
			if (playGame) sessionStorage.setItem(PLAY_GAME_KEY, playGame);
			else sessionStorage.removeItem(PLAY_GAME_KEY);
		} catch {
			// ignore
		}
	});
	function navHref(href: string): string {
		let url = keepParams(href);
		// The open settings section is not carried to other pages, and the Settings tab opens the list.
		const settings = resolve('/settings');
		if (href === settings || page.url.pathname === settings) url = withSection(url, null);
		if (!page.url.pathname.startsWith('/library') || href.startsWith('/library')) return url;
		const [path, query = ''] = url.split('?');
		const p = new URL('http://x/?' + query).searchParams;
		for (const k of LIBRARY_KEYS) p.delete(k);
		if (href === '/') {
			if (playGame) p.set('game', playGame);
			else p.delete('game');
		}
		const q = p.toString();
		return q ? path + '?' + q : path;
	}

	function isCurrent(href: string) {
		return href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
	}
</script>

<svelte:head>
	<link rel="icon" href="/icons/icon.svg" type="image/svg+xml" />
	{#if app.locked}
		<title>aChess</title>
	{/if}
</svelte:head>

{#if !app.ready}
	<!-- Boot loader in app.html stays until the lock state is known. -->
{:else if app.locked && app.active}
	<BgArt game={config.game === 'xiangqi' ? 'xiangqi' : 'chess'} />
	<div
		class="lock-screen"
		role="main"
		data-testid="lock-screen"
		in:pinFade={{ duration: 220 }}
		out:pinFade
	>
		<div class="card" in:pinRise data-testid="lock-card">
			{#if choosingPlayer}
				<h2 class="lock-title">{t('switcher.title')}</h2>
				<ProfileList onpick={playAs} onguest={playAsGuest} />
			{:else}
				<PinPad
					title={t('lock.greeting', { name: app.active.name })}
					error={pinError}
					oncomplete={unlock}
					avatar={app.active.avatar}
					color={profileColor}
				/>
				<button
					type="button"
					class="btn not-you"
					data-testid="lock-not-you"
					onclick={() => (choosingPlayer = true)}
				>
					<Icon name="switch-user" size={16} />
					<span>{t('switcher.notYou')}</span>
				</button>
			{/if}
		</div>
	</div>
{:else}
	<BgArt game={artGame} />
	<div class={['shell', { focus: focusMode.on && page.url.pathname === '/' }]}>
		<UpdateBanner />

		<!-- Desktop / iPad Landscape Left Navigation Rail -->
		<aside class="rail" aria-label={t('nav.main')}>
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a class="rail-brand" href={chooserHref()} aria-label={t('nav.home')} title="aChess">
				<img class="brand-logo" src="/icons/icon.svg" alt="" width="40" height="40" />
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			<nav class="rail-nav">
				{#each tabs as tab (tab.href)}
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a
						class="rail-item nav-{tab.icon}"
						href={navHref(resolve(tab.href))}
						aria-current={isCurrent(tab.href) ? 'page' : undefined}
					>
						<NavIcon name={tab.icon} size={32} />
						<span>{t(tab.label)}</span>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{/each}
			</nav>
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<UpdateNotice where="desktop" />
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</aside>

		<!-- Mobile / Portrait Compact Topbar -->
		<header class="topbar">
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a class="brand" href={chooserHref()} aria-label={t('nav.home')}>
				<span class="brand-mark">
					<img class="brand-logo" src="/icons/icon.svg" alt="" width="28" height="28" />
				</span>
				<span>aChess</span>
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{#if playHeader.active && page.url.pathname === '/' && page.url.searchParams.has('game')}
				<div class="topbar-play">
					<GamePicker
						game={playHeader.gameType}
						testid="mobile-game-toggle"
						onpick={(next: GameType | 'all') => {
							if (next !== 'all') playHeader.chooseGame(next);
						}}
					/>
				</div>
			{/if}
			<div class="topbar-end">
				{#if onChooser}<ProfileChip testid="profile-chip-bar" />{/if}
				{#if playHeader.active && page.url.pathname === '/' && page.url.searchParams.has('game')}
					<button
						type="button"
						class="actions-toggle"
						data-testid="actions-toggle"
						aria-expanded={playHeader.actionsOpen}
						aria-controls="play-actions"
						onclick={() => (playHeader.actionsOpen = !playHeader.actionsOpen)}
					>
						<Icon name="actions" size={16} />
						<span>{t('play.actions')}</span>
					</button>
				{/if}
			</div>
			<UpdateNotice where="phone" />
		</header>

		<main class="main-area">
			{#if playVisited}
				<div class="play-keep" hidden={!onPlay} inert={!onPlay} data-testid="play-keep">
					{#if PlayPage}<PlayPage active={onPlay} />
					{:else if playFailed}
						<div class="load-failed" data-testid="play-load-failed">
							<p>{t('app.loadFailed')}</p>
							<button
								type="button"
								class="btn"
								data-testid="play-load-retry"
								onclick={loadPlayPage}
							>
								{t('library.retry')}
							</button>
						</div>
					{/if}
				</div>
			{/if}
			{#if !onPlay}{@render children()}{/if}
		</main>

		<!-- Mobile / Portrait Bottom Tabbar -->
		<nav class="tabbar" aria-label={t('nav.main')}>
			{#each tabs as tab (tab.href)}
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a
					class="tab nav-{tab.icon}"
					href={navHref(resolve(tab.href))}
					aria-current={isCurrent(tab.href) ? 'page' : undefined}
				>
					<NavIcon name={tab.icon} size={30} />
					<span>{t(tab.label)}</span>
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/each}
		</nav>
		<ProfileSwitcher />
	</div>
{/if}

<style>
	.play-keep {
		flex: 1;
		min-height: 0;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.play-keep[hidden] {
		display: none;
	}
	.lock-title {
		margin: 0 0 12px;
		font-size: 17px;
		font-weight: 800;
		text-align: center;
	}
	.not-you {
		display: flex;
		width: fit-content;
		margin: 12px auto 0;
	}
	.load-failed {
		margin: auto;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		font-weight: 700;
	}
	.load-failed .btn {
		padding: 6px 12px;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface);
	}
	/* Keep the existing bar height; smaller visible controls leave room above and below. */
	.topbar {
		--topbar-button-height: 32px;
		gap: 8px;
	}
	.topbar-play {
		display: flex;
		align-items: center;
		margin-left: auto;
		min-width: 0;
	}
	.topbar .actions-toggle,
	.topbar-play :global(.trigger),
	.topbar :global(.update-notice.phone .notice-icon) {
		position: relative;
		height: var(--topbar-button-height);
		min-height: 0;
		padding-top: 0;
		padding-bottom: 0;
	}
	/* Invisible hit areas keep touch targets usable without changing the layout. */
	.topbar .actions-toggle::after,
	.topbar-play :global(.trigger::after),
	.topbar :global(.update-notice.phone .notice-icon::after) {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: max(calc(100% + 2px), 44px);
		height: 44px;
		transform: translate(-50%, -50%);
	}
	/* Extend the outer buttons away from their neighbours. */
	.topbar :global(.update-notice.phone .notice-icon::after) {
		left: auto;
		right: -1px;
		transform: translateY(-50%);
	}
	.topbar .actions-toggle::after {
		left: -1px;
		transform: translateY(-50%);
	}
	/* The gift button floats centred by default; put it in the row before the game picker. */
	.topbar :global(.update-notice.phone) {
		position: static;
		display: flex;
		align-items: center;
		transform: none;
		order: 1;
		margin-left: auto;
	}
	.topbar:has(:global(.update-notice.phone)) .topbar-play {
		margin-left: 0;
	}
	.topbar-play {
		order: 2;
	}
	.topbar-end {
		order: 3;
	}
	.topbar :global(.update-notice.phone .notice-icon) {
		width: var(--topbar-button-height);
	}
	/* In a game the bar is full, so the gift stays icon-only. */
	.topbar:has(.topbar-play) :global(.update-notice.phone .notice-label) {
		display: none;
	}
	/* With the profile chip, the gift sits just before it. */
	.topbar:has(.topbar-end :global(.profile-chip)) :global(.update-notice.phone) {
		order: 2;
		margin-left: auto;
	}
	.topbar:has(:global(.update-notice.phone)):has(.topbar-end :global(.profile-chip)) .topbar-end {
		margin-left: 0;
	}
	/* Alone in the bar, it sits at the right edge with its label. */
	.topbar:not(:has(.topbar-play, .profile-chip)) :global(.update-notice.phone) {
		order: 4;
	}
	.topbar:not(:has(.topbar-play)) :global(.update-notice.phone .notice-icon) {
		width: auto;
		gap: 6px;
		padding: 0 10px 0 8px;
		font: inherit;
		font-size: 13px;
		font-weight: 700;
		white-space: nowrap;
	}
	.topbar:not(:has(.topbar-play)) :global(.update-notice.phone .notice-art) {
		width: 22px;
		height: 22px;
	}
</style>
