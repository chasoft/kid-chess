<script lang="ts">
	import { NOTE_COLORS, type Mark, type Note, type NoteColor } from './model.js';
	import { noteTool } from './session.svelte.js';

	let {
		host,
		notes,
		active,
		color,
		mark,
		onarrow,
		onmark,
		onremove
	}: {
		host: HTMLElement;
		notes: readonly Note[];
		/** Annotation mode: pointer gestures draw instead of moving pieces. */
		active: boolean;
		color: NoteColor;
		/** Mark placed by a tap, or null when taps do nothing. */
		mark: Mark | null;
		onarrow: (from: string, to: string) => void;
		onmark: (square: string, mark: Mark) => void;
		onremove: (note: Note, afterFirstTap: boolean) => void;
	} = $props();

	const FILES = 'abcdefghi';
	const COLOR: Record<NoteColor, string> = {
		green: '#16a34a',
		red: '#e11d48',
		blue: '#2563eb',
		yellow: '#f59e0b'
	};

	interface Geom {
		left: number;
		top: number;
		width: number;
		height: number;
		cell: number;
		pad: number;
		files: number;
		ranks: number;
		flipped: boolean;
		xq: boolean;
	}

	let geom = $state.raw<Geom | null>(null);
	let preview = $state.raw<{ from: string; x: number; y: number } | null>(null);

	function readGeom(): void {
		const c = host.querySelector<HTMLCanvasElement>('[data-testid=board-canvas]');
		if (!c || !c.dataset.cell) {
			geom = null;
			return;
		}
		const d = c.dataset;
		geom = {
			left: c.offsetLeft,
			top: c.offsetTop,
			width: c.clientWidth,
			height: c.clientHeight,
			cell: Number(d.cell),
			pad: Number(d.pad),
			files: Number(d.files),
			ranks: Number(d.ranks),
			flipped: d.flipped === 'true',
			xq: d.game !== 'chess'
		};
	}

	$effect(() => {
		readGeom();
		const obs = new MutationObserver(readGeom);
		obs.observe(host, {
			subtree: true,
			childList: true,
			attributes: true,
			attributeFilter: ['data-cell', 'data-flipped', 'data-game', 'style']
		});
		const ro = new ResizeObserver(readGeom);
		ro.observe(host);
		return () => {
			obs.disconnect();
			ro.disconnect();
		};
	});

	function center(g: Geom, square: string): { x: number; y: number } | null {
		const file = FILES.indexOf(square[0]);
		const n = Number(square.slice(1));
		if (file < 0 || file >= g.files) return null;
		const rank = g.xq ? n : n - 1;
		if (!Number.isInteger(rank) || rank < 0 || rank >= g.ranks) return null;
		const f = g.flipped ? g.files - 1 - file : file;
		const r = g.flipped ? rank : g.ranks - 1 - rank;
		if (g.xq) return { x: g.pad + f * g.cell, y: g.pad + r * g.cell };
		return { x: (f + 0.5) * g.cell, y: (r + 0.5) * g.cell };
	}

	function squareAt(g: Geom, x: number, y: number): string | null {
		let f: number;
		let r: number;
		if (g.xq) {
			f = Math.round((x - g.pad) / g.cell);
			r = Math.round((y - g.pad) / g.cell);
			if (Math.hypot(x - (g.pad + f * g.cell), y - (g.pad + r * g.cell)) > g.cell * 0.6)
				return null;
		} else {
			f = Math.floor(x / g.cell);
			r = Math.floor(y / g.cell);
		}
		if (f < 0 || r < 0 || f >= g.files || r >= g.ranks) return null;
		const rank = g.flipped ? r : g.ranks - 1 - r;
		return FILES[g.flipped ? g.files - 1 - f : f] + String(g.xq ? rank : rank + 1);
	}

	type Point = { x: number; y: number };

	function local(e: MouseEvent): Point | null {
		const c = host.querySelector('[data-testid=board-canvas]');
		if (!c) return null;
		const r = c.getBoundingClientRect();
		return { x: e.clientX - r.left, y: e.clientY - r.top };
	}

	/** The annotation under a point: small icons first, then arrows, then circles around squares. */
	function hitNote(g: Geom, p: Point, touch: boolean): Note | null {
		let icon: Note | null = null;
		let arrow: Note | null = null;
		let circle: Note | null = null;
		let iconDistance = Infinity;
		let arrowDistance = Infinity;
		let circleDistance = Infinity;
		for (const n of notes) {
			if (n.kind === 'mark') {
				const c = center(g, n.square);
				if (!c) continue;
				if (n.mark === 'circle') {
					const d = Math.hypot(p.x - c.x, p.y - c.y);
					if (d <= g.cell * 0.5 && d <= circleDistance) {
						circle = n;
						circleDistance = d;
					}
				} else {
					const d = Math.hypot(p.x - c.x - g.cell * 0.3, p.y - c.y + g.cell * 0.3);
					if (d <= g.cell * (touch ? 0.32 : 0.27) && d <= iconDistance) {
						icon = n;
						iconDistance = d;
					}
				}
			} else {
				const a = center(g, n.from);
				const b = center(g, n.to);
				if (!a || !b) continue;
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const length2 = dx * dx + dy * dy;
				const t = length2
					? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length2))
					: 0;
				const d = Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
				const radius = Math.max(touch ? 16 : 12, g.cell * (touch ? 0.28 : 0.22));
				if (d <= radius && d <= arrowDistance) {
					arrow = n;
					arrowDistance = d;
				}
			}
		}
		return icon ?? arrow ?? circle;
	}

	interface Tap {
		x: number;
		y: number;
		time: number;
		hit: Note;
		after: readonly Note[];
		edited: boolean;
		removed: boolean;
	}

	let lastTap: Tap | null = null;
	let press: {
		id: number;
		square: string | null;
		x: number;
		y: number;
		dragged: boolean;
		hit: Note | null;
		previous: Tap | null;
	} | null = null;
	let frame = 0;
	let pendingPoint: Point | null = null;

	// Control-click is the secondary click on a Mac.
	const secondary = (e: PointerEvent): boolean =>
		e.button === 2 || (e.button === 0 && e.ctrlKey && e.pointerType === 'mouse');

	function down(e: PointerEvent): void {
		if (!active || !geom) return;
		const p = local(e);
		if (secondary(e)) {
			e.stopPropagation();
			e.preventDefault();
			lastTap = null;
			const c = host.querySelector('[data-testid=board-canvas]');
			const r = c?.getBoundingClientRect();
			if (p && r && p.x >= 0 && p.y >= 0 && p.x <= r.width && p.y <= r.height)
				noteTool.color =
					NOTE_COLORS[(NOTE_COLORS.indexOf(noteTool.color) + 1) % NOTE_COLORS.length];
			return;
		}
		if (e.button > 0) return;
		if (!p) return;
		const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
		const square = squareAt(geom, p.x, p.y);
		const hit = hitNote(geom, p, touch);
		const distance = touch ? Math.max(24, geom.cell * 0.4) : Math.max(10, geom.cell * 0.2);
		const previous =
			lastTap &&
			notes === lastTap.after &&
			performance.now() - lastTap.time <= 450 &&
			Math.hypot(p.x - lastTap.x, p.y - lastTap.y) <= distance
				? lastTap
				: null;
		lastTap = null;
		if (!square && !hit && !previous) return;
		e.stopPropagation();
		e.preventDefault();
		press = { id: e.pointerId, square, x: p.x, y: p.y, dragged: false, hit, previous };
		host.setPointerCapture(e.pointerId);
	}

	function move(e: PointerEvent): void {
		if (!press || e.pointerId !== press.id) return;
		e.stopPropagation();
		const p = local(e);
		if (!p) return;
		const threshold = e.pointerType === 'touch' ? 10 : 6;
		if (!press.dragged && Math.hypot(p.x - press.x, p.y - press.y) > threshold)
			press.dragged = true;
		if (!press.dragged) return;
		pendingPoint = p;
		if (!frame)
			frame = requestAnimationFrame(() => {
				frame = 0;
				if (press?.square && pendingPoint) preview = { from: press.square, ...pendingPoint };
			});
	}

	function up(e: PointerEvent): void {
		if (e.button === 2) {
			e.stopPropagation();
			return;
		}
		if (!press || e.pointerId !== press.id) return;
		e.stopPropagation();
		const pr = press;
		press = null;
		preview = null;
		const p = local(e);
		const target = p && geom ? squareAt(geom, p.x, p.y) : null;
		lastTap = null;
		if (pr.dragged) {
			if (pr.square && target && target !== pr.square) onarrow(pr.square, target);
			return;
		}
		const previous = pr.previous;
		if (previous && notes === previous.after) {
			if (previous.removed) {
				// A third quick tap must not put a new icon where one was just removed.
				lastTap = { ...previous, time: performance.now() };
			} else {
				onremove(previous.hit, previous.edited);
				lastTap = {
					...previous,
					time: performance.now(),
					after: notes,
					edited: false,
					removed: true
				};
			}
			return;
		}
		const before = notes;
		if (mark && pr.square) onmark(pr.square, mark);
		if (pr.hit)
			lastTap = {
				x: pr.x,
				y: pr.y,
				time: performance.now(),
				hit: pr.hit,
				after: notes,
				edited: notes !== before,
				removed: false
			};
	}

	function contextMenu(e: MouseEvent): void {
		e.preventDefault();
		e.stopPropagation();
	}

	function cancel(): void {
		press = null;
		preview = null;
		lastTap = null;
	}

	$effect(() => {
		if (!active) return;
		const opts = { capture: true };
		host.addEventListener('pointerdown', down, opts);
		host.addEventListener('pointermove', move, opts);
		host.addEventListener('pointerup', up, opts);
		host.addEventListener('pointercancel', cancel, opts);
		host.addEventListener('contextmenu', contextMenu, opts);
		return () => {
			host.removeEventListener('pointerdown', down, opts);
			host.removeEventListener('pointermove', move, opts);
			host.removeEventListener('pointerup', up, opts);
			host.removeEventListener('pointercancel', cancel, opts);
			host.removeEventListener('contextmenu', contextMenu, opts);
			cancelAnimationFrame(frame);
			frame = 0;
			cancel();
		};
	});

	interface ArrowShape {
		x1: number;
		y1: number;
		x2: number;
		y2: number;
		head: string;
		color: string;
		key: string;
	}

	function arrowShape(
		g: Geom,
		a: { x: number; y: number },
		b: { x: number; y: number },
		color: string,
		key: string
	): ArrowShape | null {
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const len = Math.hypot(dx, dy);
		if (len < 2) return null;
		const ux = dx / len;
		const uy = dy / len;
		const head = g.cell * 0.36;
		const tipX = b.x - ux * g.cell * 0.1;
		const tipY = b.y - uy * g.cell * 0.1;
		const bx = tipX - ux * head;
		const by = tipY - uy * head;
		const w = head * 0.55;
		return {
			x1: a.x + ux * g.cell * 0.2,
			y1: a.y + uy * g.cell * 0.2,
			x2: bx + ux * 2,
			y2: by + uy * 2,
			head: `${tipX},${tipY} ${bx - uy * w},${by + ux * w} ${bx + uy * w},${by - ux * w}`,
			color,
			key
		};
	}

	const arrows = $derived.by((): ArrowShape[] => {
		const g = geom;
		if (!g) return [];
		const out: ArrowShape[] = [];
		notes.forEach((n, i) => {
			if (n.kind !== 'arrow') return;
			const a = center(g, n.from);
			const b = center(g, n.to);
			const s = a && b && arrowShape(g, a, b, COLOR[n.color], i + n.from + n.to);
			if (s) out.push(s);
		});
		return out;
	});

	const previewShape = $derived.by((): ArrowShape | null => {
		const g = geom;
		if (!g || !preview) return null;
		const a = center(g, preview.from);
		return a && arrowShape(g, a, preview, COLOR[color], 'preview');
	});

	const marks = $derived.by(() => {
		const g = geom;
		if (!g) return [];
		return notes.flatMap((n, i) => {
			if (n.kind !== 'mark') return [];
			const c = center(g, n.square);
			return c ? [{ ...n, ...c, i, fill: COLOR[n.color] }] : [];
		});
	});

	const STAR =
		'M0 -1L0.225 -0.309L0.951 -0.309L0.363 0.118L0.588 0.809L0 0.382L-0.588 0.809L-0.363 0.118L-0.951 -0.309L-0.225 -0.309Z';
