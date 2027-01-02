import { makeWesternMoveOrDrop } from 'shogiops/notation/move/western';
import type { Shogi } from 'shogiops/position/rules/shogi';
import { initialSfen, parseSfen, makeSfen } from 'shogiops/sfen';
import type { MoveOrDrop, Role, Square } from 'shogiops/types';
import { makeUsi, parseUsi } from 'shogiops/util';
import type { GameType } from '#lib/types.js';
import type { GameAdapter, GameStatus, MoveOption, PieceView, PlayedMove, Side } from './types.js';

export const SHOGI_SIZE = 9;

/** Pieces that can be held in hand, strongest first (the order the tray shows them). */
export const SHOGI_HAND_ROLES = [
	'rook',
	'bishop',
	'gold',
	'silver',
	'knight',
	'lance',
	'pawn'
] as const;
export type ShogiHandRole = (typeof SHOGI_HAND_ROLES)[number];

export interface HandPiece {
	role: ShogiHandRole;
	count: number;
}

const BIG_ROLES = ['rook', 'bishop', 'dragon', 'horse'];
const FILES = 'abcdefghi';
const RANKS = 'abcdefghi';
const HAND = '*';

/** The `from` of a drop: a piece in hand rather than a square. */
export const handSquare = (role: string) => HAND + role;
export const handRoleOf = (from: string): ShogiHandRole | null =>
	from.startsWith(HAND) && (SHOGI_HAND_ROLES as readonly string[]).includes(from.slice(1))
		? (from.slice(1) as ShogiHandRole)
		: null;

/**
 * Our squares are file a–i from the first player's left and rank 1–9 from their side.
 * USI (what the engine and move ids use) counts files 9→1 from that left, and ranks a→i from the top.
 */
export function shogiCoords(square: string): { file: number; rank: number } | null {
	if (square.length !== 2) return null;
	const file = FILES.indexOf(square[0]);
	const rank = Number(square[1]) - 1;
	if (file < 0 || !Number.isInteger(rank) || rank < 0 || rank >= SHOGI_SIZE) return null;
	return { file, rank };
}

export const shogiSquare = (file: number, rank: number) => FILES[file] + String(rank + 1);

const toIndex = (square: string): Square => {
	const c = shogiCoords(square)!;
	return 8 - c.file + 16 * (8 - c.rank);
};
const fromIndex = (i: number) => shogiSquare(8 - (i & 15), 8 - (i >> 4));

/** USI name of one of our squares, e.g. a1 → 9i. */
export const usiSquare = (square: string) => {
	const c = shogiCoords(square)!;
	return String(9 - c.file) + RANKS[8 - c.rank];
};
const ownSquare = (usi: string) => shogiSquare(9 - Number(usi[0]), 8 - RANKS.indexOf(usi[1]));

/**
 * Move ids use our squares, so they split into from and to like the other games' (g3g4, b2h8+,
 * P*e5). The engine speaks USI: these translate at that border.
 */
export function toUsiMove(id: string): string {
	if (id[1] === '*') return id.slice(0, 2) + usiSquare(id.slice(2));
	return usiSquare(id.slice(0, 2)) + usiSquare(id.slice(2, 4)) + id.slice(4);
}

export function fromUsiMove(usi: string): string {
	if (usi[1] === '*') return usi.slice(0, 2) + ownSquare(usi.slice(2));
	return ownSquare(usi.slice(0, 2)) + ownSquare(usi.slice(2, 4)) + usi.slice(4);
}

const sideOf = (color: string): Side => (color === 'sente' ? 'w' : 'b');
const colorOf = (side: Side) => (side === 'w' ? 'sente' : 'gote');

/** Position identity for repetition: board, side to move and hands, without the move number. */
const keyOf = (pos: Shogi) => makeSfen(pos).split(' ').slice(0, 3).join(' ');

interface Snapshot {
	pos: Shogi;
	key: string;
	move: PlayedMove | null;
}

