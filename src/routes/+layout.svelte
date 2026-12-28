<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { app } from '#lib/app.svelte.js';
	import { pwa } from '#lib/pwa.svelte.js';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import PinPad from '#lib/components/PinPad.svelte';
	import UpdateBanner from '#lib/components/UpdateBanner.svelte';
	import { playHeader } from '#lib/play-header.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';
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

	onMount(() => {
		pwa.init();
		void app.load();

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
</svelte:head>

<div class="shell">
	<UpdateBanner />

	<!-- Desktop / iPad Landscape Left Navigation Rail -->
	<aside class="rail" aria-label={t('nav.main')}>
		<a class="rail-brand" href={resolve('/')} aria-label={t('nav.home')} title="Kid Chess">
			<Icon name="crown" size={22} strokeWidth={2.2} />
		</a>
		<nav class="rail-nav">
			{#each tabs as tab (tab.href)}
				<a
					class="rail-item"
					href={resolve(tab.href)}
					aria-current={isCurrent(tab.href) ? 'page' : undefined}
				>
					<Icon name={tab.icon} size={20} strokeWidth={isCurrent(tab.href) ? 2.3 : 1.9} />
					<span>{t(tab.label)}</span>
				</a>
			{/each}
		</nav>
		<a
			class="rail-profile"
			href={resolve('/profiles')}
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
	</aside>

	<!-- Mobile / Portrait Compact Topbar -->
	<header class="topbar">
		<a class="brand" href={resolve('/')} aria-label={t('nav.home')}>
			<span class="brand-mark">
				<Icon name="crown" size={17} strokeWidth={2.3} />
			</span>
			<span>Kid Chess</span>
		</a>
		{#if playHeader.active && page.url.pathname === '/'}
			<div class="topbar-play">
				<button
					type="button"
					class="game-toggle"
					data-testid="mobile-game-toggle"
					data-game={playHeader.gameType}
					aria-label={playHeader.gameType === 'chess'
						? t('game.switchToXiangqi')
						: t('game.switchToChess')}
					title={playHeader.gameType === 'chess' ? t('game.tapForXiangqi') : t('game.tapForChess')}
					onclick={() => playHeader.toggleGame()}
				>
					<Icon name={playHeader.gameType === 'chess' ? 'chess' : 'xiangqi'} size={16} />
					<span class="game-toggle-label">
						{playHeader.gameType === 'chess' ? t('game.chess') : t('game.xiangqi')}
					</span>
				</button>
			</div>
		{/if}
		<a class="profile-chip" href={resolve('/profiles')} data-testid="active-profile">
			{#if app.active}
				<span aria-hidden="true">{app.active.avatar}</span>
				<span class="profile-chip-label">{app.active.name}</span>
				{#if app.active.pinHash}<Icon name="lock" size={13} />{/if}
			{:else}
				<Icon name="plus" size={14} />
				<span class="profile-chip-label">{t('nav.newPlayer')}</span>
			{/if}
		</a>
	</header>

	{#if app.ready && app.locked && app.active}
		<div class="lock-screen">
			<div class="card">
				<PinPad
					title={t('lock.greeting', { name: app.active.name })}
					error={pinError}
					oncomplete={unlock}
				/>
			</div>
		</div>
	{:else}
		<main class="main-area">
			{@render children()}
		</main>
	{/if}

	<!-- Mobile / Portrait Bottom Tabbar -->
	<nav class="tabbar" aria-label={t('nav.main')}>
		{#each tabs as tab (tab.href)}
			<a
				class="tab"
				href={resolve(tab.href)}
				aria-current={isCurrent(tab.href) ? 'page' : undefined}
			>
				<Icon name={tab.icon} size={20} strokeWidth={isCurrent(tab.href) ? 2.3 : 1.9} />
				<span>{t(tab.label)}</span>
			</a>
		{/each}
	</nav>
</div>

<style>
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
