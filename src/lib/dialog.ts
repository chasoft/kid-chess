/** Focus trap for modal dialogs. Restores focus to the opener when the node is removed. */
export function trapDialog(
	node: HTMLElement,
	onclose?: (() => void) | { close?: () => void; containerFocus?: boolean }
) {
	const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

	const items = () =>
		[
			...node.querySelectorAll<HTMLElement>(
				'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'
			)
		].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);

	const close = typeof onclose === 'function' ? onclose : onclose?.close;
	const containerFocus = typeof onclose === 'object' && onclose?.containerFocus === true;
	queueMicrotask(() => {
		if (containerFocus) return node.focus({ preventScroll: true });
		const first = items()[0];
		(first ?? node).focus();
	});

	function onKey(e: KeyboardEvent) {
		if (e.key === 'Escape' && close) {
			e.preventDefault();
			e.stopPropagation();
			close();
			return;
		}
		if (e.key !== 'Tab') return;
		const list = items();
		if (list.length === 0) {
			e.preventDefault();
			node.focus();
			return;
		}
		const first = list[0];
		const last = list[list.length - 1];
		const active = document.activeElement;
		if (e.shiftKey && (active === first || !node.contains(active))) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && (active === last || !node.contains(active))) {
			e.preventDefault();
			first.focus();
		}
	}

	node.addEventListener('keydown', onKey);
	if (!node.hasAttribute('tabindex')) node.tabIndex = -1;

	return {
		destroy() {
			node.removeEventListener('keydown', onKey);
			opener?.focus();
		}
	};
}
