import type { GameAdapter } from '#lib/game/types.js';
import type { GameType } from '#lib/types.js';
import type { LibGame, LibMove } from './model.js';
import { playRecorded } from './position.js';

/** A path is the child index chosen at each ply, e.g. [0, 2, 0]. */
export type Path = number[];

export function parsePath(raw: string | null): Path {
	if (!raw) return [];
	if (!/^\d+(\.\d+)*$/.test(raw)) return [];
	return raw.split('.').map(Number).slice(0, 1000);
}

export const formatPath = (path: Path) => path.join('.');

/** Follow a path from the root; stops at the first index that does not exist. */
export function nodeAt(game: LibGame, path: Path): { node: LibMove | null; path: Path } {
	let list = game.moves;
	let node: LibMove | null = null;
	const done: Path = [];
	for (const i of path) {
		const next = list[i];
		if (!next) break;
		node = next;
		done.push(i);
		list = next.children;
	}
	return { node, path: done };
}

/** Moves from the root to the node at path. */
export function lineTo(game: LibGame, path: Path): LibMove[] {
	const out: LibMove[] = [];
	let list = game.moves;
	for (const i of path) {
		const next = list[i];
		if (!next) break;
		out.push(next);
		list = next.children;
	}
	return out;
}

/** The list of sibling moves that contains the node at path (variations at that ply). */
export function siblingsAt(game: LibGame, path: Path): LibMove[] {
	if (!path.length) return game.moves;
	const parent = lineTo(game, path.slice(0, -1));
	return parent.length ? parent[parent.length - 1].children : game.moves;
}

export function nextPath(game: LibGame, path: Path): Path | null {
	const { node } = nodeAt(game, path);
	const children = node ? node.children : game.moves;
	return children.length ? [...path, 0] : null;
}

export function prevPath(path: Path): Path | null {
	return path.length ? path.slice(0, -1) : null;
}

export function lastPath(game: LibGame, path: Path): Path {
	let p = path;
	for (;;) {
		const n = nextPath(game, p);
		if (!n) return p;
		p = n;
	}
}

export interface Position {
	board: GameAdapter;
	/** Side that made the last move, or null at the start. */
	lastSide: 'w' | 'b' | null;
}

/** Position after the moves along path. */
export function positionAt(type: GameType, game: LibGame, path: Path): Position {
	let board = createStart(type, game.startFen);
	let lastSide: 'w' | 'b' | null = null;
	for (const m of lineTo(game, path)) {
		const step = playRecorded(type, board.fen(), m.uci);
		if (!step) break;
		board = createStart(type, step.fen);
		lastSide = step.move.side;
	}
	return { board, lastSide };
}

function createStart(type: GameType, fen: string | null): GameAdapter {
	try {
		return createGame(type, fen ?? undefined);
	} catch {
		return createGame(type);
	}
}

import { createGame } from '#lib/game/index.js';

export interface MoveRow {
	n: number;
	w: Cell | null;
	b: Cell | null;
	/** Variations that replace the black move of this row or follow it. */
	vars: VarLine[];
}

export interface Cell {
	label: string;
	path: Path;
	comment: boolean;
}

export interface VarLine {
	moves: (Cell & { n: number; side: 'w' | 'b' })[];
	depth: number;
}

/**
 * Rows for the move list along the chosen path: the main line through the
 * chosen variations, with other variations listed under the move they replace.
 */
export function moveRows(type: GameType, game: LibGame, path: Path): MoveRow[] {
	const start = createStart(type, game.startFen);
	const firstBlack = start.turn() === 'b';
	const rows: MoveRow[] = [];
	let n = 1;
	let blackNext = firstBlack;
	const row = () => {
		let r = rows[rows.length - 1];
		if (!r || (r.w && r.b) || (blackNext && r.w && !r.b && false)) {
			r = { n, w: null, b: null, vars: [] };
			rows.push(r);
		}
		return r;
	};
	void row;
	let list = game.moves;
	let prefix: Path = [];
	let depthPly = 0;
	const chosen = (i: number) => (i < path.length ? path[i] : 0);
	// Walk the chosen line.
	const cells: { cell: Cell; side: 'w' | 'b'; n: number; alts: VarLine | null }[] = [];
	while (list.length) {
		const idx = Math.min(chosen(depthPly), list.length - 1);
		const side: 'w' | 'b' = blackNext ? 'b' : 'w';
		const m = list[idx];
		const p = [...prefix, idx];
		cells.push({
			cell: { label: m.label, path: p, comment: !!m.comment },
			side,
			n,
			alts:
				list.length > 1
					? {
							depth: 0,
							moves: list
								.map((alt, ai) => ({ alt, ai }))
								.filter(({ ai }) => ai !== idx)
								.map(({ alt, ai }) => ({
									label: alt.label,
									path: [...prefix, ai],
									comment: !!alt.comment,
									n,
									side
								}))
						}
					: null
		});
		if (side === 'b') n++;
		blackNext = !blackNext;
		prefix = p;
		list = m.children;
		depthPly++;
	}
	for (const c of cells) {
		let r = rows[rows.length - 1];
		if (!r || r[c.side]) {
			r = { n: c.n, w: null, b: null, vars: [] };
			rows.push(r);
		}
		r[c.side] = c.cell;
		if (c.alts) r.vars.push(c.alts);
	}
	void type;
	return rows;
}
