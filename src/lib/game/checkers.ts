import { EnglishDraughts } from 'rapid-draughts/english';
import { InternationalDraughts } from 'rapid-draughts/international';
import type { DraughtsMove1D } from 'rapid-draughts';
import type { EnglishDraughtsGame } from 'rapid-draughts/english';
import type { InternationalDraughtsGame } from 'rapid-draughts/international';
import type { GameType } from '#lib/types.js';
import type {
	EndReason,
	DrawWatch,
	GameAdapter,
	GameStatus,
	MoveOption,
	PieceView,
	PlayedMove,
	Side
} from './types.js';

/** Board size: 8×8 English draughts (default) or 10×10 International draughts. */
export type CheckersRules = '8' | '10';

export const isCheckersRules = (v: unknown): v is CheckersRules => v === '8' || v === '10';

/** Rules saved with a game (ongoing slot, finished game, replay). */
export const checkersRulesOf = (setup: unknown): CheckersRules =>
	isCheckersRules(setup) ? setup : '8';

/** English draughts starts with the dark pieces, International draughts with the light ones. */
export const checkersDarkFirst = (rules: CheckersRules): boolean => rules === '8';

type AnyGame = EnglishDraughtsGame | InternationalDraughtsGame;

const FILES = 'abcdefghij';

export function startCheckers(rules: CheckersRules): AnyGame {
	return rules === '10' ? InternationalDraughts.setup() : EnglishDraughts.setup();
}

/**
 * Library positions count from 0 along the dark squares, row by row from the top of its diagram,
 * where the first player ("dark" in English, "light" in International) starts at the top.
 * We turn the board around so the first player sits at the bottom, like White in chess.
 */
export function positionSquare(position: number, rules: CheckersRules): string {
	const size = Number(rules);
	const perRow = size / 2;
	const row = Math.floor(position / perRow);
	const i = position % perRow;
	const col = row % 2 === 0 ? i * 2 + 1 : i * 2;
	// English dark starts on the top rows of the library diagram; turn it to the bottom.
	const file = rules === '8' ? col : size - 1 - col;
	const rank = rules === '8' ? row : size - 1 - row;
	return FILES[file] + String(rank + 1);
}

export function squarePosition(square: string, rules: CheckersRules): number | null {
	const size = Number(rules);
	const file = FILES.indexOf(square[0]);
	const rank = Number(square.slice(1)) - 1;
	if (file < 0 || file >= size || !Number.isInteger(rank) || rank < 0 || rank >= size) return null;
	const col = rules === '8' ? file : size - 1 - file;
	const row = rules === '8' ? rank : size - 1 - rank;
	const perRow = size / 2;
	const odd = row % 2 === 0 ? col % 2 === 1 : col % 2 === 0;
	if (!odd) return null;
	const i = row % 2 === 0 ? (col - 1) / 2 : col / 2;
	return row * perRow + i;
}

const pad = (n: number) => String(n + 1).padStart(2, '0');

/** Move id: origin and destination as two-digit square numbers, then the captured squares. */
export function moveUci(m: DraughtsMove1D): string {
	return pad(m.origin) + pad(m.destination) + m.captures.map((c) => 'x' + pad(c)).join('');
}

/** Move list label in standard square numbers, e.g. 9-13 or 22x18x9. */
export function moveLabel(m: DraughtsMove1D, rules: CheckersRules): string {
	const from = m.origin + 1;
	const to = m.destination + 1;
	if (!m.captures.length) return from + '-' + to;
	const path = [from, ...m.intermediates.map((p) => p + 1), to];
	void rules;
	return path.join('x');
}

/** Squares a capture jumps over, for highlighting the pieces that can be taken. */
export function capturedSquares(m: DraughtsMove1D, rules: CheckersRules): string[] {
	return m.captures.map((c) => positionSquare(c, rules));
}

const isKing = (p: PieceView) => p.role === 'king';

interface Snapshot {
	game: AnyGame;
	played: PlayedMove[];
	captured: Record<Side, string[]>;
}

/**
 * Checkers (Cờ Đam) on rapid-draughts. The first player is `w` and is drawn with dark pieces.
 * Captures are mandatory and a multi-jump is one move.
 */
export class CheckersGame implements GameAdapter {
	readonly gameType: GameType = 'checkers';
	readonly rules: CheckersRules;
	readonly files: number;
	readonly ranks: number;
	readonly intersections = false;
	private game: AnyGame;
	private played: PlayedMove[] = [];
	private capturedBy: Record<Side, string[]> = { w: [], b: [] };
	private past: Snapshot[] = [];

