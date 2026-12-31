<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { GAMES, SETTING_GAMES, type SettingId } from '#lib/game/catalog.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let { setting }: { setting: SettingId } = $props();

	const games = $derived.by(() => {
		const spec = SETTING_GAMES[setting];
		if (spec === 'all') return [];
		return GAMES.filter((g) => (spec as readonly string[]).includes(g.type));
	});
</script>

{#if games.length}
	<p class="applies" data-testid="applies-{setting}">
		<span class="applies-label">{t('settings.appliesTo')}</span>
		{#each games as game (game.type)}
			<span class="game-chip">
				<Icon name={game.icon} size={13} />
				<span>{t(game.name)}</span>
			</span>
		{/each}
	</p>
{/if}

<style>
	.applies {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		margin: 6px 0 10px;
	}
	.applies-label {
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
	}
	.game-chip {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 6px;
		border: 1px solid var(--border);
		border-radius: 5px;
		background: var(--surface-2);
		color: var(--text);
		font-size: 12px;
		font-weight: 700;
		line-height: 1.3;
	}
</style>
