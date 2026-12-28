<script lang="ts">
	import './layout.css';
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { resolve } from '$app/paths';
	import { app } from '#lib/app.svelte.js';
	import { pwa } from '#lib/pwa.svelte.js';
	import PinPad from '#lib/components/PinPad.svelte';
	import UpdateBanner from '#lib/components/UpdateBanner.svelte';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	const tabs = [
		{ href: '/', label: 'Play', ico: '♟️' },
		{ href: '/progress', label: 'Progress', ico: '📈' },
		{ href: '/profiles', label: 'Profiles', ico: '🧒' },
		{ href: '/settings', label: 'Settings', ico: '⚙️' }
	] as const;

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
	<header class="topbar">
		<a class="brand" href={resolve('/')} aria-label="Kid Chess home">
			<img src="/icons/icon.svg" alt="" width="40" height="40" />
			<span>Kid Chess</span>
		</a>
		<a class="profile-chip" href={resolve('/profiles')} data-testid="active-profile">
			{#if app.active}
				<span aria-hidden="true">{app.active.avatar}</span>
				<span>{app.active.name}</span>
				{#if app.active.pinHash}<span aria-label="PIN protected">🔒</span>{/if}
			{:else}
				<span>➕ New player</span>
			{/if}
		</a>
	</header>

	{#if app.ready && app.locked && app.active}
		<div class="lock-screen">
			<div class="card">
				<PinPad
					title="{app.active.avatar} Hi {app.active.name}! Enter your PIN"
					error={pinError}
					oncomplete={unlock}
				/>
			</div>
		</div>
	{:else}
		<main>
			{@render children()}
		</main>
	{/if}

	<nav class="tabbar" aria-label="Main">
		{#each tabs as tab (tab.href)}
			<a
				class="tab"
				href={resolve(tab.href)}
				aria-current={isCurrent(tab.href) ? 'page' : undefined}
			>
				<span class="ico" aria-hidden="true">{tab.ico}</span>
				<span>{tab.label}</span>
			</a>
		{/each}
	</nav>
</div>
