<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { t } from '#lib/i18n/index.svelte.js';
	import { pagerSlots } from '#lib/library/view.js';

	let {
		page,
		count,
		range,
		onpage
	}: {
		page: number;
		count: number;
		/** Label pages with the items they hold ("11–20") where there is room. */
		range?: (page: number) => string;
		onpage: (page: number) => void;
	} = $props();
</script>

<nav class="pager" aria-label={t('library.pages')} data-testid="library-pager">
	<button
		type="button"
		aria-label={t('library.prevPage')}
		disabled={page <= 0}
		onclick={() => onpage(page - 1)}
	>
		<Icon name="arrow-left" size={14} />
	</button>
	{#each pagerSlots(page, count) as slot, i (slot ?? 'gap' + i)}
		{#if slot === null}
			<span aria-hidden="true">…</span>
		{:else}
			<button
				type="button"
				class={{ active: slot === page }}
				aria-current={slot === page ? 'page' : undefined}
				aria-label={t('library.page', { n: slot + 1 })}
				data-testid={'library-page-' + slot}
				onclick={() => onpage(slot)}
			>
				{#if range}
					<em class="wide">{range(slot)}</em><em class="narrow">{slot + 1}</em>
				{:else}
					{slot + 1}
				{/if}
			</button>
		{/if}
	{/each}
	<button
		type="button"
		aria-label={t('library.nextPage')}
		disabled={page >= count - 1}
		onclick={() => onpage(page + 1)}
	>
		<Icon name="arrow-right" size={14} />
	</button>
</nav>

<style>
	.pager {
		display: flex;
		align-items: center;
		gap: 4px;
		/* Keeps the buttons compact on a full-width page. */
		max-width: 720px;
	}
	.pager > * {
		flex: 1 1 0;
		min-width: 0;
		text-align: center;
		white-space: nowrap;
	}
	button {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 36px;
		padding: 0;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text);
		font-size: 13px;
		font-weight: 700;
	}
	button.active {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	button:disabled {
		opacity: 0.4;
	}
	span {
		color: var(--muted);
	}
	em {
		font-style: normal;
	}
	.narrow {
		display: none;
	}
	@media (max-width: 899px) {
		.wide {
			display: none;
		}
		.narrow {
			display: inline;
		}
	}
</style>
