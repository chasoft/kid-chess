<script lang="ts">
	import { onMount } from 'svelte';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { BoardCallbacks, BoardRenderer, BoardState } from './renderer.js';

	let {
		board: view,
		ontap,
		ondrop,
		onresize,
		keyboard = false,
		oncursor,
		oncancel
	}: {
		board: BoardState;
		ontap: BoardCallbacks['onTap'];
		ondrop: BoardCallbacks['onDrop'];
		onresize?: BoardCallbacks['onResize'];
		keyboard?: boolean;
		oncursor?: (square: string) => void;
		oncancel?: () => void;
	} = $props();

	let cursor = $state<string | null>(null);
	let focused = $state(false);

	const viewState = $derived({ ...view, cursor: keyboard && focused ? cursor : null });

	function parseSquare(square: string) {
		const file = 'abcdefghi'.indexOf(square[0]);
		const n = Number(square.slice(1));
		const rank = view.intersections ? n : n - 1;
		return { file, rank };
	}

	function nameSquare(file: number, rank: number) {
		return 'abcdefghi'[file] + String(view.intersections ? rank : rank + 1);
	}

	function startCursor() {
		const file = view.flipped ? view.files - 1 : 0;
		const rank = view.flipped ? view.ranks - 1 : 0;
		return nameSquare(file, rank);
	}

	function moveCursor(dx: number, dy: number) {
		if (!cursor) cursor = startCursor();
		const { file, rank } = parseSquare(cursor);
		let df = view.flipped ? view.files - 1 - file : file;
		let dr = view.flipped ? rank : view.ranks - 1 - rank;
		df = Math.max(0, Math.min(view.files - 1, df + dx));
		dr = Math.max(0, Math.min(view.ranks - 1, dr + dy));
		const nextFile = view.flipped ? view.files - 1 - df : df;
		const nextRank = view.flipped ? dr : view.ranks - 1 - dr;
		cursor = nameSquare(nextFile, nextRank);
		oncursor?.(cursor);
	}

	function onKey(e: KeyboardEvent) {
		if (!keyboard) return;
		if (e.key === 'ArrowRight') moveCursor(1, 0);
		else if (e.key === 'ArrowLeft') moveCursor(-1, 0);
		else if (e.key === 'ArrowUp') moveCursor(0, -1);
		else if (e.key === 'ArrowDown') moveCursor(0, 1);
		else if (e.key === 'Enter' || e.key === ' ') {
			if (!cursor) cursor = startCursor();
			ontap(cursor);
		} else if (e.key === 'Escape') {
			oncancel?.();
		} else return;
		e.preventDefault();
		e.stopPropagation();
	}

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
		renderer?.setState(viewState);
	});
</script>

<div
	class={['board-host', { xiangqi: view.intersections }]}
	bind:this={host}
	data-testid="board-host"
	role={keyboard ? 'application' : undefined}
	tabindex={keyboard ? 0 : undefined}
	aria-label={keyboard ? t('board.label') : undefined}
	aria-describedby={keyboard ? 'board-keys-help' : undefined}
	onfocus={() => {
		if (!keyboard) return;
		focused = true;
		if (!cursor) cursor = startCursor();
		if (cursor) oncursor?.(cursor);
	}}
	onblur={() => (focused = false)}
	onkeydown={onKey}
>
	{#if keyboard}
		<span id="board-keys-help" class="sr-only">{t('board.keys')}</span>
	{/if}
	{#if failed}
		<p class="notice">{t('board.failed')}</p>
	{/if}
</div>

<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}
	.board-host:focus-visible {
		outline: 3px solid var(--accent);
		outline-offset: 3px;
		border-radius: 6px;
	}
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
