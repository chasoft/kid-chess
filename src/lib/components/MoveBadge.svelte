<script lang="ts">
	import { QUALITY_INFO } from '#lib/analytics/analytics.js';
	import { moveText, type MoveData } from '#lib/move-text.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		move,
		onselect,
		selected = false,
		accent = false
	}: {
		move: MoveData;
		onselect?: (ply: number) => void;
		selected?: boolean;
		accent?: boolean;
	} = $props();

	const color = $derived(
		move.quality ? QUALITY_INFO[move.quality].color : accent ? 'var(--accent)' : undefined
	);
</script>

{#if onselect && move.selectPly !== undefined}
	<span
		role="button"
		tabindex="0"
		class={['inline-move', 'clickable', { selected }]}
		style:--c={color}
		data-testid="inline-move"
		data-quality={move.quality ?? undefined}
		title={t('chart.showMove')}
		onclick={() => onselect(move.selectPly!)}
		onkeydown={(e) => {
			if (e.key === 'Enter' || e.key === ' ') {
				e.preventDefault();
				e.stopPropagation();
				onselect(move.selectPly!);
			}
		}}
	>
		{moveText(move)}
	</span>
{:else}
	<span
		class="inline-move"
		style:--c={color}
		data-testid="inline-move"
		data-quality={move.quality ?? undefined}
	>
		{moveText(move)}
	</span>
{/if}

<style>
	.inline-move {
		display: inline;
		margin: 0 1px;
		padding: 1px 4px;
		border: 0;
		border-radius: 5px;
		background: color-mix(in srgb, var(--c, var(--muted)) 20%, var(--surface));
		box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--c, var(--muted)) 50%, transparent);
		color: var(--text);
		font: inherit;
		font-size: inherit;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		line-height: inherit;
		vertical-align: baseline;
		white-space: nowrap;
		box-decoration-break: clone;
		-webkit-box-decoration-break: clone;
	}
	@media (max-width: 480px) {
		.inline-move {
			white-space: normal;
			overflow-wrap: break-word;
		}
	}
	.clickable {
		cursor: pointer;
	}
	.clickable:hover {
		background: color-mix(in srgb, var(--c, var(--muted)) 32%, var(--surface));
	}
	.selected {
		box-shadow: inset 0 0 0 2px var(--accent);
	}
	.clickable:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
</style>
