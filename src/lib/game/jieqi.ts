/**
 * Cờ Úp (jieqi): xiangqi with face-down pieces.
 *
 * Rules follow the PikaJieQi engine (Pikafish `jieqi_old`):
 * - Full xiangqi board. Each side's general starts face up on e0/e9; its other 15 pieces are
 *   shuffled face down on that side's other starting squares.
 * - A face-down piece moves as the role of the square it started on, and is revealed to both
 *   sides after that move.
 * - A revealed advisor may leave the palace; an elephant may cross the river (face down or not).
 * - A face-down advisor (on an advisor starting square) stays inside the palace.
 * - A face-down piece captured keeps its identity hidden from both sides.
 * - No legal move loses, whether or not the general is in check.
 *
 * Squares are xiangqi names: file a-i, rank 0-9, red (w) at the bottom.
 */
import type { Side } from './types.js';

export type JieqiRole = 'king' | 'advisor' | 'elephant' | 'horse' | 'rook' | 'cannon' | 'pawn';

export interface JieqiPiece {
	side: Side;
	/** True identity. */
	role: JieqiRole;
	faceDown: boolean;
	/** Square the piece started on; a face-down piece moves as that square's role. */
	origin: string;
}

/** Full state, including hidden identities. Never hand this to the engine or a public view. */
export interface JieqiSetup {
	/** Square -> piece at the start, generals included. */
	pieces: Record<string, { side: Side; role: JieqiRole }>;
}

export interface JieqiMove {
	from: string;
	to: string;
	/** UCI/UCCI coordinate move, e.g. `b0c2`. */
	uci: string;
}

export interface JieqiPlayed extends JieqiMove {
	side: Side;
	/** Role the piece moved as. */
	movedAs: JieqiRole;
	/** True identity shown after this move, when the move revealed a face-down piece. */
	revealed: JieqiRole | null;
	/**
	 * Captured piece. `role` is the identity everyone can see: null when it was captured face down,
	 * so the history never names a hidden piece.
	 */
	captured: { side: Side; faceDown: boolean; role: JieqiRole | null } | null;
	check: boolean;
}

const FILES = 'abcdefghi';
export const squareName = (file: number, rank: number) => FILES[file] + String(rank);
export function coords(square: string): { file: number; rank: number } | null {
	const m = /^([a-i])([0-9])$/.exec(square);
	return m ? { file: FILES.indexOf(m[1]), rank: Number(m[2]) } : null;
}

const other = (s: Side): Side => (s === 'w' ? 'b' : 'w');

/** Role of each starting square in standard xiangqi. */
const BACK: JieqiRole[] = [
	'rook',
	'horse',
	'elephant',
	'advisor',
	'king',
	'advisor',
	'elephant',
	'horse',
	'rook'
];
export function slotRole(square: string): JieqiRole | null {
	const c = coords(square);
	if (!c) return null;
	const rank = c.rank <= 4 ? c.rank : 9 - c.rank;
	if (rank === 0) return BACK[c.file];
	if (rank === 2 && (c.file === 1 || c.file === 7)) return 'cannon';
	if (rank === 3 && c.file % 2 === 0) return 'pawn';
	return null;
}

const ARMY: JieqiRole[] = [
	'rook',
	'rook',
	'horse',
	'horse',
	'elephant',
	'elephant',
	'advisor',
	'advisor',
	'cannon',
	'cannon',
	'pawn',
	'pawn',
	'pawn',
	'pawn',
	'pawn'
];

const startSquares = (side: Side): string[] => {
	const out: string[] = [];
	for (let f = 0; f < 9; f++)
		for (let r = 0; r < 10; r++) {
			const sq = squareName(f, r);
			const slot = slotRole(sq);
			if (slot && slot !== 'king' && (side === 'w' ? r <= 4 : r >= 5)) out.push(sq);
		}
	return out;
};

/** Random start: each side's 15 pieces shuffled on its own squares, generals face up. */
export function randomSetup(random: () => number = Math.random): JieqiSetup {
	const pieces: JieqiSetup['pieces'] = {
		e0: { side: 'w', role: 'king' },
		e9: { side: 'b', role: 'king' }
	};
	for (const side of ['w', 'b'] as Side[]) {
		const army = [...ARMY];
		for (let i = army.length - 1; i > 0; i--) {
			const j = Math.floor(random() * (i + 1));
			[army[i], army[j]] = [army[j], army[i]];
		}
		startSquares(side).forEach((sq, i) => (pieces[sq] = { side, role: army[i] }));
	}
	return { pieces };
}

