<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { app } from '#lib/app.svelte.js';
	import { chooseTheme, themeName, themeTagline } from '#lib/appearance.js';
	import { config } from '#lib/url-config.svelte.js';
	import { THEMES, filterThemes, themeSwatches } from '#lib/themes.js';
	import { t } from '#lib/i18n/index.svelte.js';

	const FILTERS = ['all', 'light', 'dark'] as const;

	let query = $state('');
	let mode = $state<(typeof FILTERS)[number]>('all');

	const shown = $derived(filterThemes(THEMES, query, mode, themeName));
</script>

<div class="theme-tools">
	<input
		type="search"
		bind:value={query}
		placeholder={t('settings.themeSearch')}
		aria-label={t('settings.themeSearch')}
		data-testid="theme-search"
	/>
	<div class="filters" role="group" aria-label={t('settings.themeFilter')}>
		{#each FILTERS as value (value)}
			<button
				type="button"
				aria-pressed={mode === value}
				data-testid="theme-filter-{value}"
				onclick={() => (mode = value)}
			>
				{t(value === 'all' ? 'settings.themeAll' : `settings.${value}`)}
			</button>
		{/each}
	</div>
</div>
<p class="s-foot" aria-live="polite">
	{shown.length
		? t('settings.themeCount', { shown: shown.length, total: THEMES.length })
		: t('settings.themeNone')}
</p>
<div class="style-grid">
	{#each shown as theme (theme.id)}
		<button
			type="button"
			class="theme-card"
			aria-pressed={config.theme === theme.id}
			data-testid="theme-{theme.id}"
			onclick={() => chooseTheme(theme)}
		>
			<span class="swatches" aria-hidden="true">
				{#each themeSwatches(theme, mode === 'all' ? undefined : mode) as color, i (i)}
					<span style:background={color}></span>
				{/each}
			</span>
			<span class="theme-meta">
				<span>{themeName(theme)}</span>
				{#if config.theme === theme.id}
					<Icon name="check" size={15} strokeWidth={2.8} />
				{/if}
			</span>
			<span class="theme-tag">{themeTagline(theme)}</span>
		</button>
	{/each}
</div>
{#if app.active}
	<p class="s-foot">{t('settings.savedFor', { name: app.active.name })}</p>
{/if}

<style>
	.theme-tools {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin-bottom: 4px;
	}
	input {
		flex: 1 1 180px;
		min-width: 0;
		height: var(--btn-height-touch);
		padding: 0 12px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
		font-size: 16px;
	}
	.filters {
		display: flex;
		gap: 4px;
	}
	.filters button {
		min-width: var(--btn-height-touch);
		height: var(--btn-height-touch);
		padding: 0 14px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text);
		font: inherit;
	}
	.filters button[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-text);
	}
</style>
