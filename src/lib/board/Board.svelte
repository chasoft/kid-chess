<script lang="ts">
	import { onMount } from 'svelte';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { BoardCallbacks, BoardRenderer, BoardState } from './renderer.js';

	let {
		board: view,
		ontap,
		ondrop,
		onresize
	}: {
		board: BoardState;
		ontap: BoardCallbacks['onTap'];
		ondrop: BoardCallbacks['onDrop'];
		onresize?: BoardCallbacks['onResize'];
	} = $props();

	let host: HTMLDivElement;
	let renderer: BoardRenderer | null = $state(null);
	let failed = $state(false);

	onMount(() => {
		let cancelled = false;
		void (async () => {
			try {
				const { BoardRenderer } = await import('./renderer.js');
				if (cancelled) return;
				const r = new BoardRenderer(host, {
					onTap: (sq) => ontap(sq),
					onDrop: (from, to) => ondrop(from, to),
					onResize: (size) => onresize?.(size)
				});
				await r.init();
				if (cancelled) {
					r.destroy();
					return;
				}
				renderer = r;
				r.setState(view);
			} catch (err) {
				console.error('Board failed to start', err);
				failed = true;
			}
		})();
		return () => {
			cancelled = true;
			renderer?.destroy();
			renderer = null;
		};
	});

	$effect(() => {
		renderer?.setState(view);
	});
</script>

<div
	class={['board-host', { xiangqi: view.intersections }]}
	bind:this={host}
	data-testid="board-host"
>
	{#if failed}
		<p class="notice">{t('board.failed')}</p>
	{/if}
</div>

<style>
	.board-host {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
	}
	.board-host :global(canvas) {
		border-radius: 6px;
		box-shadow:
			0 10px 28px rgba(15, 23, 42, 0.18),
			0 2px 6px rgba(15, 23, 42, 0.1),
			0 0 0 1px var(--board-frame, rgba(15, 23, 42, 0.14));
	}
	/* Xiangqi infinite board: frameless surface that fades into the page */
	.board-host.xiangqi :global(canvas) {
		border-radius: 0;
		box-shadow: none;
	}
</style>
