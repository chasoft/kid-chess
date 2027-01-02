<script lang="ts">
	import type { Side } from '#lib/game/types.js';
	import { playSound } from '#lib/sound.js';

	let {
		roll,
		remaining,
		turn,
		turnIndex,
		sideOnRight = true,
		animate = true,
		sound = false
	}: {
		roll: [number, number];
		remaining: number[];
		turn: Side;
		turnIndex: number;
		sideOnRight?: boolean;
		animate?: boolean;
		sound?: boolean;
	} = $props();

	/** Target (rotateX, rotateY) in degrees to bring face 1..6 to the front (+Z). */
	const FACE_ROT: Record<number, [number, number]> = {
		1: [0, 0],
		2: [-90, 0],
		3: [0, -90],
		4: [0, 90],
		5: [90, 0],
		6: [0, 180]
	};

	const PIP_GRID: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8]
	};

	const FACES = [1, 2, 3, 4, 5, 6] as const;
	const CELLS = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;

	const isDoubles = $derived(roll[0] === roll[1]);

	/** For each of the 2 physical dice: how many total uses (1, or 2 for doubles) and how many remain. */
	const dieMeta = $derived.by(() => {
		if (isDoubles) {
			const left = remaining.length; // 0..4
			return [
				{ val: roll[0], usesTotal: 2, usesLeft: Math.min(2, Math.max(0, left - 2)) },
				{ val: roll[1], usesTotal: 2, usesLeft: Math.min(2, left) }
			];
		}
		const rem = [...remaining];
		const meta = roll.map((val) => {
			const i = rem.indexOf(val);
			if (i !== -1) {
				rem.splice(i, 1);
				return { val, usesTotal: 1, usesLeft: 1 };
			}
			return { val, usesTotal: 1, usesLeft: 0 };
		});
		return meta;
	});

	interface DieFrame {
		x: number;
		y: number;
		z: number;
		rx: number;
		ry: number;
		rz: number;
		sx: number;
		sy: number;
		sScale: number;
		sOpacity: number;
	}

	/** Deterministic pseudo-random helper in [-1, 1] from (turnIndex, dieIdx, salt). */
	function seededUnit(seed: number, idx: number, salt: number): number {
		let h =
			Math.imul(seed + 17, 0x45d9f3b) ^
			Math.imul(idx + 31, 0x27d4eb2d) ^
			Math.imul(salt, 0x165667b1);
		h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
		h = (h ^ (h >>> 13)) >>> 0;
		return (h / 0xffffffff) * 2 - 1;
	}

	function restFrame(val: number, seed: number, idx: number): DieFrame {
		const [rx, ry] = FACE_ROT[val] ?? [0, 0];
		const rz = seededUnit(seed, idx, 1) * 11;
		const offsetY = seededUnit(seed, idx, 2) * 5;
		return {
			x: 0,
			y: offsetY,
			z: 0,
			rx,
			ry,
			rz,
			sx: 4,
			sy: offsetY + 6,
			sScale: 1,
			sOpacity: 0.42
		};
	}

	let frames = $state<[DieFrame, DieFrame]>([restFrame(1, 0, 0), restFrame(2, 0, 1)]);

	let lastRollKey = '';

	$effect(() => {
		const key = `${turnIndex}:${roll[0]}-${roll[1]}:${turn}`;
		const vals: [number, number] = [roll[0], roll[1]];
		const tIdx = turnIndex;
		const shouldAnimate =
			animate &&
			typeof window !== 'undefined' &&
			!window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		if (!shouldAnimate || key === lastRollKey) {
			lastRollKey = key;
			frames = [restFrame(vals[0], tIdx, 0), restFrame(vals[1], tIdx, 1)];
			return;
		}
		lastRollKey = key;

		if (sound) playSound('dice', true);

		const throwDirX = sideOnRight ? 1 : -1;
		const specs = vals.map((val, idx) => {
			const [endRx, endRy] = FACE_ROT[val] ?? [0, 0];
			const rest = restFrame(val, tIdx, idx);
			const spinsX = (idx === 0 ? 2 : -2) + (seededUnit(tIdx, idx, 3) > 0 ? 1 : -1);
			const spinsY = (idx === 0 ? -2 : 2) + (seededUnit(tIdx, idx, 4) > 0 ? 1 : -1);
			const startX = throwDirX * (105 + idx * 24) + seededUnit(tIdx, idx, 5) * 18;
			const startY = (idx === 0 ? -55 : 48) + seededUnit(tIdx, idx, 6) * 18;
			const startRz = rest.rz + (idx === 0 ? -220 : 250) + seededUnit(tIdx, idx, 7) * 60;
			return {
				delay: idx * 55,
				duration: 640 + idx * 40,
				startX,
				startY,
				endY: rest.y,
				startRx: endRx + spinsX * 360,
				endRx,
				startRy: endRy + spinsY * 360,
				endRy,
				startRz,
				endRz: rest.rz,
				peakZ: 108 + idx * 14
			};
		});

		let raf = 0;
		const t0 = performance.now();

		function step(now: number) {
			const elapsed = now - t0;
			let allDone = true;
			const next: DieFrame[] = [];

			for (let i = 0; i < 2; i++) {
				const s = specs[i];
				const raw = (elapsed - s.delay) / s.duration;
				if (raw < 1) allDone = false;
				const p = Math.max(0, Math.min(1, raw));

				// Horizontal glide eases out smoothly
				const easePos = 1 - Math.pow(1 - p, 2.8);
				const x = s.startX * (1 - easePos);
				const y = s.startY + (s.endY - s.startY) * easePos;

				// 3-arc gravity bounce in Z (toward viewer)
				let z = 0;
				if (p > 0 && p < 0.54) {
					z = Math.sin((p / 0.54) * Math.PI) * s.peakZ;
				} else if (p >= 0.54 && p < 0.82) {
					z = Math.sin(((p - 0.54) / 0.28) * Math.PI) * (s.peakZ * 0.34);
				} else if (p >= 0.82 && p < 1) {
					z = Math.sin(((p - 0.82) / 0.18) * Math.PI) * (s.peakZ * 0.09);
				}

				// 3D tumble slows down strongly after the first bounce
				const easeRot = 1 - Math.pow(1 - p, 3.3);
				const rx = s.startRx + (s.endRx - s.startRx) * easeRot;
				const ry = s.startRy + (s.endRy - s.startRy) * easeRot;
				const rz = s.startRz + (s.endRz - s.startRz) * easeRot;

				next.push({
					x,
					y,
					z,
					rx,
					ry,
					rz,
					sx: x + 4 + z * 0.15,
					sy: y + 6 + z * 0.2,
					sScale: 1 + z * 0.004,
					sOpacity: Math.max(0.12, 0.42 - z * 0.0024)
				});
			}

			frames = [next[0], next[1]];
			if (!allDone) {
				raf = requestAnimationFrame(step);
			}
		}

		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
	});
