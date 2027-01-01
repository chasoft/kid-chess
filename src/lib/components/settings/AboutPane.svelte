<script lang="ts">
	import SettingsGroup from './SettingsGroup.svelte';
	import { withSection } from './sections.js';
	import Icon from '#lib/components/Icon.svelte';
	import AppVersion from '#lib/components/AppVersion.svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { pwa } from '#lib/pwa.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';

	const AUTHOR = 'Brian Cao';
	const SOURCE = 'https://github.com/chasoft/kid-chess';

	// Some of these licenses require naming the artist; see each module in board/piece-sets.
	const PIECE_ART = [
		{ set: 'cburnett', by: 'Colin M.L. Burnett', license: 'GPLv2+' },
		{ set: 'Merida', by: 'Armando Hernandez Marroquin', license: 'GPLv2+' },
		{ set: 'Chessnut', by: 'Alexis Luengas', license: 'Apache 2.0' },
		{ set: 'Totoy', by: 'Kosal Sen', license: 'CC BY 4.0' },
		{ set: 'Fantasy', by: 'Maurizio Monge', license: 'MIT' }
	];
</script>

<div class="hero">
	<img src="/icons/icon.svg" alt="" width="72" height="72" />
	<p class="name">aChess</p>
	<AppVersion />
	<p class="description">{t('about.description')}</p>
	{#if pwa.waiting}
		<div class="update-line" data-testid="settings-update">
			<span>
				{t('update.available')}{#if pwa.nextVersion}: {pwa.nextVersion.version}{/if}
			</span>
			<button
				type="button"
				class="btn btn-primary"
				data-testid="settings-update-now"
				onclick={() => void pwa.updateNow()}
			>
				{t('update.now')}
			</button>
		</div>
	{/if}
</div>

<SettingsGroup testid="about-details">
	<div class="s-row">
		<span class="s-label">{t('about.author')}</span>
		<span class="s-value">{AUTHOR}</span>
	</div>
	<div class="s-row">
		<span class="s-label">{t('about.copyright')}</span>
		<span class="s-value">© 2026 {AUTHOR}</span>
	</div>
	<div class="s-row">
		<span class="s-label">{t('about.license')}</span>
		<span class="s-value">MIT</span>
	</div>
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- external site -->
	<a class="s-row" href={SOURCE} target="_blank" rel="noreferrer">
		<span class="s-label">{t('about.source')}</span>
		<span class="s-value">GitHub</span>
		<Icon name="arrow-right" size={14} />
	</a>
	<!-- eslint-disable svelte/no-navigation-without-resolve -->
	<a
		class="s-row"
		href={withSection(resolve('/settings') + page.url.search, 'engines')}
		data-sveltekit-reset="false"
	>
		<span class="s-label">{t('about.engines')}</span>
		<Icon name="chevron-right" size={16} />
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
</SettingsGroup>

<SettingsGroup title={t('about.pieces')} testid="about-credits">
	{#each PIECE_ART as art (art.set)}
		<div class="s-row">
			<span class="s-label">
				{art.set}
				<span class="s-sub">{art.by}</span>
			</span>
			<span class="s-value">{art.license}</span>
		</div>
	{/each}
</SettingsGroup>

<style>
	.hero {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		text-align: center;
	}
	img {
		border-radius: 16px;
	}
	p {
		margin: 0;
	}
	.name {
		font-size: 22px;
		font-weight: 400;
	}
	.description {
		max-width: 34ch;
		color: var(--muted);
	}
	div.s-row {
		cursor: default;
		user-select: text;
	}
	:global(.settings-page) div.s-row:hover {
		background: transparent;
	}
	.update-line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 10px;
		margin-top: 8px;
		font-weight: 400;
	}
</style>
