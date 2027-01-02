import type { WeaknessKey } from '#lib/analytics/profile.js';
import type { GameType } from '#lib/types.js';

export type ShelfId = 'opening' | 'middle' | 'endgame' | 'selected';
export const SHELVES: readonly ShelfId[] = ['opening', 'middle', 'endgame', 'selected'];

export type BookLevel = 'beginner' | 'improver' | 'advanced';
export const LEVELS: readonly BookLevel[] = ['beginner', 'improver', 'advanced'];

export type BookKind = 'book' | 'puzzle';
export const BOOK_KINDS: readonly BookKind[] = ['book', 'puzzle'];

export interface BookEntry {
	id: string;
	game: GameType;
	shelf: ShelfId;
	title: string;
	/** File name inside static/books/. */
	file: string;
	author?: string;
	level?: BookLevel;
	/** `puzzle` enables interactive solve mode by default and prioritizes it for missions. */
	kind?: BookKind;
	/** Optional skill/weakness tags this book or puzzle pack trains. */
	topics?: WeaknessKey[];
}

/** One move in a game tree. children[0] continues the line; the others are variations. */
export interface LibMove {
	uci: string;
	label: string;
	comment: string;
	/** PGN [%cal] arrows, kept for the annotation feature. */
	arrows: { from: string; to: string; color: string }[];
	/** PGN [%csl] squares, kept for the annotation feature. */
	squares: { square: string; color: string }[];
	children: LibMove[];
}

export interface LibGame {
	headers: Record<string, string>;
	/** Start position, or null for the standard start. */
	startFen: string | null;
	comment: string;
	arrows: LibMove['arrows'];
	squares: LibMove['squares'];
	moves: LibMove[];
}

/** Metadata for one game in a book's list. */
export interface GameInfo {
	index: number;
	title: string;
	red: string;
	black: string;
	result: string;
	event: string;
}

export type BookErrorCode = 'unsupported' | 'broken';

export class BookError extends Error {
	constructor(readonly code: BookErrorCode) {
		super(code);
	}
}

export const MAX_BOOK_BYTES = 25 * 1024 * 1024;

export function emptyMove(uci: string, label: string): LibMove {
	return { uci, label, comment: '', arrows: [], squares: [], children: [] };
}
