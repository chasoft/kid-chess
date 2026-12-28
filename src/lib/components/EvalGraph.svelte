<script lang="ts">
	import {
		QUALITY_INFO,
		formatEval,
		graphPoints,
		type EvalPoint
	} from '#lib/analytics/analytics.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		evals,
		plies,
		current = null,
		onselect,
		red = false
	}: {
		evals: EvalPoint[];
		plies: number;
		current?: number | null;
		onselect?: (ply: number) => void;
		/** Xiangqi: the first player is Red instead of White. */
		red?: boolean;
	} = $props();

	const W = 320;
	const H = 120;
	const PAD = 6;

	const pts = $derived(graphPoints(evals, plies));
	const px = (x: number) => PAD + x * (W - 2 * PAD);
	const py = (y: number) => PAD + y * (H - 2 * PAD);
	const line = $derived(pts.map((p) => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' '));
	const area = $derived(
		pts.length
			? `${px(0)},${py(0.5)} ${line} ${px(pts[pts.length - 1].x).toFixed(1)},${py(0.5)}`
			: ''
	);
	const cursor = $derived(current === null ? null : (pts.find((p) => p.ply === current) ?? null));
	const currentEval = $derived(evals.find((e) => e.ply === current));

	function pick(event: PointerEvent) {
		if (!onselect || pts.length < 2) return;
		const svg = event.currentTarget as SVGSVGElement;
		const r = svg.getBoundingClientRect();
		const x = ((event.clientX - r.left) / r.width) * W;
		const t = Math.max(0, Math.min(1, (x - PAD) / (W - 2 * PAD)));
		onselect(Math.round(t * (pts.length - 1)));
	}
</script>

<div class="graph" data-testid="eval-graph" data-points={pts.length}>
	<svg
		viewBox="0 0 {W} {H}"
		preserveAspectRatio="none"
		role="img"
		aria-label={t('graph.label')}
		onpointerdown={pick}
		class:clickable={!!onselect}
	>
		<rect x="0" y="0" width={W} height={H / 2} class="top-half" class:red />
		<polygon points={area} class="area" class:red />
		<line x1="0" x2={W} y1={H / 2} y2={H / 2} class="zero" />
		<polyline points={line} class="line" />
		{#if cursor}
			<line x1={px(cursor.x)} x2={px(cursor.x)} y1="0" y2={H} class="cursor" />
		{/if}
		{#each pts.filter((p) => p.quality) as p (p.ply)}
			<circle
				cx={px(p.x)}
				cy={py(p.y)}
				r={current === p.ply ? 6 : 4.5}
				fill={QUALITY_INFO[p.quality!].color}
				class="dot"
				data-quality={p.quality}
			/>
		{/each}
	</svg>
	{#if current !== null}
		<span class="readout" data-testid="eval-graph-readout">
			Move {current} · {formatEval(currentEval ?? (cursor ? { cp: cursor.cp } : undefined))}
			{#if currentEval?.quality}· {QUALITY_INFO[currentEval.quality].icon}
				{QUALITY_INFO[currentEval.quality].label}{/if}
		</span>
	{/if}
</div>

<style>
	.graph {
		position: relative;
		width: 100%;
		height: 100%;
		min-height: 56px;
		display: flex;
	}
	svg {
		width: 100%;
		height: 100%;
		display: block;
		border-radius: 6px;
		background: #3a3a3a;
		border: 2px solid var(--border);
		touch-action: none;
	}
	svg.clickable {
		cursor: pointer;
	}
	.top-half {
		fill: #f7f3e8;
		opacity: 0.12;
	}
	.top-half.red {
		fill: #e53935;
	}
	.area {
		fill: #f7f3e8;
		opacity: 0.55;
	}
	.area.red {
		fill: #e53935;
		opacity: 0.6;
	}
	.zero {
		stroke: var(--muted);
		stroke-width: 1;
		stroke-dasharray: 4 4;
		vector-effect: non-scaling-stroke;
	}
	.line {
		fill: none;
		stroke: var(--accent);
		stroke-width: 2.5;
		vector-effect: non-scaling-stroke;
	}
	.cursor {
		stroke: var(--text);
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}
	.dot {
		stroke: #fff;
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}
	.readout {
		position: absolute;
		right: 8px;
		top: 6px;
		font-size: 0.75rem;
		font-weight: 800;
		padding: 2px 8px;
		border-radius: 4px;
		background: rgb(0 0 0 / 0.55);
		color: #fff;
		pointer-events: none;
	}
</style>
