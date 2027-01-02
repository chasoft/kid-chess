import { PIECE_NAMES, parseFen, toChineseNotation } from '@pikafish-js/rules';
import type { GameType } from '#lib/types.js';
import {
	JieqiGame,
	coords,
	engineFen,
	randomSetup,
	squareName,
	type JieqiPublicView,
	type JieqiRole,
	type JieqiSetup
} from './jieqi.js';
import type {
	BannedMove,
	DrawWatch,
	GameAdapter,
	GameStatus,
	MoveOption,
	PieceView,
	PlayedMove,
	Side
} from './types.js';

/** Jieqi roles as the xiangqi board's piece letters. */
export const JIEQI_LETTER: Record<JieqiRole, string> = {
	king: 'k',
	advisor: 'a',
	elephant: 'b',
	horse: 'n',
	rook: 'r',
	cannon: 'c',
	pawn: 'p'
};

/** Role of a face-down piece on the board. */
export const FACE_DOWN = 'x';

/** Saved hidden setup is well formed: 32 pieces, both generals face-up squares included. */
export function isJieqiSetup(value: unknown): value is JieqiSetup {
	if (!value || typeof value !== 'object') return false;
	const pieces = (value as JieqiSetup).pieces;
	if (!pieces || typeof pieces !== 'object') return false;
	const entries = Object.entries(pieces);
	return (
		entries.length === 32 &&
		entries.every(
			([sq, p]) =>
				coords(sq) !== null &&
				!!p &&
				(p.side === 'w' || p.side === 'b') &&
				typeof p.role === 'string' &&
				p.role in JIEQI_LETTER
		)
	);
}

/**
 * Cờ Úp as a board game. Everything the board and panels read comes from the public view:
 * face-down pieces have role `x` and never carry their identity.
 */
export class JieqiAdapter implements GameAdapter {
	readonly gameType: GameType = 'jieqi';
	readonly files = 9;
	readonly ranks = 10;
	readonly intersections = true;
	private game: JieqiGame;
	private moves: PlayedMove[] = [];

	constructor(setup: JieqiSetup = randomSetup()) {
		this.game = new JieqiGame(setup);
	}

	/** Hidden setup, saved with the ongoing game so a reload keeps the same shuffle. */
	get setup(): JieqiSetup {
		return this.game.setup;
	}

	publicView(): JieqiPublicView {
		return this.game.publicView();
	}

	turn(): Side {
		return this.game.turn();
	}

	pieces(): PieceView[] {
		return this.game.publicView().pieces.map((p) => ({
			square: p.square,
			side: p.side,
			role: p.faceDown ? FACE_DOWN : JIEQI_LETTER[p.role!],
			faceDown: p.faceDown
		}));
	}

	pieceAt(square: string): PieceView | null {
		return this.pieces().find((p) => p.square === square) ?? null;
	}

	coords(square: string) {
		return coords(square);
	}

	squareAt(file: number, rank: number): string {
		return squareName(file, rank);
	}

	private options(moves: { uci: string; from: string; to: string }[]): MoveOption[] {
		return moves.map((m) => ({ ...m, capture: this.game.pieceAt(m.to) !== null }));
	}

	legalMovesFrom(square: string): MoveOption[] {
		return this.options(this.game.legalMovesFrom(square));
	}

	legalMoves(): MoveOption[] {
		return this.options(this.game.legalMoves());
	}

	needsPromotion(): boolean {
		return false;
	}

	play(uci: string): PlayedMove | null {
		const before = this.game.publicView();
		const m = this.game.play(uci);
		if (!m) return null;
		const played: PlayedMove = {
			uci: m.uci,
			from: m.from,
			to: m.to,
			label: this.label(before, m, m.movedAs),
			side: m.side,
			captured: m.captured
				? {
						square: m.to,
						side: m.captured.side,
						role: m.captured.role ? JIEQI_LETTER[m.captured.role] : FACE_DOWN,
						faceDown: m.captured.faceDown
					}
				: null,
			castle: false,
			check: m.check,
			revealed: m.revealed ? JIEQI_LETTER[m.revealed] : null
		};
		this.moves.push(played);
		return played;
	}

	/**
	 * Chinese notation like the xiangqi move list. A face-down piece is named by the role it
	 * moves as; when the move reveals it, the revealed piece follows in brackets.
	 */
	private label(
		before: JieqiPublicView,
		m: {
			uci: string;
			from: string;
			to: string;
			side: Side;
			revealed: JieqiRole | null;
			check: boolean;
		},
		movedAs: JieqiRole
	): string {
		try {
			return this.chineseLabel(before, m, movedAs);
		} catch {
			// Notation must never break a move; fall back to coordinates.
			return m.uci + (m.revealed ? '=' + JIEQI_LETTER[m.revealed] : '');
		}
	}

	private chineseLabel(
		before: JieqiPublicView,
		m: {
			from: string;
			to: string;
			side: Side;
			revealed: JieqiRole | null;
			check: boolean;
		},
		movedAs: JieqiRole
	): string {
		const at = new Map(before.pieces.map((p) => [p.square, p]));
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
				// A face-down piece off a standard slot has no slot role; the mover's own role is known.
				const role = p.faceDown ? (p.movesAs ?? (p.square === m.from ? movedAs : 'pawn')) : p.role!;
				const letter = JIEQI_LETTER[role];
				row += p.side === 'w' ? letter.toUpperCase() : letter;
			}
			if (empty) row += empty;
			rows.push(row);
		}
		const from = coords(m.from)!;
		const to = coords(m.to)!;
		let text = toChineseNotation(parseFen(`${rows.join('/')} ${m.side} - - 0 1`), { from, to });
		if (m.revealed) {
			const names = PIECE_NAMES[JIEQI_LETTER[m.revealed] as keyof typeof PIECE_NAMES];
			text += '（' + (m.side === 'w' ? names.red : names.black) + '）';
		}
		if (!text) return m.from + m.to;
		return m.check ? text + '+' : text;
	}

	undo(): PlayedMove | null {
		if (!this.game.undo()) return null;
		return this.moves.pop() ?? null;
	}

	history(): PlayedMove[] {
		return this.moves;
	}

	lastMove() {
		const last = this.moves.at(-1);
		return last ? { from: last.from, to: last.to } : null;
	}

	/** Public jieqi FEN: the engine input. */
	fen(): string {
		return engineFen(this.game.publicView());
	}

	status(): GameStatus {
		return this.game.status();
	}

	bannedMoves(): BannedMove[] {
		return this.game.bannedMoves();
	}

	drawWatch(): DrawWatch {
		return this.game.drawWatch();
	}

	checkedKing(): string | null {
		if (!this.game.inCheckNow()) return null;
		const side = this.game.turn();
		return this.pieces().find((p) => p.side === side && p.role === 'k')?.square ?? null;
	}

	captured(): Record<Side, string[]> {
		const out: Record<Side, string[]> = { w: [], b: [] };
		for (const m of this.moves) if (m.captured) out[m.side].push(m.captured.role);
		return out;
	}
}