	constructor(rules: CheckersRules = '8') {
		this.rules = rules;
		this.files = Number(rules);
		this.ranks = Number(rules);
		this.game = startCheckers(rules);
	}

	/** The first player is the library's dark side in English and its light side in International. */
	private sideOf(player: string): Side {
		const first = this.rules === '10' ? 'light' : 'dark';
		return player === first ? 'w' : 'b';
	}

	turn(): Side {
		return this.sideOf(this.game.player);
	}

	pieces(): PieceView[] {
		return this.piecesOf(this.game);
	}

	private piecesOf(game: AnyGame): PieceView[] {
		const out: PieceView[] = [];
		for (const sq of game.board) {
			if (!sq.dark || !sq.piece || sq.position === undefined) continue;
			out.push({
				square: positionSquare(sq.position, this.rules),
				side: this.sideOf(sq.piece.player),
				role: sq.piece.king ? 'king' : 'man'
			});
		}
		return out;
	}

	pieceAt(square: string): PieceView | null {
		return this.pieces().find((p) => p.square === square) ?? null;
	}

	coords(square: string) {
		const file = FILES.indexOf(square[0]);
		const rank = Number(square.slice(1)) - 1;
		if (square.length < 2 || file < 0 || file >= this.files) return null;
		if (!Number.isInteger(rank) || rank < 0 || rank >= this.ranks) return null;
		return { file, rank };
	}

	squareAt(file: number, rank: number): string {
		return FILES[file] + String(rank + 1);
	}

	private option(m: DraughtsMove1D): MoveOption {
		return {
			uci: moveUci(m),
			from: positionSquare(m.origin, this.rules),
			to: positionSquare(m.destination, this.rules),
			capture: m.captures.length > 0
		};
	}

	legalMoves(): MoveOption[] {
		if (this.status().over) return [];
		return this.game.moves.map((m) => this.option(m));
	}

	legalMovesFrom(square: string): MoveOption[] {
		return this.legalMoves().filter((m) => m.from === square);
	}

	/** Pieces of the side to move that have a capture; empty when no capture is forced. */
	mustCapture(): string[] {
		if (this.status().over) return [];
		const out: string[] = [];
		for (const m of this.game.moves) {
			if (!m.captures.length) continue;
			const sq = positionSquare(m.origin, this.rules);
			if (!out.includes(sq)) out.push(sq);
		}
		return out;
	}

	/** Opponent pieces the selected piece can jump over with a legal capture. */
	captureVictims(square: string): string[] {
		const out: string[] = [];
		for (const m of this.game.moves) {
			if (!m.captures.length || positionSquare(m.origin, this.rules) !== square) continue;
			for (const v of capturedSquares(m, this.rules)) if (!out.includes(v)) out.push(v);
		}
		return out;
	}

	needsPromotion(): boolean {
		return false;
	}

	private find(uci: string): DraughtsMove1D | undefined {
		const exact = this.game.moves.find((m) => moveUci(m) === uci);
		if (exact) return exact;
		// Origin and destination only: take the capture that removes the most pieces.
		const same = this.game.moves
			.filter((m) => moveUci(m).slice(0, 4) === uci.slice(0, 4))
			.sort((a, b) => b.captures.length - a.captures.length);
		return same[0];
	}

	play(uci: string): PlayedMove | null {
		if (this.status().over || uci.length < 4) return null;
		const m = this.find(uci);
		if (!m) return null;
		const side = this.turn();
		const before = this.pieces();
		this.past.push({
			game: this.game,
			played: this.played,
			captured: this.capturedBy
		});
		this.game = this.cloneAfter(m);
		const victims = m.captures.map((c) => {
			const sq = positionSquare(c, this.rules);
			return before.find((p) => p.square === sq);
		});
		const capturedBy = { w: [...this.capturedBy.w], b: [...this.capturedBy.b] };
		for (const v of victims) if (v) capturedBy[side].push(v.role);
		this.capturedBy = capturedBy;
		const first = victims.find((v) => !!v) ?? null;
		const move: PlayedMove = {
			uci: moveUci(m),
			from: positionSquare(m.origin, this.rules),
			to: positionSquare(m.destination, this.rules),
			label: moveLabel(m, this.rules),
			side,
			captured: first ? { ...first } : null,
			castle: false,
			check: false
		};
		this.played = [...this.played, move];
		return move;
	}

	private cloneAfter(m: DraughtsMove1D): AnyGame {
		const history = {
			moves: [...this.game.history.moves],
			boards: [...this.game.history.boards]
		};
		const next =
			this.rules === '10'
				? InternationalDraughts.setup(
						(this.game as InternationalDraughtsGame).engine.serialize(),
						history
					)
				: EnglishDraughts.setup((this.game as EnglishDraughtsGame).engine.serialize(), history);
		next.move(m);
		return next;
	}

