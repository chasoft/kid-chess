import GoBoard from '@sabaki/go-board';
import type { GameType } from '#lib/types.js';
import type {
	BannedMove,
	GameAdapter,
	GameStatus,
	MoveOption,
	PieceView,
	PlayedMove,
	Side
} from './types.js';

/** Board size: 9×9 (default, for kids) or 13×13. */
export type GoSize = 9 | 13;

export const isGoSize = (v: unknown): v is GoSize => v === 9 || v === 13 || v === '9' || v === '13';

export const goSizeOf = (v: unknown): GoSize => (Number(v) === 13 ? 13 : 9);

/** Area (Chinese) scoring: komi for White. */
export const GO_KOMI = 7.5;

export const GO_PASS = 'pass';
export const GO_RESIGN = 'resign';

const FILES = 'abcdefghijklm';
/** Go coordinates skip the letter I. */
const GTP_COLUMNS = 'ABCDEFGHJKLMN';

type Sign = 1 | -1;

const signOf = (side: Side): Sign => (side === 'w' ? 1 : -1);
const sideOf = (sign: number): Side => (sign === 1 ? 'w' : 'b');
const other = (side: Side): Side => (side === 'w' ? 'b' : 'w');

export function goSquare(file: number, rank: number): string {
	return FILES[file] + String(rank);
}

export function goCoords(square: string, size: number): { file: number; rank: number } | null {
	const m = /^([a-m])(1[0-2]|[0-9])$/.exec(square);
	if (!m) return null;
	const file = FILES.indexOf(m[1]);
	const rank = Number(m[2]);
	return file < size && rank < size ? { file, rank } : null;
}

/** Move list label in Go coordinates (columns skip I, rows count from 1 at the bottom), e.g. C3, J10. */
export function goLabel(square: string, size: number): string {
	if (square === GO_PASS) return 'pass';
	if (square === GO_RESIGN) return 'resign';
	const c = goCoords(square, size);
	return c ? GTP_COLUMNS[c.file] + String(c.rank + 1) : square;
}

/** KataGo / GTP vertex for a square, rows counted from the top. */
export function toGtp(square: string, size: number): string {
	if (square === GO_PASS || square === GO_RESIGN) return 'pass';
	const c = goCoords(square, size);
	return c ? GTP_COLUMNS[c.file] + String(c.rank + 1) : 'pass';
}

export function fromGtp(vertex: string, size: number): string | null {
	if (/^pass$/i.test(vertex)) return GO_PASS;
	if (/^resign$/i.test(vertex)) return GO_RESIGN;
	const m = /^([A-HJ-N])(\d{1,2})$/i.exec(vertex.trim());
	if (!m) return null;
	const file = GTP_COLUMNS.indexOf(m[1].toUpperCase());
	const row = Number(m[2]);
	if (file < 0 || file >= size || row < 1 || row > size) return null;
	return goSquare(file, row - 1);
}

interface Snapshot {
	board: GoBoard;
	turn: Side;
	moves: PlayedMove[];
	seen: Map<string, number>;
	result: GameStatus;
	resigned: Side | null;
}

const PLAYING: GameStatus = { over: false, winner: null, reason: null, check: false };

/**
 * Go (Cờ Vây): Black ('w', the first player) moves first. Captures remove groups with no liberties,
 * suicide is illegal, and positional superko forbids repeating any earlier board position.
 * Two passes in a row end the game; the score comes from KataGo's ownership (see scoreFromOwnership).
 */
export class GoGame implements GameAdapter {
	readonly gameType: GameType = 'go';
	readonly size: GoSize;
	readonly files: number;
	readonly ranks: number;
	readonly intersections = true;
	private board: GoBoard;
	private toMove: Side = 'w';
	private moves: PlayedMove[] = [];
	/** Board position key -> how many times it has been on the board. */
	private seen = new Map<string, number>();
	private past: Snapshot[] = [];
	private result: GameStatus = PLAYING;
	private resigned: Side | null = null;
	/** Set by the scoring step after two passes. */
	score: GoScore | null = null;

	constructor(size: GoSize = 9) {
		this.size = size;
		this.files = size;
		this.ranks = size;
		this.board = GoBoard.fromDimensions(size);
		this.seen.set(this.key(), 1);
	}

	turn(): Side {
		return this.toMove;
	}

	private vertex(square: string): [number, number] | null {
		const c = goCoords(square, this.size);
		return c ? [c.file, this.size - 1 - c.rank] : null;
	}

	private squareOf(x: number, y: number): string {
		return goSquare(x, this.size - 1 - y);
	}

	private key(board = this.board): string {
		return board.signMap
			.map((row) => row.map((s) => (s === 1 ? 'X' : s === -1 ? 'O' : '.')).join(''))
			.join('/');
	}

