<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import { app } from '#lib/app.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { profileMenu } from '#lib/profile-menu.svelte.js';
	import { keepParams } from '#lib/url-config.svelte.js';
	import { GUEST_AVATAR } from '#lib/types.js';

	let { testid }: { testid: string } = $props();

	const player = $derived(
		app.guest ? { name: t('switcher.guest'), avatar: GUEST_AVATAR } : app.active
	);
</script>

{#if player}
	<button
		type="button"
		class="profile-chip"
		data-testid={testid}
		aria-haspopup="dialog"
		aria-expanded={!!profileMenu.anchor}
		aria-label={t('switcher.chip', { name: player.name })}
		onclick={(e) => profileMenu.open(e.currentTarget)}
	>
		<span class="chip-avatar" aria-hidden="true">{player.avatar}</span>
		<span class="chip-name">{player.name}</span>
		<Icon name="chevron-down" size={14} />
	</button>
{:else if app.loaded}
	<!-- eslint-disable svelte/no-navigation-without-resolve -->
	<a
		class="profile-chip add"
		data-testid={testid}
		href={keepParams(resolve('/profiles'))}
		onclick={() => profileMenu.requestCreate()}
	>
		<Icon name="plus" size={14} />
		<span class="chip-name">{t('switcher.add')}</span>
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
{/if}

<style>
	.profile-chip {
		display: flex;
		align-items: center;
		gap: 6px;
		position: relative;
		height: 36px;
		min-height: 0;
		min-width: 0;
		padding: 0 10px 0 3px;
		border-radius: 18px;
		border: 1px solid var(--border-strong);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		font-size: 13.5px;
		font-weight: 800;
		text-decoration: none;
		cursor: pointer;
	}
	.profile-chip.add {
		padding-left: 10px;
	}
	.chip-avatar {
		width: 28px;
		height: 28px;
		flex-shrink: 0;
		display: grid;
		place-items: center;
		border-radius: 50%;
		background: var(--accent-soft);
		font-size: 17px;
		line-height: 1;
	}
	.chip-name {
		max-width: 9ch;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.add .chip-name {
		max-width: none;
	}
	/* Same height as the other top bar controls, with a touch-sized hit area. */
	:global(.topbar) .profile-chip {
		height: var(--topbar-button-height);
	}
	:global(.topbar) .profile-chip::after {
		content: '';
		position: absolute;
		inset: -6px 0;
	}
	:global(.topbar) .chip-avatar {
		width: 26px;
		height: 26px;
		font-size: 15px;
	}
</style>
