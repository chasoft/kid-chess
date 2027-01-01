<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import XiangqiBoardPreview from '#lib/components/XiangqiBoardPreview.svelte';
	import { app } from '#lib/app.svelte.js';
	import { chooseAppearance } from '#lib/appearance.js';
	import { config } from '#lib/url-config.svelte.js';
	import {
		XIANGQI_BOARD_STYLES,
		XIANGQI_PIECE_STYLES,
		xiangqiPieceDataUrl
	} from '#lib/board/xiangqi-styles.js';
	import { t, tDynamic } from '#lib/i18n/index.svelte.js';

	const previewPieces = [
		['w', 'k'],
		['w', 'c'],
		['b', 'n'],
		['b', 'r']
	] as const;
</script>

<section class="s-group" data-testid="xiangqi-piece-style-section">
	<h3>{t('settings.xiangqiPieces')}</h3>
	<div class="style-grid">
		{#each XIANGQI_PIECE_STYLES as style (style.id)}
			<button
				type="button"
				class="theme-card"
				aria-pressed={config.xqpieces === style.id}
				data-testid="xiangqi-piece-style-{style.id}"
				onclick={() =>
					chooseAppearance({ xqpieces: style.id }, (id) =>
						app.update(id, { xiangqiPieceStyle: style.id })
					)}
			>
				<span class="xq-strip" aria-hidden="true">
					{#each previewPieces as [side, role] (side + role)}
						<span class="xq-spot">
							<img src={xiangqiPieceDataUrl(style.id, side, role)} alt="" />
						</span>
					{/each}
				</span>
				<span class="theme-meta">
					<span>{tDynamic('xqPieces.' + style.id + '.name')}</span>
					{#if config.xqpieces === style.id}
						<Icon name="check" size={15} strokeWidth={2.8} />
					{/if}
				</span>
				<span class="theme-tag">{tDynamic('xqPieces.' + style.id + '.tag')}</span>
			</button>
		{/each}
	</div>
</section>
<section class="s-group" data-testid="xiangqi-board-style-section">
	<h3>{t('settings.xiangqiBoard')}</h3>
	<div class="style-grid">
		{#each XIANGQI_BOARD_STYLES as style (style.id)}
			<button
				type="button"
				class="theme-card"
				aria-pressed={config.xqboard === style.id}
				data-testid="xiangqi-board-style-{style.id}"
				onclick={() =>
					chooseAppearance({ xqboard: style.id }, (id) =>
						app.update(id, { xiangqiBoardStyle: style.id })
					)}
			>
				<span class="board-preview" aria-hidden="true">
					<XiangqiBoardPreview boardStyle={style.id} pieceStyle={config.xqpieces} />
				</span>
				<span class="theme-meta">
					<span>{tDynamic('xqBoard.' + style.id + '.name')}</span>
					{#if config.xqboard === style.id}
						<Icon name="check" size={15} strokeWidth={2.8} />
					{/if}
				</span>
				<span class="theme-tag">{tDynamic('xqBoard.' + style.id + '.tag')}</span>
			</button>
		{/each}
	</div>
</section>

<style>
	/* One continuous board strip: a horizontal line and one vertical line per piece, so pieces sit on intersections. */
	.xq-strip {
		--xq-line-color: var(--xq-line, #3e2513);
		position: relative;
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		align-items: center;
		padding: 6px 0;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--xq-board, #f2dcb2);
		overflow: hidden;
	}
	.xq-strip::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 50%;
		border-top: 1px solid var(--xq-line-color);
		opacity: 0.7;
	}
	.xq-spot {
		position: relative;
		display: flex;
		justify-content: center;
	}
	.xq-spot::before {
		content: '';
		position: absolute;
		top: -6px;
		bottom: -6px;
		left: 50%;
		border-left: 1px solid var(--xq-line-color);
		opacity: 0.7;
	}
	.xq-spot img {
		position: relative;
		display: block;
		width: 100%;
		max-width: 52px;
		height: auto;
		aspect-ratio: 1;
	}
	.board-preview {
		display: block;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--xq-board, #f2dcb2);
		color: var(--xq-line, #3e2513);
		overflow: hidden;
	}
</style>