	pieces(): PieceView[] {
		const out: PieceView[] = [];
		for (let y = 0; y < this.size; y++)
			for (let x = 0; x < this.size; x++) {
				const s = this.board.get([x, y]);
				if (s) out.push({ square: this.squareOf(x, y), side: sideOf(s), role: 'stone' });
			}
		return out;
	}

	pieceAt(square: string): PieceView | null {
		const v = this.vertex(square);
		const s = v ? this.board.get(v) : 0;
		return s ? { square, side: sideOf(s), role: 'stone' } : null;
	}

	coords(square: string) {
		return goCoords(square, this.size);
	}

	squareAt(file: number, rank: number): string {
		return goSquare(file, rank);
	}

	/** The board after a legal placement, with the stones it captures; null when illegal. */
	private tryPlace(square: string, side: Side): { board: GoBoard; captured: string[] } | null {
		const v = this.vertex(square);
		if (!v || this.board.get(v)) return null;
		const sign = signOf(side);
		const check = this.board.analyzeMove(sign, v);
		if (check.suicide || check.overwrite) return null;
		const next = this.board.makeMove(sign, v, { preventSuicide: true });
		if (this.seen.has(this.key(next))) return null;
		const captured: string[] = [];
		for (let y = 0; y < this.size; y++)
			for (let x = 0; x < this.size; x++)
				if (this.board.get([x, y]) === -sign && !next.get([x, y]))
					captured.push(this.squareOf(x, y));
		return { board: next, captured };
	}

	legalMoves(): MoveOption[] {
		if (this.result.over) return [];
		const out: MoveOption[] = [];
		for (let rank = 0; rank < this.size; rank++)
			for (let file = 0; file < this.size; file++) {
				const sq = goSquare(file, rank);
				const placed = this.tryPlace(sq, this.toMove);
				if (placed) out.push({ uci: sq, from: sq, to: sq, capture: placed.captured.length > 0 });
			}
		out.push({ uci: GO_PASS, from: GO_PASS, to: GO_PASS, capture: false });
		return out;
	}

	legalMovesFrom(square: string): MoveOption[] {
		return this.legalMoves().filter((m) => m.uci === square);
	}

	/** Points that would be fine to play except that they repeat an earlier board (ko). */
	bannedMoves(): BannedMove[] {
		if (this.result.over) return [];
		const out: BannedMove[] = [];
		const sign = signOf(this.toMove);
		for (let y = 0; y < this.size; y++)
			for (let x = 0; x < this.size; x++) {
				if (this.board.get([x, y])) continue;
				const check = this.board.analyzeMove(sign, [x, y]);
				if (check.suicide) continue;
				const next = this.board.makeMove(sign, [x, y], { preventSuicide: true });
				if (!this.seen.has(this.key(next))) continue;
				const sq = this.squareOf(x, y);
				out.push({ uci: sq, from: sq, to: sq, rule: 'ko' });
			}
		return out;
	}

	needsPromotion(): boolean {
		return false;
	}

	private snapshot(): Snapshot {
		return {
			board: this.board,
			turn: this.toMove,
			moves: this.moves,
			seen: this.seen,
			result: this.result,
			resigned: this.resigned
		};
	}

	play(uci: string): PlayedMove | null {
		if (this.result.over) return null;
		const side = this.toMove;
		let captured: string[] = [];
		let nextBoard = this.board;
		if (uci === GO_RESIGN) {
			this.resigned = side;
		} else if (uci !== GO_PASS) {
			if (!goCoords(uci, this.size)) return null;
			const placed = this.tryPlace(uci, side);
			if (!placed) return null;
			nextBoard = placed.board;
			captured = placed.captured;
		}
		this.past.push(this.snapshot());
		this.board = nextBoard;
		if (uci !== GO_PASS && uci !== GO_RESIGN) {
			const k = this.key();
			this.seen = new Map(this.seen);
			this.seen.set(k, (this.seen.get(k) ?? 0) + 1);
		}
		const played: PlayedMove = {
			uci,
			from: uci,
			to: uci,
			label: goLabel(uci, this.size),
			side,
			captured: captured.length ? { square: captured[0], side: other(side), role: 'stone' } : null,
			castle: false,
			check: false
		};
		this.moves = [...this.moves, played];
		this.toMove = other(side);
		if (uci === GO_RESIGN) {
			this.result = { over: true, winner: other(side), reason: 'resign', check: false };
		} else if (uci === GO_PASS && this.moves.length >= 2 && this.moves.at(-2)!.uci === GO_PASS) {
			this.result = { over: true, winner: null, reason: 'go-score', check: false };
		}
		return played;
	}

	undo(): PlayedMove | null {
		const prev = this.past.pop();
		if (!prev) return null;
		const last = this.moves.at(-1) ?? null;
		this.board = prev.board;
		this.toMove = prev.turn;
		this.moves = prev.moves;
		this.seen = prev.seen;
		this.result = prev.result;
		this.resigned = prev.resigned;
		this.score = null;
		return last;
	}

