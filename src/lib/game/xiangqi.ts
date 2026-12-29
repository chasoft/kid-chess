import {
	Game,
	findKing,
	moveToUcci,
	parseUcci,
	squareName,
	type MoveRecord
} from '@pikafish-js/rules';
import type { GameAdapter, GameStatus, MoveOption, PieceView, PlayedMove, Side } from './types.js';

const FILES = 'abcdefghi';

export class XiangqiGame implements GameAdapter {
	readonly gameType = 'xiangqi' as const;
	readonly files = 9;
	readonly ranks = 10;
	readonly intersections = true;

	private game: Game;
	private moves: PlayedMove[] = [];
	private statusCache: GameStatus | null = null;
	private fromCache = new Map<string, MoveOption[]>();

	constructor(fen?: string) {
		this.game = new Game(fen);
	}

	turn(): Side {
		return this.game.turn;
	}

	pieces(): PieceView[] {
		const out: PieceView[] = [];
		this.game.board.forEach((row, rank) => {
			row.forEach((piece, file) => {
				if (piece)
					out.push({ square: squareName({ file, rank }), side: piece.color, role: piece.type });
			});
		});
		return out;
	}

	pieceAt(square: string): PieceView | null {
		const sq = this.coords(square);
		if (!sq) return null;
		const piece = this.game.board[sq.rank]?.[sq.file];
		return piece ? { square, side: piece.color, role: piece.type } : null;
	}

	coords(square: string) {
		const m = /^([a-i])([0-9])$/.exec(square);
		return m ? { file: FILES.indexOf(m[1]), rank: Number(m[2]) } : null;
	}

	squareAt(file: number, rank: number): string {
		return FILES[file] + String(rank);
	}

	private option(
		from: { file: number; rank: number },
		to: { file: number; rank: number }
	): MoveOption {
		return {
			uci: moveToUcci({ from, to }),
			from: squareName(from),
			to: squareName(to),
			capture: this.game.board[to.rank][to.file] !== null
		};
	}

	legalMovesFrom(square: string): MoveOption[] {
		const from = this.coords(square);
		if (!from || this.status().over) return [];
		let moves = this.fromCache.get(square);
		if (!moves) {
			moves = this.game.legalMovesFrom(from).map((m) => this.option(m.from, m.to));
			this.fromCache.set(square, moves);
		}
		return moves;
	}

	legalMoves(): MoveOption[] {
		if (this.status().over) return [];
		return this.game.legalMoves().map((m) => this.option(m.from, m.to));
	}

	needsPromotion(): boolean {
		return false;
	}

	play(uci: string): PlayedMove | null {
		if (this.status().over) return null;
		const move = parseUcci(uci);
		if (!move || !this.game.isLegal(move)) return null;
		const side = this.game.turn;
		const record = this.game.move(move);
		const played = this.describe(record, side);
		this.moves.push(played);
		this.invalidate();
		return played;
	}

	private describe(record: MoveRecord, side: Side): PlayedMove {
		return {
			uci: record.ucci,
			from: squareName(record.move.from),
			to: squareName(record.move.to),
			label: record.notation,
			side,
			captured: record.captured
				? {
						square: squareName(record.move.to),
						side: record.captured.color,
						role: record.captured.type
					}
				: null,
			castle: false,
			check: record.check
		};
	}

	undo(): PlayedMove | null {
		if (!this.moves.length) return null;
		this.game.undo();
		this.invalidate();
		return this.moves.pop() ?? null;
	}

	history(): PlayedMove[] {
		return this.moves;
	}

	lastMove() {
		const last = this.moves.at(-1);
		return last ? { from: last.from, to: last.to } : null;
	}

	fen(): string {
		return this.game.fen;
	}

	private invalidate(): void {
		this.statusCache = null;
		this.fromCache.clear();
	}

	status(): GameStatus {
		if (this.statusCache) return this.statusCache;
		const s = this.game.status();
		const reason = s.reason;
		this.statusCache = {
			over: s.over,
			winner: s.result === 'red' ? 'w' : s.result === 'black' ? 'b' : s.result,
			reason: reason === 'resign' || reason === 'timeout' ? null : reason,
			check: s.inCheck
		};
		return this.statusCache;
	}

	checkedKing(): string | null {
		if (!this.game.isCheck()) return null;
		const king = findKing(this.game.board, this.game.turn);
		return king ? squareName(king) : null;
	}

	captured(): Record<Side, string[]> {
		const out: Record<Side, string[]> = { w: [], b: [] };
		for (const m of this.moves) {
			if (m.captured) out[m.side].push(m.captured.role);
		}
		return out;
	}
}
