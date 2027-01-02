import type { GameAdapter, GameStatus, MoveOption, PieceView, PlayedMove, Side } from './types.js';

export const OTHELLO_PASS = 'pass';

const FILES = 'abcdefgh';
const DIRS = [
	[-1, -1],
	[0, -1],
	[1, -1],
	[-1, 0],
	[1, 0],
	[-1, 1],
	[0, 1],
	[1, 1]
];

const other = (side: Side): Side => (side === 'w' ? 'b' : 'w');

/** Square name from file and rank, rank 0 at the bottom (Black's view): a1 … h8. */
export function othelloSquare(file: number, rank: number): string {
	return FILES[file] + String(rank + 1);
}

export function othelloCoords(square: string): { file: number; rank: number } | null {
	const m = /^([a-h])([1-8])$/.exec(square);
	return m ? { file: FILES.indexOf(m[1]), rank: Number(m[2]) - 1 } : null;
}

/** Board cells indexed by rank * 8 + file, rank 0 at the bottom. */
type Cell = Side | null;

interface Snapshot {
	cells: Cell[];
	turn: Side;
	moves: PlayedMove[];
	result: GameStatus;
}

const PLAYING: GameStatus = { over: false, winner: null, reason: null, check: false };

function startCells(): Cell[] {
	const cells: Cell[] = new Array<Cell>(64).fill(null);
	cells[3 * 8 + 3] = 'b'; // d4
	cells[4 * 8 + 4] = 'b'; // e5
	cells[4 * 8 + 3] = 'w'; // e4
	cells[3 * 8 + 4] = 'w'; // d5
	return cells;
}

/** Discs that placing `side` on (file, rank) would flip. Empty when the move is illegal. */
function flipsAt(cells: Cell[], file: number, rank: number, side: Side): number[] {
	if (file < 0 || file > 7 || rank < 0 || rank > 7 || cells[rank * 8 + file]) return [];
	const out: number[] = [];
	for (const [df, dr] of DIRS) {
		const line: number[] = [];
		let f = file + df;
		let r = rank + dr;
		while (f >= 0 && f < 8 && r >= 0 && r < 8 && cells[r * 8 + f] === other(side)) {
			line.push(r * 8 + f);
			f += df;
			r += dr;
		}
		if (line.length && f >= 0 && f < 8 && r >= 0 && r < 8 && cells[r * 8 + f] === side)
			out.push(...line);
	}
	return out;
}

function hasMove(cells: Cell[], side: Side): boolean {
	for (let i = 0; i < 64; i++)
		if (flipsAt(cells, i % 8, Math.floor(i / 8), side).length) return true;
	return false;
}

/**
 * Othello / Reversi (Cờ Lật): 8×8, Black ('w', the first player) moves first from the four-disc start.
 * A disc must trap a straight line of the other colour, which then flips. A side with no legal move
 * has one move, `pass`, which the play screen makes for it; when neither side can move the game ends and the side
 * with more discs wins.
 */
export class OthelloGame implements GameAdapter {
	readonly gameType = 'othello' as const;
	readonly files = 8;
	readonly ranks = 8;
	readonly intersections = false;
	private cells: Cell[] = startCells();
	private toMove: Side = 'w';
	private moves: PlayedMove[] = [];
	private past: Snapshot[] = [];
	private result: GameStatus = PLAYING;

	turn(): Side {
		return this.toMove;
	}

	pieces(): PieceView[] {
		const out: PieceView[] = [];
		this.cells.forEach((c, i) => {
			if (c) out.push({ square: othelloSquare(i % 8, Math.floor(i / 8)), side: c, role: 'disc' });
		});
		return out;
	}

	pieceAt(square: string): PieceView | null {
		const c = othelloCoords(square);
		const s = c ? this.cells[c.rank * 8 + c.file] : null;
		return s ? { square, side: s, role: 'disc' } : null;
	}

	coords(square: string) {
		return othelloCoords(square);
	}

	squareAt(file: number, rank: number): string {
		return othelloSquare(file, rank);
	}

	legalMoves(): MoveOption[] {
		if (this.result.over) return [];
		if (this.mustPass())
			return [{ uci: OTHELLO_PASS, from: OTHELLO_PASS, to: OTHELLO_PASS, capture: false }];
		const out: MoveOption[] = [];
		for (let i = 0; i < 64; i++) {
			if (!flipsAt(this.cells, i % 8, Math.floor(i / 8), this.toMove).length) continue;
			const sq = othelloSquare(i % 8, Math.floor(i / 8));
			out.push({ uci: sq, from: sq, to: sq, capture: true });
		}
		return out;
	}

	legalMovesFrom(square: string): MoveOption[] {
		return this.legalMoves().filter((m) => m.uci === square);
	}

