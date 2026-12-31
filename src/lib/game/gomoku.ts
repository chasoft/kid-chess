import type { GameType } from '#lib/types.js';
import type { GameAdapter, GameStatus, MoveOption, PieceView, PlayedMove, Side } from './types.js';

export const GOMOKU_SIZE = 15;
const FILES = 'abcdefghijklmno';
const DIRS = [
	[1, 0],
	[0, 1],
	[1, 1],
	[1, -1]
] as const;

export function gomokuSquare(file: number, rank: number): string {
	return FILES[file] + String(rank);
}

export function gomokuCoords(square: string): { file: number; rank: number } | null {
	const m = /^([a-o])(1[0-4]|[0-9])$/.exec(square);
	return m ? { file: FILES.indexOf(m[1]), rank: Number(m[2]) } : null;
}

/** Move list label: file letter and row number counted from 1, e.g. H8. */
export function gomokuLabel(square: string): string {
	const c = gomokuCoords(square);
	return c ? FILES[c.file].toUpperCase() + String(c.rank + 1) : square;
}

type Cell = Side | null;

/**
 * Freestyle Gomoku (Cờ ca rô): 15×15, Black ('w') moves first, five or more in a row wins.
 * A move is the intersection name, e.g. h7.
 */
export class GomokuGame implements GameAdapter {
	readonly gameType: GameType = 'gomoku';
	readonly files = GOMOKU_SIZE;
	readonly ranks = GOMOKU_SIZE;
	readonly intersections = true;
	private cells: Cell[] = new Array<Cell>(GOMOKU_SIZE * GOMOKU_SIZE).fill(null);
	private moves: PlayedMove[] = [];
	private line: string[] = [];
	private result: GameStatus = { over: false, winner: null, reason: null, check: false };

	turn(): Side {
		return this.moves.length % 2 === 0 ? 'w' : 'b';
	}

	pieces(): PieceView[] {
		const out: PieceView[] = [];
		this.cells.forEach((side, i) => {
			if (side)
				out.push({
					square: gomokuSquare(i % GOMOKU_SIZE, Math.floor(i / GOMOKU_SIZE)),
					side,
					role: 'stone'
				});
		});
		return out;
	}

	pieceAt(square: string): PieceView | null {
		const side = this.at(square);
		return side ? { square, side, role: 'stone' } : null;
	}

	private at(square: string): Cell {
		const c = gomokuCoords(square);
		return c ? this.cells[c.rank * GOMOKU_SIZE + c.file] : null;
	}

	coords(square: string) {
		return gomokuCoords(square);
	}

	squareAt(file: number, rank: number): string {
		return gomokuSquare(file, rank);
	}

	legalMoves(): MoveOption[] {
		if (this.result.over) return [];
		const out: MoveOption[] = [];
		this.cells.forEach((side, i) => {
			if (!side) {
				const sq = gomokuSquare(i % GOMOKU_SIZE, Math.floor(i / GOMOKU_SIZE));
				out.push({ uci: sq, from: sq, to: sq, capture: false });
			}
		});
		return out;
	}

	/** Every empty intersection is a legal placement, whichever one is tapped. */
	legalMovesFrom(): MoveOption[] {
		return this.legalMoves();
	}

	needsPromotion(): boolean {
		return false;
	}

	play(uci: string): PlayedMove | null {
		const c = gomokuCoords(uci);
		if (!c || this.result.over) return null;
		const i = c.rank * GOMOKU_SIZE + c.file;
		if (this.cells[i]) return null;
		const side = this.turn();
		this.cells[i] = side;
		const played: PlayedMove = {
			uci,
			from: uci,
			to: uci,
			label: gomokuLabel(uci),
			side,
			captured: null,
			castle: false,
			check: false
		};
		this.moves.push(played);
		this.line = this.lineThrough(c.file, c.rank, side);
		if (this.line.length >= 5) {
			this.result = { over: true, winner: side, reason: 'five-in-a-row', check: false };
		} else if (this.moves.length === this.cells.length) {
			this.result = { over: true, winner: 'draw', reason: 'board-full', check: false };
		}
		return played;
	}

	/** Longest run of side stones through (file, rank) over the four directions, if it wins. */
	private lineThrough(file: number, rank: number, side: Side): string[] {
		let best: string[] = [];
		for (const [df, dr] of DIRS) {
			const run: string[] = [gomokuSquare(file, rank)];
			for (const sign of [1, -1]) {
				let f = file + df * sign;
				let r = rank + dr * sign;
				while (
					f >= 0 &&
					f < GOMOKU_SIZE &&
					r >= 0 &&
					r < GOMOKU_SIZE &&
					this.cells[r * GOMOKU_SIZE + f] === side
				) {
					if (sign === 1) run.push(gomokuSquare(f, r));
					else run.unshift(gomokuSquare(f, r));
					f += df * sign;
					r += dr * sign;
				}
			}
			if (run.length > best.length) best = run;
		}
		return best.length >= 5 ? best : [];
	}

	undo(): PlayedMove | null {
		const last = this.moves.pop();
		if (!last) return null;
		const c = gomokuCoords(last.uci)!;
		this.cells[c.rank * GOMOKU_SIZE + c.file] = null;
		this.line = [];
		this.result = { over: false, winner: null, reason: null, check: false };
		return last;
	}

	history(): PlayedMove[] {
		return this.moves;
	}

	lastMove() {
		const last = this.moves.at(-1);
		return last ? { from: last.from, to: last.to } : null;
	}

	/** Moves in play order, then the side to move, e.g. "h7 h8 i7 w". Empty board: "w". */
	fen(): string {
		return [...this.moves.map((m) => m.uci), this.turn()].join(' ');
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

	/** The winning row of five or more stones, or empty while nobody has won. */
	winningLine(): string[] {
		return this.line;
	}
}