type Board = (JieqiPiece | null)[];
const idx = (f: number, r: number) => r * 9 + f;
const inside = (f: number, r: number) => f >= 0 && f < 9 && r >= 0 && r < 10;

interface Step {
	from: number;
	to: number;
}

export class JieqiGame {
	readonly setup: JieqiSetup;
	private board: Board;
	private side: Side = 'w';
	private played: JieqiPlayed[] = [];
	private undos: { moved: JieqiPiece; captured: JieqiPiece | null }[] = [];

	constructor(setup: JieqiSetup = randomSetup()) {
		this.setup = setup;
		this.board = Array.from({ length: 90 }, () => null);
		for (const [sq, p] of Object.entries(setup.pieces)) {
			const c = coords(sq);
			if (!c) continue;
			this.board[idx(c.file, c.rank)] = {
				side: p.side,
				role: p.role,
				faceDown: p.role !== 'king',
				origin: sq
			};
		}
	}

	/** Replay a saved game. */
	static fromRecord(setup: JieqiSetup, moves: readonly string[]): JieqiGame {
		const g = new JieqiGame(setup);
		for (const uci of moves) if (!g.play(uci)) break;
		return g;
	}

	turn(): Side {
		return this.side;
	}

	/** Full piece, hidden identity included. For rules and tests; the UI should draw `publicView()`. */
	pieceAt(square: string): JieqiPiece | null {
		const c = coords(square);
		return c ? this.board[idx(c.file, c.rank)] : null;
	}

	history(): JieqiPlayed[] {
		return this.played;
	}

	private effective(p: JieqiPiece): JieqiRole {
		return p.faceDown ? (slotRole(p.origin) ?? p.role) : p.role;
	}

	private kingIndex(side: Side): number {
		return this.board.findIndex((p) => p?.side === side && p.role === 'king');
	}

	/** Pseudo-legal destinations of the piece at `from`. */
	private targets(from: number): number[] {
		const p = this.board[from];
		if (!p) return [];
		const f = from % 9;
		const r = Math.floor(from / 9);
		const out: number[] = [];
		const free = (tf: number, tr: number) => {
			if (!inside(tf, tr)) return false;
			const q = this.board[idx(tf, tr)];
			return !q || q.side !== p.side;
		};
		const add = (tf: number, tr: number) => {
			if (free(tf, tr)) out.push(idx(tf, tr));
		};
		const palace = (tf: number, tr: number) =>
			tf >= 3 && tf <= 5 && (p.side === 'w' ? tr >= 0 && tr <= 2 : tr >= 7 && tr <= 9);
		switch (this.effective(p)) {
			case 'king':
				for (const [df, dr] of [
					[1, 0],
					[-1, 0],
					[0, 1],
					[0, -1]
				])
					if (palace(f + df, r + dr)) add(f + df, r + dr);
				break;
			case 'advisor': {
				// Face-down advisors stay in the palace; revealed ones may leave.
				const confined = p.faceDown;
				for (const [df, dr] of [
					[1, 1],
					[1, -1],
					[-1, 1],
					[-1, -1]
				])
					if (!confined || palace(f + df, r + dr)) add(f + df, r + dr);
				break;
			}
			case 'elephant':
				for (const [df, dr] of [
					[2, 2],
					[2, -2],
					[-2, 2],
					[-2, -2]
				])
					if (inside(f + df / 2, r + dr / 2) && !this.board[idx(f + df / 2, r + dr / 2)])
						add(f + df, r + dr);
				break;
			case 'horse':
				for (const [df, dr, lf, lr] of [
					[1, 2, 0, 1],
					[-1, 2, 0, 1],
					[1, -2, 0, -1],
					[-1, -2, 0, -1],
					[2, 1, 1, 0],
					[2, -1, 1, 0],
					[-2, 1, -1, 0],
					[-2, -1, -1, 0]
				])
					if (inside(f + lf, r + lr) && !this.board[idx(f + lf, r + lr)]) add(f + df, r + dr);
				break;
			case 'rook':
			case 'cannon': {
				const cannon = this.effective(p) === 'cannon';
				for (const [df, dr] of [
					[1, 0],
					[-1, 0],
					[0, 1],
					[0, -1]
				]) {
					let tf = f + df;
					let tr = r + dr;
					let screen = false;
					while (inside(tf, tr)) {
						const q = this.board[idx(tf, tr)];
						if (!cannon) {
							if (!q) out.push(idx(tf, tr));
							else {
								if (q.side !== p.side) out.push(idx(tf, tr));
								break;
							}
						} else if (!screen) {
							if (!q) out.push(idx(tf, tr));
							else screen = true;
						} else if (q) {
							if (q.side !== p.side) out.push(idx(tf, tr));
							break;
						}
						tf += df;
						tr += dr;
					}
				}
				break;
			}
			case 'pawn': {
				const dir = p.side === 'w' ? 1 : -1;
				add(f, r + dir);
				const crossed = p.side === 'w' ? r >= 5 : r <= 4;
				if (crossed) {
					add(f + 1, r);
					add(f - 1, r);
				}
				break;
			}
		}
		return out;
	}

