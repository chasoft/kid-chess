<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { app } from '#lib/app.svelte.js';
	import { chooseAppearance } from '#lib/appearance.js';
	import { config } from '#lib/url-config.svelte.js';
	import { THEMES } from '#lib/themes.js';
	import { t, tDynamic } from '#lib/i18n/index.svelte.js';
</script>

<div class="style-grid">
	{#each THEMES as theme (theme.id)}
		<button
			type="button"
			class="theme-card"
			aria-pressed={config.theme === theme.id}
			data-testid="theme-{theme.id}"
			onclick={() =>
				chooseAppearance({ theme: theme.id }, (id) => app.update(id, { theme: theme.id }))}
		>
			<span class="swatches" aria-hidden="true">
				{#each theme.swatches as color (color)}
					<span style="background: {color}"></span>
				{/each}
			</span>
			<span class="theme-meta">
				<span>{tDynamic('theme.' + theme.id + '.name')}</span>
				{#if config.theme === theme.id}
					<Icon name="check" size={15} strokeWidth={2.8} />
				{/if}
			</span>
			<span class="theme-tag">{tDynamic('theme.' + theme.id + '.tag')}</span>
		</button>
	{/each}
</div>
{#if app.active}
	<p class="s-foot">{t('settings.savedFor', { name: app.active.name })}</p>
{/if}
