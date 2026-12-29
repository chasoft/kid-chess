<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { engineCards, savedOffline } from '#lib/engine/info.js';
	import { t } from '#lib/i18n/index.svelte.js';

	const engines = engineCards().map((engine) => ({ ...engine, saved: savedOffline(engine.files) }));
</script>

<div class="engines">
	{#each engines as engine (engine.game)}
		<article data-testid="engine-info-{engine.game}">
			<h3>{engine.name} <span>{t(`game.${engine.game}`)}</span></h3>
			<dl>
				<dt>{t('engine.version')}</dt>
				<dd>{engine.version} ({engine.package})</dd>
				<dt>{t('engine.size')}</dt>
				<dd>{(engine.bytes / 1e6).toFixed(1)} MB</dd>
				<dt>{t('engine.mode')}</dt>
				<dd data-mode={engine.mode}>{t(`engine.mode.${engine.mode}`)}</dd>
				<dt>{t('engine.offlineUse')}</dt>
				<dd>
					{#await engine.saved then saved}
						<span class={['saved', { yes: saved }]} data-saved={saved}>
							{#if saved}<Icon name="check" size={14} />{/if}
							{saved ? t('engine.saved') : t('engine.notSaved')}
						</span>
					{/await}
				</dd>
				<dt>{t('engine.license')}</dt>
				<dd>
					{engine.license} ·
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- external site -->
					<a href={engine.source} target="_blank" rel="noreferrer">{t('engine.source')}</a>
				</dd>
			</dl>
		</article>
	{/each}
</div>

<style>
	.engines {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 12px;
	}
	article {
		padding: 12px 14px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--surface-2);
	}
	h3 {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		margin: 0 0 8px;
		font-size: 15px;
		font-weight: 700;
	}
	h3 span {
		color: var(--muted);
		font-weight: 600;
	}
	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 6px 14px;
		margin: 0;
		font-size: 13.5px;
	}
	dt {
		color: var(--muted);
	}
	dd {
		margin: 0;
		font-weight: 600;
		text-align: right;
		white-space: nowrap;
	}
	.saved {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}
	.saved.yes {
		color: var(--accent);
	}
	a {
		color: inherit;
	}
</style>