	needsPromotion(): boolean {
		return false;
	}

	/** Discs flipped by the last placement, for the flip animation. */
	flippedBy(square: string, side: Side): string[] {
		const c = othelloCoords(square);
		if (!c) return [];
		return flipsAt(this.cells, c.file, c.rank, side).map((i) =>
			othelloSquare(i % 8, Math.floor(i / 8))
		);
	}

	private record(uci: string, side: Side, flipped: number): void {
		this.moves = [
			...this.moves,
			{
				uci,
				from: uci,
				to: uci,
				label: uci === OTHELLO_PASS ? 'pass' : uci,
				side,
				captured: flipped ? { square: uci, side: other(side), role: 'disc' } : null,
				castle: false,
				check: false
			}
		];
	}

	/** The side to move has no disc to place. */
	mustPass(): boolean {
		return !this.result.over && !hasMove(this.cells, this.toMove);
	}

	private snapshot(): void {
		this.past.push({
			cells: this.cells,
			turn: this.toMove,
			moves: this.moves,
			result: this.result
		});
	}

	play(uci: string): PlayedMove | null {
		if (this.result.over) return null;
		const side = this.toMove;
		if (uci === OTHELLO_PASS) {
			if (!this.mustPass()) return null;
			this.snapshot();
			this.record(uci, side, 0);
			this.toMove = other(side);
			return this.moves.at(-1)!;
		}
		const c = othelloCoords(uci);
		if (!c) return null;
		const flips = flipsAt(this.cells, c.file, c.rank, side);
		if (!flips.length) return null;
		this.snapshot();
		this.cells = [...this.cells];
		this.cells[c.rank * 8 + c.file] = side;
		for (const i of flips) this.cells[i] = side;
		this.record(uci, side, flips.length);
		this.toMove = other(side);
		if (!hasMove(this.cells, this.toMove) && !hasMove(this.cells, side)) {
			const { black, white } = this.counts();
			const winner = black === white ? 'draw' : black > white ? 'w' : 'b';
			this.result = { over: true, winner, reason: 'discs', check: false };
		}
		return this.moves.at(-1)!;
	}

	undo(): PlayedMove | null {
		const prev = this.past.pop();
		if (!prev) return null;
		const last = this.moves.at(-1)!;
		this.cells = prev.cells;
		this.toMove = prev.turn;
		this.moves = prev.moves;
		this.result = prev.result;
		return last;
	}

	history(): PlayedMove[] {
		return this.moves;
	}

	lastMove() {
		const last = [...this.moves].reverse().find((m) => m.uci !== OTHELLO_PASS);
		return last ? { from: last.from, to: last.to } : null;
	}

	/** The side that passed, when the last move was a pass. */
	passedLast(): Side | null {
		const last = this.moves.at(-1);
		return last && last.uci === OTHELLO_PASS ? last.side : null;
	}

	counts(): { black: number; white: number } {
		let black = 0;
		let white = 0;
		for (const c of this.cells) {
			if (c === 'w') black++;
			else if (c === 'b') white++;
		}
		return { black, white };
	}

	/**
	 * Edax board string: 64 cells from a1 across each rank up to h8 (`X` Black, `O` White, `-` empty),
	 * a space, then the side to move (`X` Black, `O` White). Then `|` and the moves, for replay.
	 */
	fen(): string {
		let s = '';
		for (const c of this.cells) s += c === 'w' ? 'X' : c === 'b' ? 'O' : '-';
		s += ' ' + (this.toMove === 'w' ? 'X' : 'O');
		return s + '|' + this.moves.map((m) => m.uci).join(' ');
	}

	/** The Edax position part of a fen, which is what the engine receives. */
	static boardOf(fen: string): string {
		return fen.split('|')[0];
	}

	status(): GameStatus {
		return this.result;
	}

	checkedKing(): string | null {
		return null;
	}

	captured(): Record<Side, string[]> {
		return { w: [], b: [] };
	}
}

/** Replay the moves of an Othello fen. */
export function othelloFromFen(fen?: string): OthelloGame {
	const g = new OthelloGame();
	if (!fen) return g;
	const moves = (fen.split('|')[1] ?? '').split(/\s+/).filter(Boolean);
	for (const m of moves) g.play(m);
	return g;
}

/**
 * Rebuild the position from the Edax board part alone and compare it with the replayed moves.
 * Used by the engine round-trip test.
 */
export function parseOthelloBoard(board: string): { cells: string; turn: Side } | null {
	const m = /^([XO-]{64}) ([XO])$/.exec(board.trim());
	return m ? { cells: m[1], turn: m[2] === 'X' ? 'w' : 'b' } : null;
}
