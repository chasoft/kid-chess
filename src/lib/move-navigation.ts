export type MoveKey = 'first' | 'prev' | 'next' | 'last';

const keys: Record<string, MoveKey> = {
	ArrowLeft: 'prev',
	ArrowRight: 'next',
	Home: 'first',
	End: 'last'
};

/** Navigation key for a visible replay or move list, unless another control owns the key. */
export function moveKey(e: KeyboardEvent, container: HTMLElement | null): MoveKey | null {
	if (!Object.hasOwn(keys, e.key) || !container) return null;
	if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey)
		return null;
	if (!container.getClientRects().length || container.closest('[hidden], [inert]')) return null;

	for (const target of [e.target, document.activeElement]) {
		if (!(target instanceof Element)) continue;
		if (
			(target instanceof HTMLElement && target.isContentEditable) ||
			target.closest(
				'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]'
			)
		)
			return null;
	}

	// The replay screen itself is a dialog; only other open dialogs block navigation.
	const replay = container.closest('[data-testid="replay"]');
	const dialogs = document.querySelectorAll<HTMLElement>(
		'dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]'
	);
	for (const dialog of dialogs) {
		if (dialog === replay || dialog.closest('[hidden], [inert]')) continue;
		if (dialog.getClientRects().length && getComputedStyle(dialog).visibility !== 'hidden')
			return null;
	}
	return keys[e.key];
}

/** Scroll only the move list, never the page, to keep the active move visible. */
export function scrollMoveIntoView(list: HTMLElement | null, selector: string, atStart = false) {
	if (!list) return;
	if (atStart) {
		list.scrollTop = 0;
		return;
	}
	const btn = list.querySelector<HTMLElement>(selector);
	if (!btn) return;
	const top = btn.getBoundingClientRect().top - list.getBoundingClientRect().top - list.clientTop;
	const bottom = top + btn.offsetHeight;
	if (top < 0) list.scrollTop += top;
	else if (bottom > list.clientHeight) list.scrollTop += bottom - list.clientHeight;
}