/** Shogi on shogiops. The first player (Sente) is `w`. */
export class ShogiGame implements GameAdapter {
	readonly gameType: GameType = 'shogi';
	readonly files = SHOGI_SIZE;
	readonly ranks = SHOGI_SIZE;
	readonly intersections = false;
	private states: Snapshot[];
	private cache: { options: MoveOption[]; status: GameStatus } | null = null;

	/** `sfen` sets up a position to start from; games in the app use the normal one. */
	constructor(sfen = initialSfen('standard')) {
		const pos = parseSfen('standard', sfen).unwrap();
		this.states = [{ pos, key: keyOf(pos), move: null }];
	}

	private get pos(): Shogi {
		return this.states[this.states.length - 1].pos;
	}

	turn(): Side {
		return sideOf(this.pos.turn);
	}

	pieces(): PieceView[] {
		const out: PieceView[] = [];
		for (const sq of this.pos.board.occupied) {
			const p = this.pos.board.pieceAt(sq)!;
			out.push({ square: fromIndex(sq), side: sideOf(p.color), role: p.role });
		}
		return out;
	}

	pieceAt(square: string): PieceView | null {
		if (!shogiCoords(square)) return null;
		const p = this.pos.board.pieceAt(toIndex(square));
		return p ? { square, side: sideOf(p.color), role: p.role } : null;
	}

	/** What a side holds, ready to drop. */
	hand(side: Side): HandPiece[] {
		const hand = this.pos.hands.color(colorOf(side));
		return SHOGI_HAND_ROLES.map((role) => ({ role, count: hand.get(role) })).filter((h) => h.count);
	}

	coords(square: string) {
		return shogiCoords(square);
	}

	squareAt(file: number, rank: number): string {
		return shogiSquare(file, rank);
	}

	private computeStatus(): GameStatus {
		const pos = this.pos;
		const check = pos.isCheck();
		const end = pos.outcome();
		if (end) {
			const winner = end.winner ? sideOf(end.winner) : 'draw';
			const reason =
				end.result === 'checkmate'
					? 'checkmate'
					: end.result === 'stalemate'
						? 'no-moves'
						: 'insufficient';
			return { over: true, winner, reason, check };
		}
		const repeated = this.repetition();
		if (repeated) return repeated;
		if (!check && this.canDeclare())
			return { over: true, winner: this.turn(), reason: 'entering-king', check };
		return { over: false, winner: null, reason: null, check };
	}

	/**
	 * Sennichite: the fourth time a position appears the game is drawn, unless one side gave check
	 * with every move of the cycle, which loses for that side.
	 */
	private repetition(): GameStatus | null {
		const last = this.states.length - 1;
		const key = this.states[last].key;
		const seen = this.states.flatMap((s, i) => (s.key === key ? [i] : []));
		if (seen.length < 4) return null;
		const cycle = this.states.slice(seen[0] + 1);
		const checksAll = (side: Side) =>
			cycle.filter((s) => s.move!.side === side).every((s) => s.move!.check);
		const checker = checksAll('w') ? 'w' : checksAll('b') ? 'b' : null;
		if (checker)
			return {
				over: true,
				winner: checker === 'w' ? 'b' : 'w',
				reason: 'perpetual-check',
				check: this.pos.isCheck()
			};
		return { over: true, winner: 'draw', reason: 'repetition', check: this.pos.isCheck() };
	}

	/**
	 * Entering king (27 point rule), declared for the player at the start of their turn: the king
	 * and ten more pieces are in the far camp, worth with the hand 28 points for Sente, 27 for Gote.
	 * Rooks and bishops count 5, everything else 1.
	 */
	private canDeclare(): boolean {
		const side = this.turn();
		const inCamp = (p: PieceView) => {
			const rank = shogiCoords(p.square)!.rank;
			return side === 'w' ? rank >= 6 : rank <= 2;
		};
		const camp = this.pieces().filter((p) => p.side === side && inCamp(p));
		if (!camp.some((p) => p.role === 'king') || camp.length < 11) return false;
		const value = (role: string) => (BIG_ROLES.includes(role) ? 5 : 1);
		const points =
			camp.filter((p) => p.role !== 'king').reduce((sum, p) => sum + value(p.role), 0) +
			this.hand(side).reduce((sum, h) => sum + value(h.role) * h.count, 0);
		return points >= (side === 'w' ? 28 : 27);
	}

