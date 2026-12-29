<script lang="ts">
	import {
		xiangqiMarkSegments,
		xiangqiPieceDataUrl,
		type XiangqiBoardStyleId,
		type XiangqiPieceStyleId
	} from '#lib/board/xiangqi-styles.js';

	let {
		boardStyle,
		pieceStyle
	}: { boardStyle: XiangqiBoardStyleId; pieceStyle: XiangqiPieceStyleId } = $props();

	// Same proportions as the real Xiangqi board in renderer.ts, drawn large so the
	// marker minimums never kick in, then cropped to the top-left corner.
	const CELL = 100;
	const X = (c: number) => c * CELL;
	const Y = (r: number) => r * CELL;
	const lw = CELL * 0.028;
	const gap = CELL * 0.09;
	const piece = CELL * 1.18;
	const margin = CELL * 0.12;
	const left = -gap - margin;
	const top = -gap - margin;
	const right = 3 * CELL + lw;
	const bottom = 3 * CELL + lw;
	const marks = xiangqiMarkSegments(CELL, X, Y);
	const hlines = [0, 1, 2, 3];
	const vlines = [0, 1, 2, 3];
	const pieces = [
		{ side: 'b', role: 'n', file: 1, rank: 1 },
		{ side: 'b', role: 'r', file: 2, rank: 1 }
	] as const;
</script>

<svg class="xq-corner" viewBox="{left} {top} {right - left} {bottom - top}" aria-hidden="true">
	{#if boardStyle === 'double-frame'}
		<rect
			x={X(0) - gap}
			y={Y(0) - gap}
			width={8 * CELL + gap * 2}
			height={9 * CELL + gap * 2}
			fill="none"
			stroke="currentColor"
			stroke-width={lw * 1.9}
			opacity="0.9"
		/>
	{/if}
	<g stroke="currentColor" stroke-width={lw} stroke-linecap="square" opacity="0.86">
		{#each hlines as r (r)}
			<line x1={X(0)} y1={Y(r)} x2={X(8)} y2={Y(r)} />
		{/each}
		{#each vlines as f (f)}
			<line x1={X(f)} y1={Y(0)} x2={X(f)} y2={Y(9)} />
		{/each}
	</g>
	<g stroke="currentColor" stroke-width={lw} stroke-linecap="butt" opacity="0.86">
		{#each marks as m, i (i)}
			<line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} />
		{/each}
	</g>
	{#each pieces as p (p.file + '-' + p.rank)}
		<image
			href={xiangqiPieceDataUrl(pieceStyle, p.side, p.role)}
			x={X(p.file) - piece * 0.5}
			y={Y(p.rank) - piece * 0.475}
			width={piece}
			height={piece}
		/>
	{/each}
</svg>

<style>
	.xq-corner {
		display: block;
		width: 100%;
		height: auto;
	}
</style>
