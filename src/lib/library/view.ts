// Pure helpers for browsing the library.
export const PAGE_SIZE = 10;

/** Lower case without accents, so "lai ly huynh" finds "Lại Lý Huynh". */
export function fold(text: string): string {
	return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
}

/** A matcher that is true when every word of the query is in the text. */
export function matcher(query: string): (text: string) => boolean {
	const words = fold(query).split(/\s+/).filter(Boolean);
	return (text) => {
		const hay = fold(text);
		return words.every((w) => hay.includes(w));
	};
}

export const pageCount = (items: number) => Math.max(1, Math.ceil(items / PAGE_SIZE));

/**
 * Page numbers (0-based) for a one-row pager; null is a gap shown as "…".
 * Long lists always give 7 slots, so the row never wraps or changes width.
 */
export function pagerSlots(page: number, count: number): (number | null)[] {
	if (count <= 7) return Array.from({ length: count }, (_, i) => i);
	const last = count - 1;
	if (page < 4) return [0, 1, 2, 3, 4, null, last];
	if (page > count - 5) return [0, null, last - 4, last - 3, last - 2, last - 1, last];
	return [0, null, page - 1, page, page + 1, null, last];
}

/** "2 hours ago" in the app language. */
export function timeAgo(then: number, now: number, locale: string): string {
	const minutes = Math.floor((now - then) / 60_000);
	const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto', style: 'short' });
	if (minutes < 1) return rtf.format(0, 'second');
	if (minutes < 60) return rtf.format(-minutes, 'minute');
	if (minutes < 60 * 24) return rtf.format(-Math.floor(minutes / 60), 'hour');
	return rtf.format(-Math.floor(minutes / (60 * 24)), 'day');
}

/** The players, else the game's own title; empty when it has neither. */
export function gameTitle(g: { title: string; red: string; black: string }): string {
	if (g.red || g.black) return (g.red || '?') + ' – ' + (g.black || '?');
	return g.title;
}
