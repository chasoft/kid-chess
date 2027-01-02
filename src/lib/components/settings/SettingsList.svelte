<script lang="ts">
	import SettingsGroup from './SettingsGroup.svelte';
	import SectionIcon from './SectionIcon.svelte';
	import SoundRow from './SoundRow.svelte';
	import ChooserRow from './ChooserRow.svelte';
	import RowPreview from './RowPreview.svelte';
	import { SECTION_LOOK, sectionTitle } from './look.js';
	import { withSection, type SectionId } from './sections.js';
	import Icon from '#lib/components/Icon.svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { settingApplies } from '#lib/game/catalog.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		wide,
		current,
		onopen
	}: {
		wide: boolean;
		current: SectionId | null;
		onopen: (id: SectionId, event: MouseEvent) => void;
	} = $props();

	function onKey(event: KeyboardEvent) {
		const nav = (event.currentTarget as HTMLElement).closest('nav');
		const links = [...(nav?.querySelectorAll('a') ?? [])];
		const at = links.indexOf(event.target as HTMLAnchorElement);
		if (at < 0) return;
		let next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: links.length - 1 }[event.key];
		if (next === undefined) return;
		event.preventDefault();
		next = (next + links.length) % links.length;
		links[next].focus();
	}
</script>

{#snippet link(id: SectionId)}
	<!-- eslint-disable svelte/no-navigation-without-resolve -->
	<a
		class="s-row"
		href={withSection(resolve('/settings') + page.url.search, id)}
		data-sveltekit-reset="false"
		data-testid="settings-nav-{id}"
		aria-current={current === id ? 'page' : undefined}
		onclick={(event) => onopen(id, event)}
		onkeydown={onKey}
	>
		<SectionIcon {...SECTION_LOOK[id]} />
		<span class="s-label">{sectionTitle(id)}</span>
		{#if !wide}<RowPreview {id} />{/if}
		{#if !wide}<span class="chevron"><Icon name="chevron-right" size={16} /></span>{/if}
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
{/snippet}

<h1 class="sr-only">{t('settings.heading')}</h1>
<nav aria-label={t('settings.heading')} data-testid="settings-nav">
	<SettingsGroup title={wide ? undefined : t('settings.group.general')}>
		{#if wide}
			{@render link('general')}
		{:else}
			{@render link('language')}
			{@render link('mode')}
			<SoundRow>
				{#snippet lead()}<SectionIcon name="volume" color="#be185d" />{/snippet}
			</SoundRow>
		{/if}
	</SettingsGroup>
	<SettingsGroup title={t('settings.group.look')}>
		{@render link('theme')}
		{#if settingApplies('chessPieces')}
			{@render link('chess')}
		{/if}
		{#if settingApplies('xiangqiPieces')}
			{@render link('xiangqi')}
		{/if}
	</SettingsGroup>
	<SettingsGroup title={t('settings.group.playing')}>
		{@render link('board')}
		{#if settingApplies('checkersRules') || settingApplies('goSize')}
			{@render link('rules')}
		{/if}
		{@render link('engines')}
	</SettingsGroup>
	<SettingsGroup title={t('settings.group.app')}>
		{@render link('app')}
		{@render link('about')}
		{#if !wide}
			<ChooserRow>
				{#snippet lead()}<SectionIcon name="actions" color="#15803d" />{/snippet}
			</ChooserRow>
		{/if}
	</SettingsGroup>
</nav>

<style>
	nav {
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	a[aria-current='page'] {
		box-shadow: inset 0 0 0 2px var(--accent);
		background: var(--accent-soft);
	}
	.chevron {
		display: inline-flex;
		color: var(--muted);
	}
</style>
