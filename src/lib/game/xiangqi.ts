import {
	START_FEN,
	applyMove,
	boardKey,
	evaluatePosition,
	findKing,
	generateLegalMoves,
	isKingInCheck,
	moveToUcci,
	moveWithCheckSuffix,
	parseFen,
	parseUcci,
	squareName,
	toChineseNotation,
	toFen,
	type Move,
	type Position
} from '@pikafish-js/rules';
import {
	MIN_REPEAT_PLIES,
	banFor,
	isRepetitionDraw,
	judgeRepetition,
	type Attack
} from './repetition.js';
import type {
	BanRule,
	BannedMove,
	DrawWatch,
	GameAdapter,
	GameStatus,
	MoveOption,
	PieceView,
	PlayedMove,
	Side
} from './types.js';

const FILES = 'abcdefghi';
/** Halfmoves without a capture or soldier move that draw the game, as counted by the rules package. */
const QUIET_LIMIT = 120;

/** One id per square, following each piece from where it stood at the start. */
type Ids = (number | null)[];
const at = (s: { file: number; rank: number }) => s.rank * 9 + s.file;
const sameMove = (a: Move, b: Move) => at(a.from) === at(b.from) && at(a.to) === at(b.to);
const pieceOn = (p: Position, s: { file: number; rank: number }) => p.board[s.rank][s.file];

const capturesBy = (p: Position, side: Side): Move[] =>
	generateLegalMoves({ ...p, turn: side }).filter((m) => pieceOn(p, m.to));

function moveIds(ids: Ids, move: Move): Ids {
	const next = [...ids];
	next[at(move.to)] = next[at(move.from)];
	next[at(move.from)] = null;
	return next;
}

/**
 * Ids of the pieces `move` newly threatens to win (đuổi quân). This covers the common cases of the
 * Asian rules: generals and soldiers may chase, exchanges and uncrossed soldiers do not count,
 * and a protected piece counts only when it is a chariot under attack by a weaker piece.
 */
function chasedBy(before: Position, ids: Ids, move: Move): number[] {
	const side = before.turn;
	const after = applyMove(before, move);
	const idsAfter = moveIds(ids, move);
	const old = new Set(capturesBy(before, side).map((m) => ids[at(m.from)] + '>' + ids[at(m.to)]));
	const chased: number[] = [];
	for (const threat of capturesBy(after, side)) {
		const attacker = pieceOn(after, threat.from)!;
		const victim = pieceOn(after, threat.to)!;
		const id = idsAfter[at(threat.to)]!;
		if (old.has(idsAfter[at(threat.from)] + '>' + id)) continue;
		if (attacker.type === 'k' || attacker.type === 'p' || victim.type === 'k') continue;
		const crossed = victim.color === 'w' ? threat.to.rank >= 5 : threat.to.rank <= 4;
		if (victim.type === 'p' && !crossed) continue;
		const back = { from: threat.to, to: threat.from };
		if (
			victim.type === attacker.type &&
			capturesBy(after, victim.color).some((m) => sameMove(m, back))
		)
			continue;
		const taken = applyMove({ ...after, turn: side }, threat);
		const guarded = capturesBy(taken, victim.color).some((m) => at(m.to) === at(threat.to));
		if (guarded && !(victim.type === 'r' && attacker.type !== 'r')) continue;
		chased.push(id);
	}
	return chased;
}

export class XiangqiGame implements GameAdapter {
	readonly gameType = 'xiangqi' as const;
	readonly files = 9;
	readonly ranks = 10;
	readonly intersections = true;

	private positions: Position[];
	private keys: string[];
	private ids: Ids[];
	private played: Move[] = [];
	private attacks: Attack[] = [];
	private moves: PlayedMove[] = [];
	private statusCache: GameStatus | null = null;
	private bannedCache: BannedMove[] | null = null;

	constructor(fen: string = START_FEN) {
		const start = parseFen(fen);
		this.positions = [start];
		this.keys = [boardKey(start)];
		this.ids = [start.board.flat().map((p, i) => (p ? i : null))];
	}

	private get position(): Position {
		return this.positions[this.positions.length - 1];
	}

	turn(): Side {
		return this.position.turn;
	}

