<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { app } from '#lib/app.svelte.js';
	import { chooseAppearance } from '#lib/appearance.js';
	import { config } from '#lib/url-config.svelte.js';
	import { PIECE_STYLES } from '#lib/board/pieces.js';
	import { pieceSvg } from '#lib/board/piece-art.js';
	import { tDynamic } from '#lib/i18n/index.svelte.js';
</script>

<div class="style-grid" data-testid="piece-style-section">
	{#each PIECE_STYLES as style (style.id)}
		<button
			type="button"
			class="theme-card"
			aria-pressed={config.pieces === style.id}
			data-testid="piece-style-{style.id}"
			onclick={() =>
				chooseAppearance({ pieces: style.id }, (id) => app.update(id, { pieceStyle: style.id }))}
		>
			<span class="piece-preview" aria-hidden="true">
				{#each ['wK', 'wQ', 'bN', 'bR'] as key, i (key)}
					<span class={['piece-cell', { dark: i % 2 === 1 }]}>
						<img
							src={'data:image/svg+xml;charset=utf-8,' +
								encodeURIComponent(pieceSvg(style.id, key) ?? '')}
							alt=""
						/>
					</span>
				{/each}
			</span>
			<span class="theme-meta">
				<span>{tDynamic('pieces.' + style.id + '.name')}</span>
				{#if config.pieces === style.id}
					<Icon name="check" size={15} strokeWidth={2.8} />
				{/if}
			</span>
			<span class="theme-tag">{tDynamic('pieces.' + style.id + '.tag')}</span>
		</button>
	{/each}
</div>

<style>
	.piece-preview {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		border-radius: 6px;
		overflow: hidden;
		border: 1px solid var(--border);
	}
	.piece-cell {
		display: flex;
		align-items: center;
		justify-content: center;
		aspect-ratio: 1;
		background: var(--board-light, #eeeed2);
	}
	.piece-cell.dark {
		background: var(--board-dark, #769656);
	}
	.piece-cell img {
		display: block;
		width: 88%;
		height: 88%;
	}
</style>
