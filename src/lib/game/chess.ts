import { Chess, castlingSide } from 'chessops/chess';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSan } from 'chessops/san';
import { makeSquare, parseSquare, parseUci, roleToChar } from 'chessops/util';
import type { Color, NormalMove, Role } from 'chessops/types';
import type {
	DrawWatch,
	GameAdapter,
	GameStatus,
	MoveOption,
	PieceView,
	PlayedMove,
	Side
} from './types.js';

const FILES = 'abcdefgh';

const toSide = (c: Color): Side => (c === 'white' ? 'w' : 'b');

function repetitionKey(pos: Chess): string {
	return makeFen(pos.toSetup(), { epd: true });
}

export class ChessGame implements GameAdapter {
	readonly gameType = 'chess' as const;
	readonly files = 8;
	readonly ranks = 8;
	readonly intersections = false;

	private start: Chess;
	private pos: Chess;
	private moves: PlayedMove[] = [];
	private keys: string[] = [];

	constructor(fen?: string) {
		this.start = fen ? Chess.fromSetup(parseFen(fen).unwrap()).unwrap() : Chess.default();
		this.pos = this.start.clone();
		this.keys = [repetitionKey(this.pos)];
	}

	turn(): Side {
		return toSide(this.pos.turn);
	}

	pieces(): PieceView[] {
		const out: PieceView[] = [];
		for (const [square, piece] of this.pos.board) {
			out.push({ square: makeSquare(square), side: toSide(piece.color), role: piece.role });
		}
		return out;
	}

	pieceAt(square: string): PieceView | null {
		const sq = parseSquare(square);
		const piece = sq === undefined ? undefined : this.pos.board.get(sq);
		return piece ? { square, side: toSide(piece.color), role: piece.role } : null;
	}

	coords(square: string) {
		const sq = parseSquare(square);
		if (sq === undefined) return null;
		return { file: sq & 7, rank: sq >> 3 };
	}

	squareAt(file: number, rank: number): string {
		return FILES[file] + String(rank + 1);
	}

	private options(from: number, dests: Iterable<number>): MoveOption[] {
		const out: MoveOption[] = [];
		const piece = this.pos.board.get(from);
		for (const to of dests) {
			const promotes =
				piece?.role === 'pawn' && (to >> 3 === 7 || to >> 3 === 0) && piece.color === this.pos.turn;
			const capture =
				this.pos.board.has(to) ||
				(piece?.role === 'pawn' && to === this.pos.epSquare && (from & 7) !== (to & 7));
			const castleSide = piece?.role === 'king' ? castlingSide(this.pos, { from, to }) : undefined;
			const dest = castleSide ? (from & ~7) + (castleSide === 'h' ? 6 : 2) : to;
			const base = {
				from: makeSquare(from),
				to: makeSquare(dest),
				capture: castleSide ? false : capture
			};
			if (promotes) {
				for (const promotion of ['queen', 'rook', 'bishop', 'knight'] as Role[]) {
					out.push({ ...base, uci: base.from + base.to + roleToChar(promotion), promotion });
				}
			} else {
				out.push({ ...base, uci: base.from + base.to });
			}
		}
		return out;
	}

	legalMovesFrom(square: string): MoveOption[] {
		const from = parseSquare(square);
		if (from === undefined || this.status().over) return [];
		if (this.pos.board.get(from)?.color !== this.pos.turn) return [];
		return this.options(from, this.pos.dests(from));
	}

	legalMoves(): MoveOption[] {
		if (this.status().over) return [];
		const out: MoveOption[] = [];
		for (const [from, dests] of this.pos.allDests()) out.push(...this.options(from, dests));
		return out;
	}

	needsPromotion(from: string, to: string): boolean {
		return this.legalMovesFrom(from).some((m) => m.to === to && m.promotion);
	}

	play(uci: string): PlayedMove | null {
		if (this.status().over) return null;
		const move = parseUci(uci);
		if (!move || !('from' in move) || !this.pos.isLegal(move)) return null;
		const piece = this.pos.board.get(move.from)!;
		const record = this.describe(move, toSide(piece.color));
		this.pos.play(move);
		record.check = this.pos.isCheck();
		this.moves.push(record);
		this.keys.push(repetitionKey(this.pos));
		return record;
	}

	private describe(move: NormalMove, side: Side): PlayedMove {
		const piece = this.pos.board.get(move.from)!;
		const target = this.pos.board.get(move.to);
		const castle = piece.role === 'king' && castlingSide(this.pos, move) !== undefined;
		let captured: PieceView | null =
			target && !castle
				? { square: makeSquare(move.to), side: toSide(target.color), role: target.role }
				: null;
		if (!captured && piece.role === 'pawn' && (move.from & 7) !== (move.to & 7)) {
			const ep = move.to + (side === 'w' ? -8 : 8);
			const victim = this.pos.board.get(ep);
			if (victim)
				captured = { square: makeSquare(ep), side: toSide(victim.color), role: victim.role };
		}
		const castleTo = castle ? castlingSide(this.pos, move) : undefined;
		const dest = castleTo ? (move.from & ~7) + (castleTo === 'h' ? 6 : 2) : move.to;
		return {
			uci:
				makeSquare(move.from) +
				makeSquare(dest) +
				(move.promotion ? roleToChar(move.promotion) : ''),
			from: makeSquare(move.from),
			to: makeSquare(dest),
			label: makeSan(this.pos, move),
			side,
			captured,
			castle,
			check: false
		};
	}

	undo(): PlayedMove | null {
		const last = this.moves.pop();
		if (!last) return null;
		this.keys.pop();
		this.replay();
		return last;
	}

	private replay() {
		this.pos = this.start.clone();
		for (const m of this.moves) this.pos.play(parseUci(m.uci)!);
	}

	history(): PlayedMove[] {
		return this.moves;
	}

	lastMove() {
		const last = this.moves.at(-1);
		return last ? { from: last.from, to: last.to } : null;
	}

	fen(): string {
		return makeFen(this.pos.toSetup());
	}

	status(): GameStatus {
		const check = this.pos.isCheck();
		if (this.pos.isCheckmate()) {
			return {
				over: true,
				winner: this.pos.turn === 'white' ? 'b' : 'w',
				reason: 'checkmate',
				check
			};
		}
		if (this.pos.isStalemate()) return { over: true, winner: 'draw', reason: 'stalemate', check };
		if (this.pos.isInsufficientMaterial()) {
			return { over: true, winner: 'draw', reason: 'insufficient', check };
		}
		const key = this.keys.at(-1);
		if (this.keys.filter((k) => k === key).length >= 3) {
			return { over: true, winner: 'draw', reason: 'repetition', check };
		}
		if (this.pos.halfmoves >= 100)
			return { over: true, winner: 'draw', reason: 'fifty-move', check };
		return { over: false, winner: null, reason: null, check };
	}

	drawWatch(): DrawWatch {
		const key = this.keys.at(-1);
		return {
			pliesLeft: Math.max(0, 100 - this.pos.halfmoves),
			repeats: this.keys.filter((k) => k === key).length,
			forcing: null
		};
	}

	checkedKing(): string | null {
		if (!this.pos.isCheck()) return null;
		const king = this.pos.board.kingOf(this.pos.turn);
		return king === undefined ? null : makeSquare(king);
	}

	captured(): Record<Side, string[]> {
		const out: Record<Side, string[]> = { w: [], b: [] };
		for (const m of this.moves) {
			if (m.captured) out[m.side].push(m.captured.role);
		}
		return out;
	}
}
