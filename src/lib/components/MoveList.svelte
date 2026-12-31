<script lang="ts">
	import { moveKey, scrollMoveIntoView } from '#lib/move-navigation.js';
	import { t } from '#lib/i18n/index.svelte.js';

	export interface MoveItem {
		ply: number;
		label: string;
		side: 'w' | 'b' | null;
		color?: string;
		quality?: string | null;
	}

	let {
		items,
		current = null,
		onselect,
		testid = 'move-list',
		plyTestid = 'ply-'
	}: {
		items: MoveItem[];
		current?: number | null;
		onselect: (ply: number) => void;
		testid?: string;
		plyTestid?: string;
	} = $props();

	// One row per move number. A game that starts with Black gets an empty White cell.
	const rows = $derived.by(() => {
		const out: { n: number; w?: MoveItem; b?: MoveItem }[] = [];
		for (const m of items) {
			const black = m.side ? m.side === 'b' : m.ply % 2 === 0;
			const n = Math.ceil(m.ply / 2);
			let row = out.find((r) => r.n === n);
			if (!row) out.push((row = { n }));
			if (black) row.b = m;
			else row.w = m;
		}
		return out;
	});

	let listEl = $state<HTMLOListElement | null>(null);

	// Keep the current move visible by scrolling the list only, never the page.
	$effect(() => {
		const ply = current;
		const list = listEl;
		void items;
		if (!list || ply === null) return;
		scrollMoveIntoView(list, '[data-ply="' + ply + '"]', ply === 0);
	});

	function onKey(e: KeyboardEvent) {
		if (!items.length) return;
		const key = moveKey(e, listEl);
		if (!key) return;
		e.preventDefault();
		const at = current ?? 0;
		const last = items[items.length - 1].ply;
		onselect(
			key === 'first'
				? 0
				: key === 'last'
					? last
					: Math.max(0, Math.min(last, at + (key === 'next' ? 1 : -1)))
		);
	}
</script>

{#snippet move(m: MoveItem | undefined)}
	{#if m}
		<button
			type="button"
			class={['mv', { current: current === m.ply }]}
			data-ply={m.ply}
			data-testid={plyTestid + m.ply}
			aria-current={current === m.ply ? 'step' : undefined}
			onclick={() => onselect(m.ply)}
		>
			<span class="lbl">{m.label}</span>
			{#if m.color}
				<span class="q-dot" style:background={m.color} aria-hidden="true"></span>
				{#if m.quality}<span class="sr-only">{m.quality}</span>{/if}
			{/if}
		</button>
	{/if}
{/snippet}

<div class="ml-wrap">
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<ol
		class="ml"
		bind:this={listEl}
		data-testid={testid}
		tabindex={items.length ? 0 : undefined}
		aria-label={t('play.moves')}
		onkeydown={onKey}
	>
		{#each rows as row (row.n)}
			<li class="ml-row">
				<span class="ml-num">{row.n}.</span>
				<span class="ml-cell">{@render move(row.w)}</span>
				<span class="ml-cell">{@render move(row.b)}</span>
			</li>
		{/each}
	</ol>
</div>

<style>
	.ml-wrap {
		container-type: inline-size;
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.ml {
		list-style: none;
		margin: 0;
		padding: 4px;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		position: relative;
		display: grid;
		grid-template-columns: 2.5em minmax(0, 1fr) minmax(0, 1fr);
		align-content: start;
		gap: 2px 4px;
		border-radius: 8px;
		background: var(--bg);
		border: 1px solid var(--border);
	}
	.ml:focus-visible,
	.ml:has(:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.ml-row {
		display: grid;
		grid-column: span 3;
		grid-template-columns: subgrid;
		align-items: center;
	}
	.ml-num {
		text-align: right;
		padding-right: 4px;
		color: var(--muted);
		font-size: 12px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.ml-cell {
		display: flex;
		min-width: 0;
	}
	.mv {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		min-height: 36px;
		max-width: 100%;
		padding: 4px 8px;
		border-radius: 5px;
		border: 1px solid transparent;
		background: transparent;
		color: var(--text);
		font-size: 13px;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}
	.lbl {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.mv:hover {
		background: var(--surface-2);
	}
	.mv.current {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}
	.q-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		flex-shrink: 0;
	}
	@container (min-width: 440px) {
		.ml {
			grid-template-columns: repeat(2, 2.5em minmax(0, 1fr) minmax(0, 1fr));
		}
	}
</style>