	private generate(): MoveOption[] {
		const pos = this.pos;
		const out: MoveOption[] = [];
		const add = (md: MoveOrDrop, from: string, to: Square, promotion?: string) => {
			if (!pos.isLegal(md)) return;
			out.push({
				uci: fromUsiMove(makeUsi(md)),
				from,
				to: fromIndex(to),
				capture: pos.board.hasPieceAt(to),
				...(promotion ? { promotion } : {})
			});
		};
		for (const [sq, dests] of pos.allMoveDests())
			for (const to of dests) {
				add({ from: sq, to, promotion: false }, fromIndex(sq), to);
				add({ from: sq, to, promotion: true }, fromIndex(sq), to, '+');
			}
		for (const { role } of this.hand(this.turn()))
			for (const to of pos.dropDests({ color: pos.turn, role }))
				add({ role, to }, handSquare(role), to);
		return out;
	}

	private state() {
		if (!this.cache) {
			const status = this.computeStatus();
			this.cache = { status, options: status.over ? [] : this.generate() };
		}
		return this.cache;
	}

	legalMoves(): MoveOption[] {
		return [...this.state().options];
	}

	/** Moves of the piece on a square, or drops when `from` is a hand piece (`*pawn`). */
	legalMovesFrom(from: string): MoveOption[] {
		return this.state().options.filter((m) => m.from === from);
	}

	/** True when the move may be made with or without promoting. */
	needsPromotion(from: string, to: string): boolean {
		return this.legalMovesFrom(from).filter((m) => m.to === to).length > 1;
	}

	/** The move id from → to, promoting when asked or when the piece has no choice. */
	moveId(from: string, to: string, promote = false): string | null {
		const options = this.legalMovesFrom(from).filter((m) => m.to === to);
		return (options.find((m) => !!m.promotion === promote) ?? options[0])?.uci ?? null;
	}

	play(uci: string): PlayedMove | null {
		const option = this.state().options.find((m) => m.uci === uci);
		const md = option && parseUsi(toUsiMove(uci));
		if (!option || !md) return null;
		const before = this.pos;
		const side = this.turn();
		const victim = this.pieceAt(option.to);
		const label = makeWesternMoveOrDrop(before, md) ?? uci;
		const pos = before.play(md);
		const move: PlayedMove = {
			uci,
			from: option.from,
			to: option.to,
			label,
			side,
			captured: victim,
			castle: false,
			check: pos.isCheck()
		};
		this.states.push({ pos, key: keyOf(pos), move });
		this.cache = null;
		return move;
	}

	undo(): PlayedMove | null {
		if (this.states.length === 1) return null;
		this.cache = null;
		return this.states.pop()!.move;
	}

	history(): PlayedMove[] {
		return this.states.slice(1).map((s) => s.move!);
	}

	lastMove() {
		const move = this.states[this.states.length - 1].move;
		return move ? { from: move.from, to: move.to } : null;
	}

	/** The moves played, e.g. "shogi|c3c4 g7g6": the engine needs them to see repetitions. */
	fen(): string {
		return (
			'shogi|' +
			this.history()
				.map((m) => m.uci)
				.join(' ')
		);
	}

	status(): GameStatus {
		return this.state().status;
	}

	checkedKing(): string | null {
		const pos = this.pos;
		if (!pos.isCheck()) return null;
		const king = pos.kingsOf(pos.turn).singleSquare();
		return king === undefined ? null : fromIndex(king);
	}

	/** Captured pieces go to the capturer's hand, which is shown instead. */
	captured(): Record<Side, string[]> {
		return { w: [], b: [] };
	}
}

export function shogiMoves(fen: string | undefined): string[] {
	return (fen?.split('|')[1] ?? '').split(/\s+/).filter(Boolean);
}

export function shogiFromFen(fen?: string): ShogiGame {
	const game = new ShogiGame();
	for (const m of shogiMoves(fen)) game.play(m);
	return game;
}

export type { Role as ShogiRole };
