<script lang="ts">
	import '#lib/components/settings/settings.css';
	import SettingsList from '#lib/components/settings/SettingsList.svelte';
	import GeneralPane from '#lib/components/settings/GeneralPane.svelte';
	import ThemePane from '#lib/components/settings/ThemePane.svelte';
	import ChessPane from '#lib/components/settings/ChessPane.svelte';
	import XiangqiPane from '#lib/components/settings/XiangqiPane.svelte';
	import BoardPane from '#lib/components/settings/BoardPane.svelte';
	import RulesPane from '#lib/components/settings/RulesPane.svelte';
	import AppPane from '#lib/components/settings/AppPane.svelte';
	import AboutPane from '#lib/components/settings/AboutPane.svelte';
	import EngineDetails from '#lib/components/EngineDetails.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { parseSection, withSection, type SectionId } from '#lib/components/settings/sections.js';
	import { sectionTitle } from '#lib/components/settings/look.js';
	import { MediaQuery } from 'svelte/reactivity';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { t } from '#lib/i18n/index.svelte.js';

	// Same width at which the side rail appears.
	const wide = new MediaQuery('min-width: 900px');

	const requested = $derived(parseSection(page.url.searchParams.get('tab')));
	// A phone starts on the list; a wide screen always has a section open beside it.
	const section = $derived.by<SectionId | null>(() => {
		if (!wide.current) return requested;
		if (!requested || requested === 'language' || requested === 'mode') return 'general';
		return requested;
	});

	// Whether the list is the previous history entry, so Back can return to it.
	let pushed = false;
	let opened: SectionId | null = null;

	const plainClick = (e: MouseEvent) =>
		e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

	function onOpen(id: SectionId, event: MouseEvent) {
		if (!plainClick(event)) return;
		opened = id;
		pushed = !requested || pushed;
	}

	function onBack(event: MouseEvent) {
		if (!pushed || !plainClick(event)) return;
		event.preventDefault();
		pushed = false;
		history.back();
	}

	afterNavigate(() => {
		if (wide.current || requested || !opened) return;
		document.querySelector<HTMLElement>(`[data-testid=settings-nav-${opened}]`)?.focus();
		opened = null;
	});

	let body: HTMLDivElement | undefined = $state();
	$effect(() => {
		if (section !== 'engines' || !body) return;
		const id = page.url.hash.slice(1);
		if (!id.startsWith('engine-')) return;
		const row = document.getElementById(id);
		if (!(row instanceof HTMLDetailsElement)) return;
		row.open = true;
		row.scrollIntoView({ block: 'nearest' });
	});
</script>

<svelte:head><title>{t('settings.title')}</title></svelte:head>

<div class="settings-page">
	<div class="list-pane" hidden={!wide.current && !!section}>
		<SettingsList wide={wide.current} current={section} onopen={onOpen} />
	</div>

	{#if section}
		{#key section}
			<div class="page-scroll page-body" bind:this={body}>
				<div class="detail" data-testid="settings-detail" data-section={section}>
					<header>
						{#if !wide.current}
							<!-- eslint-disable svelte/no-navigation-without-resolve -->
							<a
								class="back"
								href={withSection(resolve('/settings') + page.url.search, null)}
								data-sveltekit-replacestate
								data-sveltekit-reset="false"
								data-testid="settings-back"
								onclick={onBack}
							>
								<Icon name="arrow-left" size={18} />
								<span>{t('settings.heading')}</span>
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{/if}
						<h2
							tabindex="-1"
							{@attach (el: HTMLElement) => (wide.current ? undefined : el.focus())}
						>
							{sectionTitle(section)}
						</h2>
					</header>

					{#if section === 'general'}
						<GeneralPane />
					{:else if section === 'language' || section === 'mode'}
						<GeneralPane only={section} />
					{:else if section === 'theme'}
						<ThemePane />
					{:else if section === 'chess'}
						<ChessPane />
					{:else if section === 'xiangqi'}
						<XiangqiPane />
					{:else if section === 'board'}
						<BoardPane />
					{:else if section === 'rules'}
						<RulesPane />
					{:else if section === 'engines'}
						<section data-testid="engines-section"><EngineDetails /></section>
					{:else if section === 'about'}
						<AboutPane />
					{:else}
						<AppPane chooser={wide.current} />
					{/if}
				</div>
			</div>
		{/key}
	{/if}
</div>

<style>
	.settings-page {
		flex: 1;
		min-height: 0;
		display: flex;
	}
	.list-pane {
		flex: 1;
		min-width: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: 16px 16px 24px;
	}
	.list-pane[hidden] {
		display: none;
	}
	/* Children keep their height so the pane scrolls instead of squashing them. */
	.list-pane > :global(*) {
		flex-shrink: 0;
	}
	.page-scroll {
		min-width: 0;
		padding: 12px 16px 24px;
	}
	.detail {
		display: flex;
		flex-direction: column;
		gap: 16px;
		width: 100%;
		max-width: 640px;
		margin: 0 auto;
	}
	header {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
	.back {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 44px;
		/* Mixed with the text colour so it stays readable on dark themes. */
		color: color-mix(in srgb, var(--accent) 45%, var(--text));
		font-weight: 400;
		text-decoration: none;
	}
	h2 {
		margin: 0;
		font-size: 20px;
		font-weight: 400;
	}
	h2:focus {
		outline: none;
	}

	@media (min-width: 900px) {
		.list-pane {
			flex: 0 0 260px;
			border-right: 1px solid var(--border);
		}
		.page-scroll {
			padding: 20px 24px;
		}
	}
</style>
