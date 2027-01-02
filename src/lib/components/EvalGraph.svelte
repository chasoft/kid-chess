<script lang="ts">
	import { QUALITY_INFO, graphPoints, type EvalPoint } from '#lib/analytics/analytics.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';

	let {
		evals,
		plies,
		current = null,
		onselect,
		you = 'w',
		vsComputer = true,
		topLabel = undefined,
		bottomLabel = undefined,
		marks = undefined,
		onmarker = undefined
	}: {
		evals: EvalPoint[];
		plies: number;
		current?: number | null;
		onselect?: (ply: number) => void;
		/** The side the kid played. Evals are from White/Red's view, so Black flips the fill colors. */
		you?: 'w' | 'b';
		/** Who the kid played: the computer, or a friend in 2 Players. */
		vsComputer?: boolean;
		topLabel?: string;
		bottomLabel?: string;
		/** Plies to mark. Default: mistakes, blunders and best moves. */
		marks?: number[];
		onmarker?: (ply: number) => void;
	} = $props();

	const W = 320;
	const H = 120;
	const PAD = 6;
	const uid = $props.id();

	const pts = $derived(graphPoints(evals, plies));
	const px = (x: number) => PAD + x * (W - 2 * PAD);
	const py = (y: number) => PAD + y * (H - 2 * PAD);

	/** Smooth line through the points (Catmull-Rom turned into cubic curves). */
	const line = $derived.by(() => {
		const p = pts.map((q) => [px(q.x), py(q.y)]);
		if (p.length < 2) return '';
		let d = 'M' + p[0][0].toFixed(1) + ',' + p[0][1].toFixed(1);
		for (let i = 0; i < p.length - 1; i++) {
			const p0 = p[i - 1] ?? p[i];
			const p1 = p[i];
			const p2 = p[i + 1];
			const p3 = p[i + 2] ?? p2;
			const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
			const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
			d +=
				' C' +
				c1[0].toFixed(1) +
				',' +
				c1[1].toFixed(1) +
				' ' +
				c2[0].toFixed(1) +
				',' +
				c2[1].toFixed(1) +
				' ' +
				p2[0].toFixed(1) +
				',' +
				p2[1].toFixed(1);
		}
		return d;
	});
	const area = $derived(
		pts.length > 1
			? line +
					' L' +
					px(pts[pts.length - 1].x).toFixed(1) +
					',' +
					(H / 2).toFixed(1) +
					' L' +
					px(0) +
					',' +
					H / 2 +
					' Z'
			: ''
	);
	const cursor = $derived(current === null ? null : (pts.find((p) => p.ply === current) ?? null));
	const currentEval = $derived(evals.find((e) => e.ply === current));

	const marked = $derived(
		pts.filter((p) =>
			marks
				? marks.includes(p.ply)
				: p.quality === 'mistake' || p.quality === 'blunder' || p.quality === 'best'
		)
	);
	const left = (x: number) => (px(x) / W) * 100;
	const top = (y: number) => (py(y) / H) * 100;

	const other = $derived(vsComputer ? t('chart.computerWins') : t('chart.opponentWins'));
	const topText = $derived(topLabel ?? t('chart.youWin'));
	const bottomText = $derived(bottomLabel ?? other);

	/** Pointer travel before a press on a mark counts as a drag, not a click. */
	const DRAG_SLOP = 4;
	let press: { id: number; x: number; dragging: boolean } | null = null;

	function pick(graph: HTMLElement, clientX: number) {
		if (!onselect || pts.length < 2) return;
		const r = graph.getBoundingClientRect();
		const x = ((clientX - r.left) / r.width) * W;
		const f = Math.max(0, Math.min(1, (x - PAD) / (W - 2 * PAD)));
		onselect(Math.round(f * (pts.length - 1)));
	}

	function startDrag(graph: HTMLElement, event: PointerEvent) {
		if (!press) return;
		press.dragging = true;
		// Keeps the drag alive outside the chart, and stops a mark under the pointer from clicking.
		graph.setPointerCapture(event.pointerId);
		pick(graph, event.clientX);
	}

	function onpointerdown(event: PointerEvent & { currentTarget: HTMLElement }) {
		if (!onselect || event.button !== 0 || !event.isPrimary) return;
		press = { id: event.pointerId, x: event.clientX, dragging: false };
		// A press on a mark waits: a plain click there selects that exact move.
		if (!(event.target as Element).closest('.mark')) startDrag(event.currentTarget, event);
	}

	function onpointermove(event: PointerEvent & { currentTarget: HTMLElement }) {
		if (press?.id !== event.pointerId) return;
		if (!(event.buttons & 1)) press = null;
		else if (press.dragging) pick(event.currentTarget, event.clientX);
		else if (Math.abs(event.clientX - press.x) > DRAG_SLOP) startDrag(event.currentTarget, event);
	}

	function endDrag() {
		press = null;
	}
</script>

