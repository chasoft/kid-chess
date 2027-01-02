<script lang="ts">
	import type { AxisKey, AxisScore } from '#lib/analytics/profile.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';

	let { axes }: { axes: readonly AxisScore[] } = $props();

	const CX = 160;
	const CY = 132;
	const R = 82;
	const RINGS = [25, 50, 75, 100] as const;

	// Start at top (-90deg) and go clockwise around the 6 axes.
	const angleAt = (i: number) => -Math.PI / 2 + (i * Math.PI * 2) / 6;

	function pointAt(i: number, pct: number) {
		const a = angleAt(i);
		const dist = (R * Math.max(0, Math.min(100, pct))) / 100;
		return { x: CX + dist * Math.cos(a), y: CY + dist * Math.sin(a) };
	}

	const ringPolygons = RINGS.map((pct) => ({
		pct,
		labelPos: pointAt(0, pct),
		points: Array.from({ length: 6 }, (_, i) => {
			const p = pointAt(i, pct);
			return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
		}).join(' ')
	}));

	const spokes = Array.from({ length: 6 }, (_, i) => pointAt(i, 100));

	const axisLabel = (key: AxisKey) => t(('skills.axis.' + key) as MessageKey);

	const plotted = $derived(
		axes.map((a, i) => {
			const value = a.score ?? 0;
			const p = pointAt(i, value);
			const lp = pointAt(i, 128);
			// Fine-tune horizontal anchor and vertical nudge so labels never clip.
			const anchor: 'middle' | 'start' | 'end' =
				i === 0 || i === 3 ? 'middle' : i === 1 || i === 2 ? 'start' : 'end';
			const dy = i === 0 ? -10 : i === 3 ? 8 : 0;
			const dx = i === 1 || i === 2 ? 4 : i === 4 || i === 5 ? -4 : 0;
			return {
				...a,
				label: axisLabel(a.key),
				x: p.x,
				y: p.y,
				lx: lp.x + dx,
				ly: lp.y + dy,
				anchor
			};
		})
	);

	const hasAnyScore = $derived(axes.some((a) => a.score !== null));

	const dataPolygon = $derived(plotted.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));

	const ariaSummary = $derived(
		plotted
			.map((p) => `${p.label}: ${p.score === null ? t('skills.noDataShort') : p.score}`)
			.join(', ')
	);
</script>

<div class="radar-wrap" data-testid="skill-radar">
	<svg viewBox="0 0 320 268" role="img" aria-label={`${t('skills.radarTitle')}: ${ariaSummary}`}>
		<!-- Concentric hexagon guide rings -->
		{#each ringPolygons as ring (ring.pct)}
			<polygon class="ring" points={ring.points} />
		{/each}

		<!-- Radial spokes -->
		{#each spokes as s, i (i)}
			<line class="spoke" x1={CX} y1={CY} x2={s.x} y2={s.y} />
		{/each}

		<!-- Scale numbers along the vertical axis -->
		{#each ringPolygons as ring (ring.pct)}
			<text class="scale-num" x={ring.labelPos.x + 6} y={ring.labelPos.y + 3}>{ring.pct}</text>
		{/each}

		<!-- Data polygon -->
		{#if hasAnyScore}
			<polygon class="area" points={dataPolygon} />
			{#each plotted as p (p.key)}
				{#if p.score !== null}
					<circle class="dot" cx={p.x} cy={p.y} r="4.2" />
				{/if}
			{/each}
		{/if}

		<!-- Axis titles and scores -->
		{#each plotted as p (p.key)}
			<text class="axis-name" x={p.lx} y={p.ly} text-anchor={p.anchor}>{p.label}</text>
			<text class="axis-val" x={p.lx} y={p.ly + 15} text-anchor={p.anchor}>
				{p.score === null ? '–' : p.score}
			</text>
		{/each}
	</svg>
</div>

<style>
	.radar-wrap {
		width: 100%;
		max-width: 340px;
		margin: 0 auto;
	}
	svg {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
	}
	.ring {
		fill: none;
		stroke: var(--border-strong);
		stroke-width: 1;
		opacity: 0.55;
	}
	.spoke {
		stroke: var(--border-strong);
		stroke-width: 1;
		opacity: 0.45;
	}
	.scale-num {
		font-size: 9.5px;
		font-weight: 700;
		fill: var(--muted);
	}
	.area {
		fill: rgba(217, 119, 6, 0.22);
		stroke: #d97706;
		stroke-width: 2.2;
		stroke-linejoin: round;
	}
	.dot {
		fill: var(--card-surface, var(--surface));
		stroke: #d97706;
		stroke-width: 2.4;
	}
	.axis-name {
		font-size: 11.5px;
		font-weight: 800;
		fill: var(--text);
	}
	.axis-val {
		font-size: 12px;
		font-weight: 900;
		fill: #b45309;
		font-variant-numeric: tabular-nums;
	}
	:global(html[data-resolved-mode='dark']) .area {
		fill: rgba(245, 158, 11, 0.22);
		stroke: #f59e0b;
	}
	:global(html[data-resolved-mode='dark']) .dot {
		stroke: #fbbf24;
	}
	:global(html[data-resolved-mode='dark']) .axis-val {
		fill: #fbbf24;
	}
</style>