	/** Does `by` attack square `target`? */
	private attacks(target: number, by: Side): boolean {
		for (let i = 0; i < 90; i++) {
			const p = this.board[i];
			if (p?.side === by && this.targets(i).includes(target)) return true;
		}
		// Flying general.
		const mine = this.kingIndex(by);
		const k = this.board[target];
		if (mine >= 0 && k?.role === 'king' && mine % 9 === target % 9) {
			const f = mine % 9;
			const [a, b] = [Math.floor(mine / 9), Math.floor(target / 9)].sort((x, y) => x - y);
			let clear = true;
			for (let r = a + 1; r < b; r++) if (this.board[idx(f, r)]) clear = false;
			if (clear) return true;
		}
		return false;
	}

	private inCheck(side: Side): boolean {
		const k = this.kingIndex(side);
		return k >= 0 && this.attacks(k, other(side));
	}

	private apply(step: Step): void {
		const moved = this.board[step.from]!;
		const captured = this.board[step.to];
		this.undos.push({ moved, captured });
		this.board[step.to] = { ...moved, faceDown: false };
		this.board[step.from] = null;
		this.side = other(this.side);
	}

	private revertStep(step: Step): void {
		const u = this.undos.pop()!;
		this.board[step.from] = u.moved;
		this.board[step.to] = u.captured;
		this.side = other(this.side);
	}

	private legalSteps(): Step[] {
		const out: Step[] = [];
		for (let from = 0; from < 90; from++) {
			if (this.board[from]?.side !== this.side) continue;
			for (const to of this.targets(from)) {
				const step = { from, to };
				this.apply(step);
				const ok = !this.inCheck(other(this.side));
				this.revertStep(step);
				if (ok) out.push(step);
			}
		}
		return out;
	}

	private name(i: number): string {
		return squareName(i % 9, Math.floor(i / 9));
	}

	legalMoves(): JieqiMove[] {
		if (this.status().over) return [];
		return this.legalSteps().map((s) => {
			const from = this.name(s.from);
			const to = this.name(s.to);
			return { from, to, uci: from + to };
		});
	}

	legalMovesFrom(square: string): JieqiMove[] {
		return this.legalMoves().filter((m) => m.from === square);
	}

	play(uci: string): JieqiPlayed | null {
		if (uci.length < 4 || this.status().over) return null;
		const from = uci.slice(0, 2);
		const to = uci.slice(2, 4);
		const step = this.legalSteps().find(
			(s) => this.name(s.from) === from && this.name(s.to) === to
		);
		if (!step) return null;
		const moved = this.board[step.from]!;
		const captured = this.board[step.to];
		const movedAs = this.effective(moved);
		this.apply(step);
		const played: JieqiPlayed = {
			from,
			to,
			uci: from + to,
			side: moved.side,
			movedAs,
			revealed: moved.faceDown ? moved.role : null,
			captured: captured
				? {
						side: captured.side,
						faceDown: captured.faceDown,
						role: captured.faceDown ? null : captured.role
					}
				: null,
			check: this.inCheck(this.side)
		};
		this.played.push(played);
		return played;
	}