<!-- Keyboard users step through moves with the marks and the arrow keys. -->
<div
	class={['graph', { scrubbable: !!onselect }]}
	data-testid="eval-graph"
	data-points={pts.length}
	role="presentation"
	{onpointerdown}
	{onpointermove}
	onpointerup={endDrag}
	onpointercancel={endDrag}
>
	<svg viewBox="0 0 {W} {H}" preserveAspectRatio="none" role="img" aria-label={t('graph.label')}>
		<defs>
			<clipPath id={uid + '-top'}><rect x="0" y="0" width={W} height={H / 2} /></clipPath>
			<clipPath id={uid + '-bottom'}><rect x="0" y={H / 2} width={W} height={H / 2} /></clipPath>
			<linearGradient class:swap={you === 'b'} id={uid + '-up'} x1="0" y1="0" x2="0" y2="1">
				<stop offset="0" class="stop-top" stop-opacity="0.3" />
				<stop offset="1" class="stop-top" stop-opacity="0.03" />
			</linearGradient>
			<linearGradient class:swap={you === 'b'} id={uid + '-down'} x1="0" y1="1" x2="0" y2="0">
				<stop offset="0" class="stop-bottom" stop-opacity="0.3" />
				<stop offset="1" class="stop-bottom" stop-opacity="0.03" />
			</linearGradient>
		</defs>
		<path d={area} fill="url(#{uid}-up)" clip-path="url(#{uid}-top)" />
		<path d={area} fill="url(#{uid}-down)" clip-path="url(#{uid}-bottom)" />
		<line x1="0" x2={W} y1={H / 2} y2={H / 2} class="zero" />
		<path d={line} class="line" />
		{#if cursor}
			<line x1={px(cursor.x)} x2={px(cursor.x)} y1="0" y2={H} class="cursor" />
		{/if}
	</svg>
	<span class="side-label top" aria-hidden="true">{topText}</span>
	<span class="side-label bottom" aria-hidden="true">{bottomText}</span>
	{#each marked as p (p.ply)}
		<button
			type="button"
			class={['mark', p.quality]}
			class:on={current === p.ply}
			style:left={left(p.x) + '%'}
			style:top={top(p.y) + '%'}
			data-quality={p.quality}
			aria-label={t('graph.move', { n: Math.ceil(p.ply / 2) })}
			tabindex={onmarker || onselect ? 0 : -1}
			onclick={() => (onmarker ? onmarker(p.ply) : onselect?.(p.ply))}
		></button>
	{/each}
	{#if current !== null}
		<span class="readout" data-testid="eval-graph-readout">
			{t('graph.move', { n: Math.ceil(current / 2) })}
			{#if currentEval?.quality}· {QUALITY_INFO[currentEval.quality].icon}
				{t(('quality.' + currentEval.quality) as MessageKey)}{/if}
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
		background: var(--card-surface, var(--surface-2));
		border: 1px solid var(--border);
		touch-action: none;
	}
	.scrubbable {
		cursor: ew-resize;
		touch-action: none;
		user-select: none;
	}
	.stop-top {
		stop-color: #2563eb;
	}
	.stop-bottom {
		stop-color: #ea580c;
	}
	.swap .stop-top {
		stop-color: #ea580c;
	}
	.swap .stop-bottom {
		stop-color: #2563eb;
	}
	.zero {
		stroke: var(--border-strong);
		stroke-width: 1;
		stroke-dasharray: 3 4;
		vector-effect: non-scaling-stroke;
	}
	.line {
		fill: none;
		stroke: var(--text);
		stroke-opacity: 0.75;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
		vector-effect: non-scaling-stroke;
	}
	.cursor {
		stroke: var(--accent);
		stroke-width: 1.5;
		vector-effect: non-scaling-stroke;
	}
	.side-label {
		position: absolute;
		left: 6px;
		font-size: 10.5px;
		font-weight: 700;
		color: var(--muted);
		pointer-events: none;
		padding: 0 4px;
		border-radius: 4px;
	}
	.side-label.top {
		top: 4px;
	}
	.side-label.bottom {
		bottom: 4px;
	}
	.mark {
		position: absolute;
		width: 12px;
		height: 12px;
		/* Opts out of the global touch height, which stretches the dot into an oval. */
		min-height: 0;
		margin: -6px 0 0 -6px;
		padding: 0;
		border-radius: 50%;
		border: 2px solid var(--card-surface, #fff);
		background: #f28c28;
		cursor: pointer;
	}
	.mark.blunder {
		background: #e53935;
	}
	.mark.good {
		background: #3cb44b;
	}
	.mark.inaccuracy {
		background: #f2c230;
	}
	.mark.best {
		background: #f5b700;
		width: 9px;
		height: 9px;
		margin: -4.5px 0 0 -4.5px;
	}
	.mark.on {
		box-shadow: 0 0 0 2px var(--accent);
	}
	.readout {
		position: absolute;
		right: var(--readout-right, 8px);
		top: 6px;
		font-size: 0.75rem;
		font-weight: 800;
		padding: 2px 8px;
		border-radius: 4px;
		background: color-mix(in srgb, var(--text) 85%, transparent);
		color: var(--bg);
		pointer-events: none;
	}
</style>
