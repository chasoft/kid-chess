export type VersionDiff = {
	/** Unchanged start of the current version. */
	prefix: string;
	/** Current version from the first differing segment to the end. */
	changed: string;
	/** New version from the first differing segment to the end. */
	next: string;
};

const VERSION = /^(\d+)\.(\d+)\.(\d+)-(\d{2}:\d{2})$/;
const SEPARATORS = ['.', '.', '-'];

function segments(version: string): string[] | null {
	const match = VERSION.exec(version);
	return match ? match.slice(1, 5) : null;
}

function fromSegment(parts: string[], start: number): string {
	let out = parts[start] ?? '';
	for (let i = start; i < parts.length - 1; i++) out += SEPARATORS[i] + parts[i + 1];
	return out;
}

/** Compare `YYYY.MM.BUILD-HH:MM` versions by segment, not by character. */
export function versionDiff(current: string, next: string): VersionDiff {
	const a = segments(current);
	const b = segments(next);
	if (!a || !b) return { prefix: '', changed: current, next };
	let start = 0;
	while (start < a.length && a[start] === b[start]) start++;
	if (start === a.length) return { prefix: current, changed: '', next: '' };
	const changed = fromSegment(a, start);
	return {
		prefix: current.slice(0, current.length - changed.length),
		changed,
		next: fromSegment(b, start)
	};
}