	pieces(): PieceView[] {
		const out: PieceView[] = [];
		this.position.board.forEach((row, rank) => {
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
		const piece = this.position.board[sq.rank]?.[sq.file];
		return piece ? { square, side: piece.color, role: piece.type } : null;
	}

	coords(square: string) {
		const m = /^([a-i])([0-9])$/.exec(square);
		return m ? { file: FILES.indexOf(m[1]), rank: Number(m[2]) } : null;
	}

	squareAt(file: number, rank: number): string {
		return FILES[file] + String(rank);
	}

	private option(move: Move): MoveOption {
		return {
			uci: moveToUcci(move),
			from: squareName(move.from),
			to: squareName(move.to),
			capture: pieceOn(this.position, move.to) !== null
		};
	}

	/** Who made move `ply + 1` and what it attacked; worked out only for repeated positions. */
	private attackAt(ply: number): Attack {
		return (this.attacks[ply] ??= this.attackOf(ply, this.played[ply]));
	}

	private attackOf(ply: number, move: Move): Attack {
		const before = this.positions[ply];
		const after = applyMove(before, move);
		const check = isKingInCheck(after, after.turn);
		return {
			side: before.turn,
			check,
			chased: check ? [] : chasedBy(before, this.ids[ply], move)
		};
	}

	private repetition() {
		return judgeRepetition(this.keys, (i) => this.attackAt(i));
	}

	private banOf(move: Move): BanRule | null {
		if (this.played.length + 1 < MIN_REPEAT_PLIES) return null;
		const key = boardKey(applyMove(this.position, move));
		if (this.keys.filter((k) => k === key).length < 2) return null;
		const ply = this.played.length;
		let candidate: Attack | undefined;
		const next = judgeRepetition([...this.keys, key], (i) =>
			i < ply ? this.attackAt(i) : (candidate ??= this.attackOf(ply, move))
		);
		return banFor(next, this.position.turn);
	}

	bannedMoves(): BannedMove[] {
		if (this.status().over) return [];
		this.bannedCache ??= generateLegalMoves(this.position).flatMap((m) => {
			const rule = this.banOf(m);
			return rule ? [{ ...this.option(m), rule }] : [];
		});
		return this.bannedCache;
	}

	private allowed(): Move[] {
		return generateLegalMoves(this.position).filter((m) => !this.banOf(m));
	}

	legalMovesFrom(square: string): MoveOption[] {
		return this.legalMoves().filter((m) => m.from === square);
	}

	legalMoves(): MoveOption[] {
		if (this.status().over) return [];
		return this.allowed().map((m) => this.option(m));
	}

	needsPromotion(): boolean {
		return false;
	}

	play(uci: string): PlayedMove | null {
		if (this.status().over) return null;
		const parsed = parseUcci(uci);
		const move = parsed && this.allowed().find((m) => sameMove(m, parsed));
		if (!move) return null;
		const before = this.position;
		const side = before.turn;
		const captured = pieceOn(before, move.to);
		const after = applyMove(before, move);
		const check = isKingInCheck(after, after.turn);
		const result = evaluatePosition(after);
		const played: PlayedMove = {
			uci: moveToUcci(move),
			from: squareName(move.from),
			to: squareName(move.to),
			label: moveWithCheckSuffix(
				toChineseNotation(before, move),
				check,
				result.over && result.reason === 'checkmate'
			),
			side,
			captured: captured
				? { square: squareName(move.to), side: captured.color, role: captured.type }
				: null,
			castle: false,
			check
		};
		this.ids.push(moveIds(this.ids[this.ids.length - 1], move));
		this.positions.push(after);
		this.keys.push(boardKey(after));
		this.played.push(move);
		this.moves.push(played);
		this.invalidate();
		return played;
	}

	undo(): PlayedMove | null {
		if (!this.moves.length) return null;
		this.ids.pop();
		this.positions.pop();
		this.keys.pop();
		this.played.pop();
		this.attacks.length = Math.min(this.attacks.length, this.played.length);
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
		return toFen(this.position);
	}

	private invalidate(): void {
		this.statusCache = null;
		this.bannedCache = null;
	}

	status(): GameStatus {
		return (this.statusCache ??= this.judge());
	}

	private judge(): GameStatus {
		const base = evaluatePosition(this.position);
		const check = base.inCheck;
		if (base.over) {
			const reason = base.reason;
			return {
				over: true,
				winner: base.result === 'red' ? 'w' : base.result === 'black' ? 'b' : 'draw',
				reason: reason === 'resign' || reason === 'timeout' ? null : reason,
				check
			};
		}
		if (isRepetitionDraw(this.repetition()))
			return { over: true, winner: 'draw', reason: 'repetition', check };
		// Nothing left but the forced repetition itself: the repeating side loses.
		if (!this.allowed().length) {
			const rule = this.banOf(generateLegalMoves(this.position)[0]);
			return {
				over: true,
				winner: this.position.turn === 'w' ? 'b' : 'w',
				reason: rule === 'perpetual-chase' ? 'perpetual-chase' : 'perpetual-check',
				check
			};
		}
		return { over: false, winner: null, reason: null, check };
	}

	drawWatch(): DrawWatch {
		const r = this.repetition();
		return {
			pliesLeft: Math.max(0, QUIET_LIMIT - this.position.halfmove),
			repeats: r.count,
			forcing: r.forcing.w && !r.forcing.b ? 'w' : r.forcing.b && !r.forcing.w ? 'b' : null
		};
	}

	checkedKing(): string | null {
		const { board, turn } = this.position;
		if (!isKingInCheck(this.position, turn)) return null;
		const king = findKing(board, turn);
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
