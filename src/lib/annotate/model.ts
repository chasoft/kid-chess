/**
 * Board annotations (arrows and marks), shared by chess, xiangqi and future xiangqi-like games.
 * Squares are the game's own square names; positions are opaque keys chosen by the caller.
 */

export const NOTE_COLORS = ['green', 'red', 'blue', 'yellow'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

/** Annotation palette colours, shared by the tools, the drawn notes and the cursor. */
export const NOTE_COLOR_HEX: Record<NoteColor, string> = {
	green: '#16a34a',
	red: '#e11d48',
	blue: '#2563eb',
	yellow: '#f59e0b'
};

export const MARKS = [
	'circle',
	'star',
	'check',
	'cross',
	'bang',
	'question',
	'1',
	'2',
	'3'
] as const;
export type Mark = (typeof MARKS)[number];

export interface ArrowNote {
	kind: 'arrow';
	from: string;
	to: string;
	color: NoteColor;
}
export interface MarkNote {
	kind: 'mark';
	square: string;
	mark: Mark;
	color: NoteColor;
}
export type Note = ArrowNote | MarkNote;

/**
 * Notes per position key, in drawing order. A position edited down to nothing keeps an empty
 * list, so callers that start from other notes (book arrows) know it was cleared.
 */
export type NoteBook = Record<string, Note[]>;

/** One undo step: the notes a position had before a change. */
export interface NoteStep {
	key: string;
	before: Note[];
}

export interface NoteState {
	book: NoteBook;
	undo: NoteStep[];
}

export const emptyNotes = (): NoteState => ({ book: {}, undo: [] });

export const mainKey = (ply: number): string => 'm' + ply;
export const variationKey = (branchId: string, step: number): string =>
	'v:' + branchId + ':' + step;

const sameSpot = (a: Note, b: Note): boolean =>
	a.kind === 'arrow' && b.kind === 'arrow'
		? a.from === b.from && a.to === b.to
		: a.kind === 'mark' && b.kind === 'mark' && a.square === b.square && a.mark === b.mark;

/**
 * Add a note. The same arrow or mark again removes it; with another color it takes the new color.
 * Returns the same state when nothing changes.
 */
export function toggleNote(state: NoteState, key: string, note: Note): NoteState {
	const list = state.book[key] ?? [];
	const i = list.findIndex((n) => sameSpot(n, note));
	let next: Note[];
	if (i < 0) next = [...list, note];
	else if (list[i].color === note.color) next = list.filter((_, j) => j !== i);
	else next = list.map((n, j) => (j === i ? { ...n, color: note.color } : n));
	return replace(state, key, next);
}

/**
 * Remove exactly one note. When the first tap of a double click already edited the notes,
 * drop that edit too, so the whole double click is one undo step.
 */
export function removeNote(
	state: NoteState,
	key: string,
	note: Note,
	afterFirstTap = false
): NoteState {
	let base = state;
	if (afterFirstTap) {
		const last = state.undo.at(-1);
		if (!last || last.key !== key) return state;
		base = {
			book: { ...state.book, [key]: last.before },
			undo: state.undo.slice(0, -1)
		};
	}
	const list = base.book[key] ?? [];
	const i = list.findIndex((n) => sameSpot(n, note));
	if (i < 0) return state;
	return replace(
		base,
		key,
		list.filter((_, j) => j !== i)
	);
}

/** Remove every note on one position. */
export function clearNotes(state: NoteState, key: string): NoteState {
	return replace(state, key, []);
}

/** Undo the last change, on whichever position it happened. */
export function undoNote(state: NoteState): NoteState {
	const step = state.undo.at(-1);
	if (!step) return state;
	const book = { ...state.book };
	book[step.key] = step.before;
	return { book, undo: state.undo.slice(0, -1) };
}

function replace(state: NoteState, key: string, next: Note[]): NoteState {
	const book = { ...state.book };
	book[key] = next;
	return { book, undo: [...state.undo, { key, before: state.book[key] ?? [] }] };
}

/**
 * Drop notes of positions that no longer exist: main-line plies after `mainLength`,
 * and variation positions whose branch is gone.
 */
export function pruneNotes(
	state: NoteState,
	mainLength: number,
	branchIds: readonly string[]
): NoteState {
	const keep = (key: string): boolean => {
		if (key[0] === 'm') return Number(key.slice(1)) <= mainLength;
		if (key.startsWith('v:')) return branchIds.includes(key.slice(2, key.lastIndexOf(':')));
		return true;
	};
	const keys = Object.keys(state.book);
	if (keys.every(keep) && state.undo.every((s) => keep(s.key))) return state;
	const book: NoteBook = {};
	for (const k of keys) if (keep(k)) book[k] = state.book[k];
	return { book, undo: state.undo.filter((s) => keep(s.key)) };
}

export const hasNotes = (book: NoteBook | undefined): boolean =>
	!!book && Object.values(book).some((list) => list.length > 0);

const SQUARE = /^[a-i][0-9]$/;
const isColor = (v: unknown): v is NoteColor => NOTE_COLORS.includes(v as NoteColor);
const isSquare = (v: unknown): v is string => typeof v === 'string' && SQUARE.test(v);

function readNote(v: unknown): Note | null {
	if (typeof v !== 'object' || v === null) return null;
	const n = v as Record<string, unknown>;
	if (!isColor(n.color)) return null;
	if (n.kind === 'arrow' && isSquare(n.from) && isSquare(n.to) && n.from !== n.to)
		return { kind: 'arrow', from: n.from, to: n.to, color: n.color };
	if (n.kind === 'mark' && isSquare(n.square) && MARKS.includes(n.mark as Mark))
		return { kind: 'mark', square: n.square, mark: n.mark as Mark, color: n.color };
	return null;
}

/** Read a stored notebook, dropping anything malformed. Undefined when there is nothing valid. */
export function readNoteBook(raw: unknown): NoteBook | undefined {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
	const out: NoteBook = {};
	for (const [key, list] of Object.entries(raw)) {
		if (!/^(m\d{1,4}|v:[\w-]{1,60}:\d{1,4})$/.test(key) || !Array.isArray(list)) continue;
		const notes = list.map(readNote).filter((n): n is Note => n !== null);
		if (notes.length) out[key] = notes;
	}
	return hasNotes(out) ? out : undefined;
}

/** Plain copy for storage (drops Svelte proxies). */
export function storeNotes(book: NoteBook): NoteBook | undefined {
	return hasNotes(book) ? (JSON.parse(JSON.stringify(book)) as NoteBook) : undefined;
}

const PGN_COLORS: Record<string, NoteColor> = {
	green: 'green',
	red: 'red',
	blue: 'blue',
	yellow: 'yellow'
};

/** PGN [%cal] arrows and [%csl] squares (shown as circles) as notes. */
export function pgnNotes(
	arrows: readonly { from: string; to: string; color: string }[],
	squares: readonly { square: string; color: string }[]
): Note[] {
	const out: Note[] = [];
	for (const s of squares)
		out.push({
			kind: 'mark',
			square: s.square,
			mark: 'circle',
			color: PGN_COLORS[s.color] ?? 'green'
		});
	for (const a of arrows)
		if (a.from !== a.to)
			out.push({ kind: 'arrow', from: a.from, to: a.to, color: PGN_COLORS[a.color] ?? 'green' });
	return out;
}