</script>

{#if geom}
	<svg
		class="note-layer"
		data-testid="note-layer"
		data-notes={notes.length}
		aria-hidden="true"
		style:left={geom.left + 'px'}
		style:top={geom.top + 'px'}
		width={geom.width}
		height={geom.height}
		viewBox="0 0 {geom.width} {geom.height}"
	>
		{#each marks as m (m.i)}
			<g data-testid="note-mark" data-square={m.square} data-mark={m.mark} data-color={m.color}>
				{#if m.mark === 'circle'}
					<circle
						cx={m.x}
						cy={m.y}
						r={geom.cell * 0.44}
						fill="none"
						stroke={m.fill}
						stroke-width={Math.max(3, geom.cell * 0.08)}
						opacity="0.9"
					/>
				{:else}
					{@const bx = m.x + geom.cell * 0.3}
					{@const by = m.y - geom.cell * 0.3}
					{@const s = geom.cell * 0.2}
					<circle
						cx={bx}
						cy={by}
						r={s * 1.15}
						fill={m.fill}
						stroke="#fff"
						stroke-width={Math.max(1.5, s * 0.16)}
					/>
					{#if m.mark === 'star'}
						<path d={STAR} transform="translate({bx} {by}) scale({s})" fill="#fff" />
					{:else if m.mark === 'check'}
						<path
							d="M{bx - s * 0.55} {by} l{s * 0.4} {s * 0.42} l{s * 0.75} {-s * 0.8}"
							fill="none"
							stroke="#fff"
							stroke-width={s * 0.28}
							stroke-linecap="round"
							stroke-linejoin="round"
						/>
					{:else if m.mark === 'cross'}
						<path
							d="M{bx - s * 0.45} {by - s * 0.45} l{s * 0.9} {s * 0.9} M{bx + s * 0.45} {by -
								s * 0.45} l{-s * 0.9} {s * 0.9}"
							stroke="#fff"
							stroke-width={s * 0.28}
							stroke-linecap="round"
						/>
					{:else}
						<text
							x={bx}
							y={by}
							fill="#fff"
							font-size={s * 1.6}
							font-weight="800"
							text-anchor="middle"
							dominant-baseline="central"
						>
							{m.mark === 'bang' ? '!' : m.mark === 'question' ? '?' : m.mark}
						</text>
					{/if}
				{/if}
			</g>
		{/each}
		{#each [...arrows, ...(previewShape ? [previewShape] : [])] as a (a.key)}
			<g
				data-testid={a.key === 'preview' ? 'note-preview' : 'note-arrow'}
				opacity={a.key === 'preview' ? 0.6 : 0.85}
			>
				<line
					x1={a.x1}
					y1={a.y1}
					x2={a.x2}
					y2={a.y2}
					stroke={a.color}
					stroke-width={Math.max(4, geom.cell * 0.15)}
					stroke-linecap="round"
				/>
				<polygon points={a.head} fill={a.color} />
			</g>
		{/each}
	</svg>
{/if}

<style>
	.note-layer {
		position: absolute;
		pointer-events: none;
		overflow: visible;
		z-index: 2;
	}
</style>
