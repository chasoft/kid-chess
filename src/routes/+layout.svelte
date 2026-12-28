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
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const tabs: readonly {
		href: '/' | '/progress' | '/profiles' | '/settings';
		label: string;
		icon: IconName;
	}[] = [
		{ href: '/', label: 'Play', icon: 'chess' },
		{ href: '/progress', label: 'Progress', icon: 'chart' },
		{ href: '/profiles', label: 'Profiles', icon: 'users' },
		{ href: '/settings', label: 'Settings', icon: 'settings' }
	];

	let pinError = $state('');

	onMount(() => {
		pwa.init();
		void app.load();
	});

	async function unlock(pin: string) {
		if (!app.active) return;
		const ok = await app.unlock(app.active.id, pin);
		pinError = ok ? '' : 'Wrong PIN, try again!';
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
	<aside class="rail" aria-label="Main navigation">
		<a class="rail-brand" href={resolve('/')} aria-label="Kid Chess home" title="Kid Chess">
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
					<span>{tab.label}</span>
				</a>
			{/each}
		</nav>
		<a
			class="rail-profile"
			href={resolve('/profiles')}
			data-testid="active-profile-rail"
			title={app.active ? app.active.name : 'Create profile'}
		>
			{#if app.active}
				<span style="font-size: 18px; line-height: 1">{app.active.avatar}</span>
				<span class="rail-profile-name">{app.active.name}</span>
			{:else}
				<Icon name="plus" size={16} />
				<span class="rail-profile-name">Player</span>
			{/if}
		</a>
	</aside>

	<!-- Mobile / Portrait Compact Topbar -->
	<header class="topbar">
		<a class="brand" href={resolve('/')} aria-label="Kid Chess home">
			<span class="brand-mark">
				<Icon name="crown" size={17} strokeWidth={2.3} />
			</span>
			<span>Kid Chess</span>
		</a>
		<a class="profile-chip" href={resolve('/profiles')} data-testid="active-profile">
			{#if app.active}
				<span aria-hidden="true">{app.active.avatar}</span>
				<span>{app.active.name}</span>
				{#if app.active.pinHash}<Icon name="lock" size={13} />{/if}
			{:else}
				<Icon name="plus" size={14} />
				<span>New player</span>
			{/if}
		</a>
	</header>

	{#if app.ready && app.locked && app.active}
		<div class="lock-screen">
			<div class="card">
				<PinPad title="Hi {app.active.name}! Enter your PIN" error={pinError} oncomplete={unlock} />
			</div>
		</div>
	{:else}
		<main class="main-area">
			{@render children()}
		</main>
	{/if}

	<!-- Mobile / Portrait Bottom Tabbar -->
	<nav class="tabbar" aria-label="Main">
		{#each tabs as tab (tab.href)}
			<a
				class="tab"
				href={resolve(tab.href)}
				aria-current={isCurrent(tab.href) ? 'page' : undefined}
			>
				<Icon name={tab.icon} size={20} strokeWidth={isCurrent(tab.href) ? 2.3 : 1.9} />
				<span>{tab.label}</span>
			</a>
		{/each}
	</nav>
</div>
