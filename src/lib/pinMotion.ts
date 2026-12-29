export function reducedMotion() {
	return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function pinRise(node: Element) {
	void node;
	const reduce = reducedMotion();
	return {
		duration: reduce ? 60 : 220,
		css: (t: number, u: number) =>
			reduce
				? `opacity: ${t}`
				: `opacity: ${t}; transform: translateY(${u * 8}px) scale(${0.98 + 0.02 * t})`
	};
}

export function pinFade(node: Element, { duration = 180 } = {}) {
	return { duration: reducedMotion() ? 60 : duration, css: (t: number) => `opacity: ${t}` };
}