	/**
	 * The 8×8 position as Marcher bitboards. Marcher numbers squares row * 8 + col with row 0 at the
	 * top, where the second player starts; its player 1 is our `w`, at the bottom.
	 */
	marcherPosition(): { p1: bigint; p2: bigint; p1k: bigint; p2k: bigint; player: number } {
		let p1 = 0n;
		let p2 = 0n;
		let p1k = 0n;
		let p2k = 0n;
		for (const piece of this.pieces()) {
			const c = this.coords(piece.square)!;
			const bit = 1n << BigInt((7 - c.rank) * 8 + c.file);
			if (piece.side === 'w') {
				if (piece.role === 'king') p1k |= bit;
				else p1 |= bit;
			} else if (piece.role === 'king') p2k |= bit;
			else p2 |= bit;
		}
		return { p1, p2, p1k, p2k, player: this.turn() === 'w' ? 1 : 2 };
	}

	/** Our square name for a Marcher square index 0..63. */
	static fromMarcher(index: number): string {
		const col = index % 8;
		const row = Math.floor(index / 8);
		return 'abcdefgh'[col] + String(8 - row);
	}

	/** Marcher square index of one of our squares. */
	toMarcher(square: string): number {
		const c = this.coords(square)!;
		return (7 - c.rank) * 8 + c.file;
	}

	undo(): PlayedMove | null {
		const prev = this.past.pop();
		if (!prev) return null;
		const last = this.played.at(-1) ?? null;
		this.game = prev.game;
		this.played = prev.played;
		this.capturedBy = prev.captured;
		return last;
	}

	history(): PlayedMove[] {
		return this.played;
	}

	lastMove() {
		const last = this.played.at(-1);
		return last ? { from: last.from, to: last.to } : null;
	}

	/** Rules, then the moves played, e.g. "8|0913 2218". */
	fen(): string {
		return [this.rules, ...this.played.map((m) => m.uci)].join('|');
	}

	status(): GameStatus {
		const s: string = this.game.status;
		if (s === 'playing') return { over: false, winner: null, reason: null, check: false };
		if (s === 'draw') {
			const reason: EndReason = 'checkers-draw';
			return { over: true, winner: 'draw', reason, check: false };
		}
		const winner = this.sideOf(s === 'light_won' ? 'light' : 'dark');
		return { over: true, winner, reason: 'no-moves', check: false };
	}

	private positionKey(pieces: PieceView[], turn: Side): string {
		return turn + pieces.map((p) => p.square + p.side + p.role).join(',');
	}

	/** Plies until the draw rules of rapid-draughts apply, from its own counters. */
	private quietPliesLeft(): number | null {
		const { stats } = this.game.engine.data;
		const quiet = Math.min(stats.sinceCapture, stats.sinceNonKingAdvance);
		if (this.rules === '8') return Math.max(0, 80 - quiet);
		const pieces = this.pieces();
		if (!pieces.some((p) => p.role === 'king')) return null;
		let left = 50 - quiet;
		// FMJD endgames: a lone king against two or three pieces with a king.
		const army = (side: Side) => pieces.filter((p) => p.side === side);
		const [fewer, more] = [army('w'), army('b')].sort((a, b) => a.length - b.length);
		if (fewer.length === 1 && more.length <= 3 && [fewer, more].every((a) => a.some(isKing))) {
			const limit = more.length === 3 ? 32 : 10;
			left = Math.min(left, limit - (stats.sinceEndgame ?? 0));
		}
		return Math.max(0, left);
	}

	drawWatch(): DrawWatch {
		const now = this.positionKey(this.pieces(), this.turn());
		const before = this.past.filter((s) => {
			const pieces = this.piecesOf(s.game);
			return this.positionKey(pieces, this.sideOf(s.game.player)) === now;
		});
		return { pliesLeft: this.quietPliesLeft(), repeats: before.length + 1, forcing: null };
	}

	checkedKing(): string | null {
		return null;
	}

	captured(): Record<Side, string[]> {
		return this.capturedBy;
	}
}

/** Rules and moves from a checkers fen such as "10|3117". */
export function parseCheckersFen(fen: string | undefined): {
	rules: CheckersRules;
	moves: string[];
} {
	if (!fen) return { rules: '8', moves: [] };
	const [head, ...moves] = fen.split('|');
	return { rules: isCheckersRules(head) ? head : '8', moves: moves.filter(Boolean) };
}
