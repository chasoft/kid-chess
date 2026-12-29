<script lang="ts">
	import { pinFade, pinRise, reducedMotion } from '#lib/pinMotion.js';
	import './layout.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { app } from '#lib/app.svelte.js';
	import { pwa } from '#lib/pwa.svelte.js';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import PinPad from '#lib/components/PinPad.svelte';
	import UpdateBanner from '#lib/components/UpdateBanner.svelte';
	import UpdateNotice from '#lib/components/UpdateNotice.svelte';
	import { preloadCode } from '$app/navigation';
	import { playHeader } from '#lib/play-header.svelte.js';
	import { applyLocale, t } from '#lib/i18n/index.svelte.js';
	import { config, keepParams, chooserHref } from '#lib/url-config.svelte.js';
	import { applyTheme } from '#lib/themes.js';
	import { applyColorMode } from '#lib/color-mode.js';
	import { applyPieceStyle } from '#lib/board/pieces.js';
	import { applyXiangqiBoardStyle, applyXiangqiPieceStyle } from '#lib/board/xiangqi-styles.js';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const tabs: readonly {
		href: '/' | '/progress' | '/profiles' | '/settings';
		label: 'nav.play' | 'nav.progress' | 'nav.profiles' | 'nav.settings';
		icon: IconName;
	}[] = [
		{ href: '/', label: 'nav.play', icon: 'chess' },
		{ href: '/progress', label: 'nav.progress', icon: 'chart' },
		{ href: '/profiles', label: 'nav.profiles', icon: 'users' },
		{ href: '/settings', label: 'nav.settings', icon: 'settings' }
	];

	let pinError = $state('');

	// Play stays mounted once visited, hidden on other pages, so the game and board are kept.
	const onPlay = $derived(page.url.pathname === '/');
	let playVisited = $state(false);
	// Loaded on demand so the Play code is not part of the startup files.
	const loadPlay = () => import('#lib/components/PlayPage.svelte');
	let PlayPage = $state.raw<Awaited<ReturnType<typeof loadPlay>>['default'] | null>(null);
	$effect(() => {
		if (onPlay && app.ready) {
			playVisited = true;
			if (!PlayPage) void loadPlay().then((m) => (PlayPage = m.default));
		}
	});

	// Load the other pages' code while idle so opening them paints at once.
	onMount(() => {
		const preload = () => {
			for (const id of ['/', '/progress', '/profiles', '/settings'] as const) void preloadCode(id);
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
		applyColorMode(config.mode);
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

	function isCurrent(href: string) {
		return href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href);
	}
</script>

<svelte:head>
	<link rel="icon" href="/icons/icon.svg" type="image/svg+xml" />
	{#if app.locked}
		<title>Kid Chess</title>
	{/if}
</svelte:head>

{#if !app.ready}
	<!-- Boot loader in app.html stays until the lock state is known. -->
{:else if app.locked && app.active}
	<div
		class="lock-screen"
		role="main"
		data-testid="lock-screen"
		in:pinFade={{ duration: 220 }}
		out:pinFade
	>
		<div class="card" in:pinRise data-testid="lock-card">
			<PinPad
				title={t('lock.greeting', { name: app.active.name })}
				error={pinError}
				oncomplete={unlock}
			/>
		</div>
	</div>
{:else}
	<div class="shell">
		<UpdateBanner />

		<!-- Desktop / iPad Landscape Left Navigation Rail -->
		<aside class="rail" aria-label={t('nav.main')}>
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a class="rail-brand" href={chooserHref()} aria-label={t('nav.home')} title="Kid Chess">
				<Icon name="crown" size={22} strokeWidth={2.2} />
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			<nav class="rail-nav">
				{#each tabs as tab (tab.href)}
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a
						class="rail-item"
						href={keepParams(resolve(tab.href))}
						aria-current={isCurrent(tab.href) ? 'page' : undefined}
					>
						<Icon name={tab.icon} size={20} strokeWidth={isCurrent(tab.href) ? 2.3 : 1.9} />
						<span>{t(tab.label)}</span>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{/each}
			</nav>
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				class="rail-profile"
				href={keepParams(resolve('/profiles'))}
				data-testid="active-profile-rail"
				title={app.active ? app.active.name : t('nav.createProfile')}
			>
				{#if app.active}
					<span style="font-size: 18px; line-height: 1">{app.active.avatar}</span>
					<span class="rail-profile-name">{app.active.name}</span>
				{:else}
					<Icon name="plus" size={16} />
					<span class="rail-profile-name">{t('nav.player')}</span>
				{/if}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			<UpdateNotice where="desktop" />
		</aside>

		<!-- Mobile / Portrait Compact Topbar -->
		<header class="topbar">
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a class="brand" href={chooserHref()} aria-label={t('nav.home')}>
				<span class="brand-mark">
					<Icon name="crown" size={17} strokeWidth={2.3} />
				</span>
				<span>Kid Chess</span>
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{#if playHeader.active && page.url.pathname === '/' && page.url.searchParams.has('game')}
				<div class="topbar-play">
					<button
						type="button"
						class="game-toggle"
						data-testid="mobile-game-toggle"
						data-game={playHeader.gameType}
						aria-label={playHeader.gameType === 'chess'
							? t('game.switchToXiangqi')
							: t('game.switchToChess')}
						title={playHeader.gameType === 'chess'
							? t('game.tapForXiangqi')
							: t('game.tapForChess')}
						onclick={() => playHeader.toggleGame()}
					>
						<Icon name={playHeader.gameType === 'chess' ? 'chess' : 'xiangqi'} size={16} />
						<span class="game-toggle-label">
							{playHeader.gameType === 'chess' ? t('game.chess') : t('game.xiangqi')}
						</span>
					</button>
				</div>
			{/if}
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				class="profile-chip"
				href={keepParams(resolve('/profiles'))}
				data-testid="active-profile"
				aria-label={app.active ? app.active.name : t('nav.newPlayer')}
			>
				{#if app.active}
					<span aria-hidden="true">{app.active.avatar}</span>
					<span class="profile-chip-label">{app.active.name}</span>
					{#if app.active.pinHash}<Icon name="lock" size={13} />{/if}
				{:else}
					<Icon name="plus" size={14} />
					<span class="profile-chip-label">{t('nav.newPlayer')}</span>
				{/if}
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			<UpdateNotice where="phone" />
		</header>

		<main class="main-area">
			{#if playVisited}
				<div class="play-keep" hidden={!onPlay} inert={!onPlay} data-testid="play-keep">
					{#if PlayPage}<PlayPage active={onPlay} />{/if}
				</div>
			{/if}
			{#if !onPlay}{@render children()}{/if}
		</main>

		<!-- Mobile / Portrait Bottom Tabbar -->
		<nav class="tabbar" aria-label={t('nav.main')}>
			{#each tabs as tab (tab.href)}
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a
					class="tab"
					href={keepParams(resolve(tab.href))}
					aria-current={isCurrent(tab.href) ? 'page' : undefined}
				>
					<Icon name={tab.icon} size={20} strokeWidth={isCurrent(tab.href) ? 2.3 : 1.9} />
					<span>{t(tab.label)}</span>
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/each}
		</nav>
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
	.topbar-play {
		display: flex;
		align-items: center;
		gap: 6px;
		margin-left: auto;
		min-width: 0;
	}
	.game-toggle {
		height: 36px;
		padding: 0 10px;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		font-weight: 700;
		white-space: nowrap;
		flex-shrink: 0;
	}
	.game-toggle:active {
		background: var(--accent-soft);
	}
	@media (max-width: 430px) {
		:global(.topbar .profile-chip-label) {
			display: none;
		}
		:global(.topbar .profile-chip) {
			padding: 4px 8px;
		}
	}
</style>