	undo(): JieqiPlayed | null {
		const last = this.played.pop();
		if (!last) return null;
		const c = coords(last.from)!;
		const d = coords(last.to)!;
		this.revertStep({ from: idx(c.file, c.rank), to: idx(d.file, d.rank) });
		return last;
	}

	inCheckNow(): boolean {
		return this.inCheck(this.side);
	}

	status(): { over: boolean; winner: Side | null; check: boolean } {
		const check = this.inCheck(this.side);
		const stuck = this.legalStepsCount() === 0;
		return { over: stuck, winner: stuck ? other(this.side) : null, check };
	}

	private legalStepsCount(): number {
		return this.legalSteps().length;
	}

	/** Public position: what both players can see. Hidden identities are not included. */
	publicView(): JieqiPublicView {
		const pieces: JieqiPublicPiece[] = [];
		for (let i = 0; i < 90; i++) {
			const p = this.board[i];
			if (!p) continue;
			const square = this.name(i);
			pieces.push(
				p.faceDown
					? { square, side: p.side, faceDown: true, movesAs: slotRole(p.origin)! }
					: { square, side: p.side, faceDown: false, role: p.role }
			);
		}
		return {
			pieces,
			turn: this.side,
			pool: this.publicPool(),
			ply: this.played.length
		};
	}

	/**
	 * Identities not yet revealed, per side: pieces still face down plus pieces captured face down.
	 */
	private publicPool(): Record<Side, Partial<Record<JieqiRole, number>>> {
		const pool: Record<Side, Partial<Record<JieqiRole, number>>> = { w: {}, b: {} };
		for (const side of ['w', 'b'] as Side[])
			for (const role of ARMY) pool[side][role] = (pool[side][role] ?? 0) + 1;
		for (const m of this.played) {
			if (m.revealed) pool[m.side][m.revealed]!--;
		}
		return pool;
	}
}

export interface JieqiPublicPiece {
	square: string;
	side: Side;
	faceDown: boolean;
	/** Known identity of a revealed piece. */
	role?: JieqiRole;
	/** Role a face-down piece moves as. */
	movesAs?: JieqiRole;
}

export interface JieqiPublicView {
	pieces: JieqiPublicPiece[];
	turn: Side;
	pool: Record<Side, Partial<Record<JieqiRole, number>>>;
	ply: number;
}

const LETTER: Record<JieqiRole, string> = {
	rook: 'R',
	advisor: 'A',
	cannon: 'C',
	pawn: 'P',
	horse: 'N',
	elephant: 'B',
	king: 'K'
};

const POOL_ORDER: JieqiRole[] = ['rook', 'advisor', 'cannon', 'pawn', 'horse', 'elephant'];

/** Jieqi FEN built only from the public view. */
export function engineFen(view: JieqiPublicView): string {
	const at = new Map(view.pieces.map((p) => [p.square, p]));
	const rows: string[] = [];
	for (let r = 9; r >= 0; r--) {
		let row = '';
		let empty = 0;
		for (let f = 0; f < 9; f++) {
			const p = at.get(squareName(f, r));
			if (!p) {
				empty++;
				continue;
			}
			if (empty) row += empty;
			empty = 0;
			if (p.faceDown) row += p.side === 'w' ? 'X' : 'x';
			else {
				const ch = LETTER[p.role!];
				row += p.side === 'w' ? ch : ch.toLowerCase();
			}
		}
		if (empty) row += empty;
		rows.push(row);
	}
	let pool = '';
	for (const side of ['w', 'b'] as Side[])
		for (const role of POOL_ORDER) {
			const n = view.pool[side][role] ?? 0;
			if (n > 0) pool += (side === 'w' ? LETTER[role] : LETTER[role].toLowerCase()) + n;
		}
	return `${rows.join('/')} ${view.turn} ${pool || '-'} 0 ${Math.floor(view.ply / 2) + 1}`;
}

/** Starting public FEN, the same for every shuffle. */
export const JIEQI_START_FEN =
	'xxxxkxxxx/9/1x5x1/x1x1x1x1x/9/9/X1X1X1X1X/1X5X1/9/XXXXKXXXX w R2A2C2P5N2B2r2a2c2p5n2b2 0 1';
