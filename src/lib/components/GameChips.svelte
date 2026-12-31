<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { GAMES, SETTING_GAMES, type SettingId } from '#lib/game/catalog.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let { setting }: { setting: SettingId } = $props();

	const linkCss = GAMES.map((game) => {
		const on = `.settings-page:has(.game-chip[data-game="${game.type}"]:is(:hover, :focus, :focus-visible, :focus-within, :active))`;
		return `${on} .game-chip{opacity:.5}${on} .game-chip[data-game="${game.type}"]{opacity:1;background:color-mix(in srgb, var(--game) 26%, var(--surface));box-shadow:0 0 0 2px var(--game);transform:translateY(-1px)}@media (prefers-reduced-motion: reduce){${on} .game-chip[data-game="${game.type}"]{transform:none}}`;
	}).join('');

	const games = $derived.by(() => {
		const spec = SETTING_GAMES[setting];
		if (spec === 'all') return [];
		return GAMES.filter((g) => (spec as readonly string[]).includes(g.type));
	});
</script>

<svelte:element this={'style'}>{linkCss}</svelte:element>

{#if games.length}
	<p class="applies" data-testid="applies-{setting}">
		<span class="applies-label">{t('settings.appliesTo')}</span>
		{#each games as game (game.type)}
			<span
				class="game-chip"
				data-game={game.type}
				tabindex="0"
				style="--game-light: {game.color}; --game-dark: {game.colorDark}"
			>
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
		--game: var(--game-light);
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 6px;
		border: 1px solid color-mix(in srgb, var(--game) 32%, var(--surface));
		border-radius: 4px;
		background: color-mix(in srgb, var(--game) 12%, var(--surface));
		color: var(--game);
		font-size: 12px;
		font-weight: 700;
		line-height: 1.3;
		transition:
			opacity 140ms ease,
			background 140ms ease,
			box-shadow 140ms ease,
			transform 140ms ease;
	}
	@media (prefers-reduced-motion: reduce) {
		.game-chip {
			transition: none;
			transform: none;
		}
	}
	:global(html[data-resolved-mode='dark']) .game-chip {
		--game: var(--game-dark);
		background: color-mix(in srgb, var(--game) 16%, var(--surface));
		border-color: color-mix(in srgb, var(--game) 38%, var(--surface));
	}
</style>