</script>

<div
	class={['dice-tray', sideOnRight ? 'right' : 'left']}
	data-testid="bg-dice"
	data-side={turn}
	aria-label={`Dice ${roll[0]} and ${roll[1]}`}
>
	{#each dieMeta as die, idx (idx)}
		{@const f = frames[idx]}
		{@const used = die.usesLeft === 0}
		<div class={['die-slot', { used }]}>
			<!-- Ground shadow cast onto the felt -->
			<div
				class="die-shadow"
				style:transform={`translate3d(${f.sx}px, ${f.sy}px, 0) scale(${f.sScale})`}
				style:opacity={used ? f.sOpacity * 0.45 : f.sOpacity}
			></div>

			<!-- 3D Cube -->
			<div
				class={['die-cube', turn === 'w' ? 'ivory' : 'ebony']}
				style:transform={`translate3d(${f.x}px, ${f.y}px, ${f.z}px) rotateZ(${f.rz}deg) rotateX(${f.rx}deg) rotateY(${f.ry}deg)`}
			>
				{#each FACES as face (face)}
					{@const pips = PIP_GRID[face]}
					<div class={`die-face f${face}`}>
						<div class="pip-grid">
							{#each CELLS as cell (cell)}
								<span
									class={[
										'pip',
										{
											on: pips.includes(cell),
											red: face === 1 && turn === 'w'
										}
									]}
								></span>
							{/each}
						</div>
					</div>
				{/each}
			</div>

			{#if isDoubles}
				<div class="doubles-pips" aria-hidden="true">
					<span class={['use-dot', { active: die.usesLeft >= 1 }]}></span>
					<span class={['use-dot', { active: die.usesLeft >= 2 }]}></span>
				</div>
			{/if}
		</div>
	{/each}
</div>

<style>
	.dice-tray {
		--s: clamp(32px, 5.4cqw, 52px);
		--half: calc(var(--s) / 2);
		position: absolute;
		top: 50%;
		transform: translateY(-50%);
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(14px, 2.4cqw, 26px);
		perspective: 760px;
		pointer-events: none;
		z-index: 4;
	}

	/* Centered in the left or right playing half (accounting for the bear-off tray on the right) */
	.dice-tray.left {
		left: 24.5%;
		transform: translate(-50%, -50%);
	}

	.dice-tray.right {
		left: 69%;
		transform: translate(-50%, -50%);
	}

	.die-slot {
		position: relative;
		width: var(--s);
		height: var(--s);
		transform-style: preserve-3d;
		transition: opacity 220ms ease;
	}

	.die-slot.used {
		opacity: 0.36;
	}

	.die-shadow {
		position: absolute;
		inset: 2px;
		border-radius: 22%;
		background: radial-gradient(
			circle,
			rgba(24, 14, 6, 0.72) 0%,
			rgba(24, 14, 6, 0.32) 60%,
			transparent 100%
		);
		filter: blur(4px);
		will-change: transform, opacity;
	}

	.die-cube {
		position: relative;
		width: var(--s);
		height: var(--s);
		transform-style: preserve-3d;
		will-change: transform;
	}

	.die-face {
		position: absolute;
		inset: 0;
		border-radius: 18%;
		backface-visibility: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 15%;
		box-sizing: border-box;
	}

	/* Ivory resin dice (White's turn) */
	.die-cube.ivory .die-face {
		background: radial-gradient(circle at 30% 25%, #ffffff 0%, #f9f3e6 55%, #e6d7bd 100%);
		border: 1.5px solid #c5b08f;
		box-shadow:
			inset 0 2px 3px rgba(255, 255, 255, 0.9),
			inset 0 -3px 5px rgba(132, 102, 65, 0.25);
	}

	/* Slight directional shading on side faces for 3D depth */
	.die-cube.ivory .f3,
	.die-cube.ivory .f4 {
		background: radial-gradient(circle at 30% 25%, #f5ecdc 0%, #e7d8be 70%, #d3be9c 100%);
	}
	.die-cube.ivory .f2,
	.die-cube.ivory .f5 {
		background: radial-gradient(circle at 30% 25%, #f8f1e4 0%, #eadbc3 70%, #d6c2a2 100%);
	}

	/* Ebony / dark walnut resin dice (Black's turn) */
	.die-cube.ebony .die-face {
		background: radial-gradient(circle at 30% 25%, #4b4039 0%, #2b231e 58%, #181310 100%);
		border: 1.5px solid #6b5a4e;
		box-shadow:
			inset 0 2px 3px rgba(255, 240, 220, 0.18),
			inset 0 -3px 6px rgba(0, 0, 0, 0.65);
	}

	.die-cube.ebony .f3,
	.die-cube.ebony .f4 {
		background: radial-gradient(circle at 30% 25%, #3d332d 0%, #221b17 65%, #120e0c 100%);
	}

	.f1 {
		transform: translateZ(var(--half));
	}
	.f6 {
		transform: rotateY(180deg) translateZ(var(--half));
	}
	.f2 {
		transform: rotateX(90deg) translateZ(var(--half));
	}
	.f5 {
		transform: rotateX(-90deg) translateZ(var(--half));
	}
	.f3 {
		transform: rotateY(90deg) translateZ(var(--half));
	}
	.f4 {
		transform: rotateY(-90deg) translateZ(var(--half));
	}

	.pip-grid {
		width: 100%;
		height: 100%;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		place-items: center;
		gap: 4%;
	}

	.pip {
		width: 72%;
		height: 72%;
		border-radius: 50%;
		opacity: 0;
	}

	.pip.on {
		opacity: 1;
	}

	.die-cube.ivory .pip.on {
		background: radial-gradient(circle at 35% 35%, #3b3029 0%, #1c1613 75%);
		box-shadow:
			inset 0 1px 1.5px rgba(0, 0, 0, 0.65),
			0 0.5px 0 rgba(255, 255, 255, 0.8);
	}

	.die-cube.ivory .pip.on.red {
		background: radial-gradient(circle at 35% 35%, #d94132 0%, #9b2217 80%);
		width: 88%;
		height: 88%;
	}

	.die-cube.ebony .pip.on {
		background: radial-gradient(circle at 35% 35%, #fffaf0 0%, #e7d5b5 80%);
		box-shadow:
			inset 0 1px 1.5px rgba(90, 68, 42, 0.45),
			0 0.5px 1px rgba(0, 0, 0, 0.6);
	}

	.doubles-pips {
		position: absolute;
		left: 50%;
		bottom: -14px;
		transform: translateX(-50%);
		display: flex;
		gap: 5px;
	}

	.use-dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: rgba(68, 45, 24, 0.28);
		border: 1px solid rgba(255, 244, 224, 0.4);
		transition:
			opacity 180ms ease,
			transform 180ms ease;
	}

	.use-dot.active {
		background: #f59e0b;
		border-color: #fef3c7;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.45);
	}
</style>
