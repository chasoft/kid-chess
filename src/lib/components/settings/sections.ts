/** Settings sections. The open one lives in the `tab` URL param, so each has its own link. */
export const SECTIONS = [
	'general',
	'language',
	'mode',
	'theme',
	'chess',
	'xiangqi',
	'board',
	'rules',
	'engines',
	'app',
	'about'
] as const;

export type SectionId = (typeof SECTIONS)[number];

export function parseSection(raw: string | null): SectionId | null {
	return SECTIONS.find((id) => id === raw) ?? null;
}

/** Return `href` with its `tab` param replaced, or removed when `section` is null. */
export function withSection(href: string, section: SectionId | null): string {
	const [path, query = ''] = href.split('?');
	const kept = query.split('&').filter((part) => part && !part.startsWith('tab='));
	if (section) kept.push('tab=' + section);
	return kept.length ? path + '?' + kept.join('&') : path;
}
