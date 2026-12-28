<script lang="ts">
	import { onMount } from 'svelte';
	import type { BoardCallbacks, BoardRenderer, BoardState } from './renderer.js';

	let {
		board: view,
		ontap,
		ondrop
	}: {
		board: BoardState;
		ontap: BoardCallbacks['onTap'];
		ondrop: BoardCallbacks['onDrop'];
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
					onDrop: (from, to) => ondrop(from, to)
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
		<p class="notice">😢 The board could not start. Please reload the page.</p>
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
		margin: 0 auto;
		touch-action: none;
		user-select: none;
		-webkit-user-select: none;
		border-radius: 12px;
		overflow: hidden;
	}
</style>
