import type { CreateTypes } from 'canvas-confetti';

const COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#f97316'];

/**
 * Confetti burst on a full-screen canvas that never blocks input.
 * 'update' is a center burst plus two side shots; 'win' is bigger, from side cannons.
 * Returns a cleanup function. Does nothing when the user prefers reduced motion.
 */
export function celebrate(kind: 'update' | 'win'): () => void {
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
	let canvas: HTMLCanvasElement | null = null;
	let fire: CreateTypes | null = null;
	let stopped = false;
	const timers: ReturnType<typeof setTimeout>[] = [];
	void import('canvas-confetti').then(({ default: confetti }) => {
		if (stopped) return;
		canvas = document.createElement('canvas');
		canvas.setAttribute('aria-hidden', 'true');
		canvas.dataset.testid = 'confetti';
		Object.assign(canvas.style, {
			position: 'fixed',
			inset: '0',
			width: '100%',
			height: '100%',
			pointerEvents: 'none',
			zIndex: '2147483647'
		});
		document.body.appendChild(canvas);
		// No worker: a blob worker would be blocked by the page's COEP.
		fire = confetti.create(canvas, { resize: true, useWorker: false });
		const shot = (opts: confetti.Options) => void fire?.({ colors: COLORS, ticks: 240, ...opts });
		if (kind === 'update') {
			shot({ particleCount: 80, spread: 80, startVelocity: 50, origin: { x: 0.5, y: 0.6 } });
			timers.push(
				setTimeout(
					() =>
						shot({
							particleCount: 50,
							angle: 60,
							spread: 55,
							startVelocity: 55,
							origin: { x: 0, y: 0.75 }
						}),
					250
				)
			);
			timers.push(
				setTimeout(
					() =>
						shot({
							particleCount: 50,
							angle: 120,
							spread: 55,
							startVelocity: 55,
							origin: { x: 1, y: 0.75 }
						}),
					400
				)
			);
		} else {
			const cannon = () => {
				shot({
					particleCount: 90,
					angle: 60,
					spread: 60,
					startVelocity: 70,
					origin: { x: 0, y: 0.8 }
				});
				shot({
					particleCount: 90,
					angle: 120,
					spread: 60,
					startVelocity: 70,
					origin: { x: 1, y: 0.8 }
				});
			};
			cannon();
			timers.push(setTimeout(cannon, 450));
			timers.push(
				setTimeout(
					() =>
						shot({
							particleCount: 120,
							spread: 120,
							startVelocity: 45,
							origin: { x: 0.5, y: 0.4 }
						}),
					800
				)
			);
		}
	});
	return () => {
		stopped = true;
		timers.forEach(clearTimeout);
		fire?.reset();
		canvas?.remove();
	};
}
