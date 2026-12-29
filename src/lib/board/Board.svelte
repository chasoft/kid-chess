<script lang="ts">
	import { onMount } from 'svelte';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { BoardCallbacks, BoardRenderer, BoardState } from './renderer.js';
	import {
		readXiangqiBoardStyle,
		readXiangqiPieceStyle,
		xiangqiMarkSegments,
		xiangqiPieceDataUrl
	} from './xiangqi-styles.js';
	import type { PieceView } from '#lib/game/types.js';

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

	const FILES = 'abcdefghi';
	let art = $state.raw<typeof import('./piece-art.js') | null>(null);
	const ROLE_KEY: Record<string, string> = {
		king: 'K',
		queen: 'Q',
		rook: 'R',
		bishop: 'B',
		knight: 'N',
		pawn: 'P'
	};
	function placeholderSrc(piece: PieceView): string | undefined {
		const style = document.documentElement.getAttribute('data-piece-style') ?? 'cburnett';
		const svg = art?.pieceSvg(style, piece.side + (ROLE_KEY[piece.role] ?? ''));
		return svg ? 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) : undefined;
	}
	function placeholderPos(square: string): string {
		let f = FILES.indexOf(square[0]);
		let r = Number(square.slice(1)) - 1;
		if (view.flipped) {
			f = 7 - f;
			r = 7 - r;
		} else {
			r = 7 - r;
		}
		return `left:${f * 12.5}%;top:${r * 12.5}%`;
	}

	// Xiangqi placeholder: same grid geometry as the renderer (cell 100, pad 67.5, viewBox 935x1035).
	const XQ_CELL = 100;
	const XQ_PAD = 67.5;
	const xqX = (f: number) => XQ_PAD + f * XQ_CELL;
	const xqY = (r: number) => XQ_PAD + r * XQ_CELL;
	const xqGrid = (() => {
		let d = '';
		for (let r = 0; r < 10; r++) d += `M${xqX(0)} ${xqY(r)}H${xqX(8)}`;
		for (let f = 0; f < 9; f++) {
			d +=
				f === 0 || f === 8
					? `M${xqX(f)} ${xqY(0)}V${xqY(9)}`
					: `M${xqX(f)} ${xqY(0)}V${xqY(4)}M${xqX(f)} ${xqY(5)}V${xqY(9)}`;
		}
		d += `M${xqX(3)} ${xqY(0)}L${xqX(5)} ${xqY(2)}M${xqX(5)} ${xqY(0)}L${xqX(3)} ${xqY(2)}`;
		d += `M${xqX(3)} ${xqY(7)}L${xqX(5)} ${xqY(9)}M${xqX(5)} ${xqY(7)}L${xqX(3)} ${xqY(9)}`;
		return d;
	})();
	const xqMarks = xiangqiMarkSegments(XQ_CELL, xqX, xqY)
		.map((m) => `M${m.x1} ${m.y1}L${m.x2} ${m.y2}`)
		.join('');
	const XQ_RED_FILES = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
	const XQ_BLACK_FILES = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
	const XQ_KAI =
		'"KaiTi", "STKaiti", "Kaiti SC", "DFKai-SB", "Noto Serif TC", "Noto Serif SC", "Songti SC", Georgia, serif';

	function xqPlaceholderPiece(piece: PieceView): { href: string; x: number; y: number } {
		const file = FILES.indexOf(piece.square[0]);
		const rank = Number(piece.square.slice(1));
		const f = view.flipped ? 8 - file : file;
		const r = view.flipped ? rank : 9 - rank;
		const style = readXiangqiPieceStyle();
		let href: string;
		if (style === 'classic-wood') {
			const cs = getComputedStyle(document.documentElement);
			const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
			href = xiangqiPieceDataUrl(style, piece.side, piece.role, {
				red: v('--xq-red', '#b51d1d'),
				black: v('--xq-black', '#18232c'),
				rim: v('--xq-rim', '#7d5027')
			});
		} else {
			href = xiangqiPieceDataUrl(style, piece.side, piece.role);
		}
		const size = XQ_CELL * 1.18;
		return { href, x: xqX(f) - size / 2, y: xqY(r) - size * 0.475 };
	}

	function xqOpenTable(): boolean {
		const hex = getComputedStyle(document.documentElement)
			.getPropertyValue('--bg')
			.trim()
			.replace('#', '');
		if (!/^[0-9a-f]{6}$/i.test(hex)) return true;
		const n = parseInt(hex, 16);
		return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) > 140;
	}

	let host: HTMLDivElement;
	let renderer: BoardRenderer | null = $state(null);
	let failed = $state(false);

	onMount(() => {
		let cancelled = false;
		if (!view.intersections) void import('./piece-art.js').then((m) => (art = m));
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
	{#if !renderer && !failed}
		<!-- Starting position drawn with DOM/SVG until the Pixi board is ready; same geometry, no jump. -->
		<div
			class={['board-placeholder', { xq: view.intersections }]}
			data-testid="board-placeholder"
			aria-hidden="true"
		>
			{#if !view.intersections}
				<div class="ph-squares">
					{#each Array.from({ length: 64 }, (_, i) => i) as i (i)}
						<span class:dark={(Math.floor(i / 8) + (i % 8)) % 2 === 1}></span>
					{/each}
				</div>
			{/if}
			{#if view.intersections}
				{@const open = xqOpenTable()}
				{@const framed = readXiangqiBoardStyle() === 'double-frame'}
				<svg class="ph-xq" viewBox="0 0 935 1035" aria-hidden="true">
					{#if !open}<defs>
							<linearGradient id="ph-xq-wood" x1="0" y1="0" x2="0.85" y2="1">
								<stop offset="0" stop-color="var(--xq-board)" />
								<stop offset="0.55" stop-color="var(--xq-board)" />
								<stop offset="1" stop-color="var(--xq-board-2)" />
							</linearGradient>
						</defs>{/if}
					<g>
						{#if !open}<rect width="935" height="1035" fill="url(#ph-xq-wood)" />{/if}
						<rect
							x={xqX(0)}
							y={xqY(4)}
							width={8 * XQ_CELL}
							height={XQ_CELL}
							fill="var(--xq-grain)"
							opacity="0.075"
						/>
						{#if framed}
							<rect
								x={xqX(0) - 9}
								y={xqY(0) - 9}
								width={8 * XQ_CELL + 18}
								height={9 * XQ_CELL + 18}
								fill="none"
								stroke="var(--xq-line)"
								stroke-width="5.3"
								opacity="0.9"
							/>
						{/if}
						<path
							d={xqGrid}
							fill="none"
							stroke="var(--xq-line)"
							stroke-width="2.8"
							stroke-linecap="square"
							opacity="0.86"
						/>
						<path
							d={xqMarks}
							fill="none"
							stroke="var(--xq-line)"
							stroke-width="2.8"
							opacity="0.86"
						/>
						<g
							font-family={XQ_KAI}
							font-weight="700"
							font-size="48"
							text-anchor="middle"
							dominant-baseline="central"
						>
							<text
								x={(xqX(1) + xqX(3)) / 2}
								y={(xqY(4) + xqY(5)) / 2}
								fill="var(--xq-line)"
								opacity="0.72"
							>
								{view.flipped ? '漢 界' : '楚 河'}
							</text>
							<text
								x={(xqX(5) + xqX(7)) / 2}
								y={(xqY(4) + xqY(5)) / 2}
								fill="var(--xq-line)"
								opacity="0.72"
							>
								{view.flipped ? '楚 河' : '漢 界'}
							</text>
						</g>
						<g
							font-family={XQ_KAI}
							font-weight="600"
							font-size="17.5"
							text-anchor="middle"
							dominant-baseline="central"
							fill="var(--xq-line)"
							opacity="0.42"
						>
							{#each Array.from({ length: 9 }, (_, f) => f) as f (f)}
								<text x={xqX(f)} y="24">
									{view.flipped ? XQ_RED_FILES[8 - f] : XQ_BLACK_FILES[f]}
								</text>
								<text x={xqX(f)} y="1011">
									{view.flipped ? XQ_BLACK_FILES[8 - f] : XQ_RED_FILES[f]}
								</text>
							{/each}
						</g>
					</g>
					{#each view.pieces as piece (piece.square)}
						{@const p = xqPlaceholderPiece(piece)}
						<image href={p.href} x={p.x} y={p.y} width={XQ_CELL * 1.18} height={XQ_CELL * 1.18} />
					{/each}
				</svg>
			{:else}
				{#each view.pieces as piece (piece.square)}
					{@const src = placeholderSrc(piece)}
					{#if src}
						<img class="ph-piece" {src} alt="" style={placeholderPos(piece.square)} />
					{/if}
				{/each}
			{/if}
		</div>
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
	.board-placeholder {
		position: absolute;
		inset: 0;
		margin: auto;
		aspect-ratio: 1;
		max-width: 100%;
		max-height: 100%;
		border-radius: 6px;
		box-shadow:
			0 10px 28px rgba(15, 23, 42, 0.18),
			0 2px 6px rgba(15, 23, 42, 0.1),
			0 0 0 1px var(--board-frame, rgba(15, 23, 42, 0.14));
		overflow: hidden;
		pointer-events: none;
	}
	.board-placeholder.xq {
		width: 100%;
		height: 100%;
		aspect-ratio: auto;
		border-radius: 0;
		box-shadow: none;
		overflow: visible;
	}
	.ph-xq {
		display: block;
		width: 100%;
		height: 100%;
	}
	.ph-squares {
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		width: 100%;
		height: 100%;
	}
	.ph-squares span {
		background: var(--board-light, #f0d9b5);
	}
	.ph-squares span.dark {
		background: var(--board-dark, #b58863);
	}
	.ph-piece {
		position: absolute;
		width: 12.5%;
		height: 12.5%;
		padding: 0.4%;
		box-sizing: border-box;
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
