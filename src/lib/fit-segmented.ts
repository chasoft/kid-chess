/**
 * Show a segmented row while it fits its container, otherwise fall back to a picker.
 * Calls `set` with the result now and whenever the container or the measured row resizes.
 * Returns a cleanup function.
 */
export function watchSegmentFit(
	container: HTMLElement,
	measure: HTMLElement,
	available: () => number,
	set: (wide: boolean) => void
): () => void {
	const fit = () => set(available() >= measure.scrollWidth);
	const ro = new ResizeObserver(fit);
	ro.observe(container);
	ro.observe(measure);
	fit();
	return () => ro.disconnect();
}