	history(): PlayedMove[] {
		return this.moves;
	}

	lastMove() {
		const last = this.moves.at(-1);
		return last && last.uci !== GO_PASS && last.uci !== GO_RESIGN
			? { from: last.from, to: last.to }
			: null;
	}

	/** Size, then the moves, e.g. "9|e4 c2 pass". */
	fen(): string {
		return this.size + '|' + this.moves.map((m) => m.uci).join(' ');
	}

	status(): GameStatus {
		if (this.result.reason === 'go-score' && this.score) {
			const lead = this.score.lead ?? this.score.black - this.score.white;
			const winner = lead > 0 ? 'w' : 'b';
			return { over: true, winner, reason: 'go-score', check: false };
		}
		return this.result;
	}

	/** True after two passes, until the score is known. */
	awaitingScore(): boolean {
		return this.result.reason === 'go-score' && !this.score;
	}

	checkedKing(): string | null {
		return null;
	}

	/** Stones each side has captured, as 'stone' roles. */
	captured(): Record<Side, string[]> {
		return this.captureCounts();
	}

	private captureCounts(): Record<Side, string[]> {
		const out: Record<Side, string[]> = { w: [], b: [] };
		let board = GoBoard.fromDimensions(this.size);
		for (const m of this.moves) {
			if (m.uci === GO_PASS || m.uci === GO_RESIGN) continue;
			const v = this.vertex(m.uci)!;
			const next = board.makeMove(signOf(m.side), v);
			let n = 0;
			for (let y = 0; y < this.size; y++)
				for (let x = 0; x < this.size; x++)
					if (board.get([x, y]) === -signOf(m.side) && !next.get([x, y])) n++;
			for (let i = 0; i < n; i++) out[m.side].push('stone');
			board = next;
		}
		return out;
	}

	/** Stones of groups that have only one liberty (atari), for the threat highlight. */
	atari(): string[] {
		const out: string[] = [];
		const done = new Set<string>();
		for (let y = 0; y < this.size; y++)
			for (let x = 0; x < this.size; x++) {
				if (!this.board.get([x, y])) continue;
				const chain = this.board.getChain([x, y]);
				const id = chain.map((v) => v.join(',')).sort()[0];
				if (done.has(id)) continue;
				done.add(id);
				if (this.board.getLiberties([x, y]).length === 1)
					for (const v of chain) out.push(this.squareOf(v[0], v[1]));
			}
		return out;
	}

	/** Moves in KataGo analysis format: ["B", "E5"]. Resign is left out. */
	katagoMoves(): [string, string][] {
		return this.moves
			.filter((m) => m.uci !== GO_RESIGN)
			.map((m) => [m.side === 'w' ? 'B' : 'W', toGtp(m.uci, this.size)]);
	}

	/** Ownership is KataGo's, row-major from the top, +1 Black, -1 White. */
	applyOwnership(ownership: number[], scoreLead: number | null = null): GoScore {
		this.score = scoreFromOwnership(this, ownership);
		this.score.lead = scoreLead;
		return this.score;
	}

	stoneAt(x: number, y: number): Side | null {
		const s = this.board.get([x, y]);
		return s ? sideOf(s) : null;
	}
}

export interface GoScore {
	black: number;
	white: number;
	/** Territory or dead-stone marks per point, row-major from the top. */
	marks: { square: string; owner: Side; dead: boolean }[];
	/** KataGo score lead from Black's view, komi included. */
	lead?: number | null;
}

/**
 * Area scoring from KataGo ownership: every stone counts for its side, and each empty point
 * counts for the side that owns it, except neutral points (|ownership| < 0.35). A stone whose
 * point KataGo gives to the other side is dead: it counts for that side and is marked. White gets komi 7.5.
 */
export function scoreFromOwnership(game: GoGame, ownership: number[]): GoScore {
	const size = game.size;
	let black = 0;
	let white = GO_KOMI;
	const marks: GoScore['marks'] = [];
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const o = ownership[y * size + x] ?? 0;
			const stone = game.stoneAt(x, y);
			const confident = Math.abs(o) >= 0.35;
			// A stone counts for its own side unless KataGo confidently gives its point to the other side.
			if (!stone && !confident) continue;
			const owner: Side = confident ? (o > 0 ? 'w' : 'b') : stone!;
			if (owner === 'w') black++;
			else white++;
			const square = goSquare(x, size - 1 - y);
			if (!stone) marks.push({ square, owner, dead: false });
			else if (stone !== owner) marks.push({ square, owner, dead: true });
		}
	return { black, white, marks };
}

/** Size and moves from a Go fen such as "13|e4 c2". */
export function parseGoFen(fen: string | undefined): { size: GoSize; moves: string[] } {
	if (!fen) return { size: 9, moves: [] };
	const [head, ...moves] = fen.split('|');
	return { size: goSizeOf(head), moves: moves.join('|').split(/\s+/).filter(Boolean) };
}
