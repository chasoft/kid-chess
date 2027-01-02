import type { GameType } from '#lib/types.js';

/** `w` is White in chess and Red in xiangqi (UCCI uses w/b for both). */
export type Side = 'w' | 'b';

export interface PieceView {
	square: string;
	side: Side;
	role: string;
	/** Cờ Úp: the piece is face down; `role` is `x`. */
	faceDown?: boolean;
}

export interface MoveOption {
	uci: string;
	from: string;
	to: string;
	capture: boolean;
	promotion?: string;
}

export interface PlayedMove {
	uci: string;
	from: string;
	to: string;
	/** Friendly notation for the move list (SAN for chess, 中文 for xiangqi). */
	label: string;
	side: Side;
	captured: PieceView | null;
	castle: boolean;
	check: boolean;
	/** Cờ Úp: piece letter shown when this move revealed a face-down piece. */
	revealed?: string | null;
}

export type EndReason =
	| 'checkmate'
	| 'stalemate'
	| 'repetition'
	| 'fifty-move'
	| 'insufficient'
	| 'perpetual-check'
	| 'perpetual-chase'
	| 'sixty-move'
	| 'five-in-a-row'
	| 'board-full'
	| 'no-moves'
	| 'checkers-draw'
	| 'go-score'
	| 'discs'
	| 'entering-king'
	| 'bear-off'
	| 'resign';

/** Why a move the pieces could make is not allowed now. */
export type BanRule = 'perpetual-check' | 'perpetual-chase' | 'ko';

export interface BannedMove {
	uci: string;
	from: string;
	to: string;
	rule: BanRule;
}

/** How close the game is to a forced draw. */
export interface DrawWatch {
	/** Moves (plies) left before the quiet-move rule draws the game; null when none applies. */
	pliesLeft: number | null;
	/** Times the position on the board has occurred; the third can draw. */
	repeats: number;
	/** Side repeating by checks or chases, which will be stopped instead of drawing. */
	forcing: Side | null;
}

export interface GameStatus {
	over: boolean;
	/** Winning side, `draw`, or null while the game runs. */
	winner: Side | 'draw' | null;
	reason: EndReason | null;
	check: boolean;
}

export interface GameAdapter {
	readonly gameType: GameType;
	readonly files: number;
	readonly ranks: number;
	/** Xiangqi pieces sit on line intersections; chess pieces sit in squares. */
	readonly intersections: boolean;
	turn(): Side;
	pieces(): PieceView[];
	pieceAt(square: string): PieceView | null;
	/** Board coordinates: file 0 is the left file, rank 0 is the bottom rank for the first player. */
	coords(square: string): { file: number; rank: number } | null;
	squareAt(file: number, rank: number): string;
	legalMovesFrom(square: string): MoveOption[];
	legalMoves(): MoveOption[];
	/** True when moving from → to needs a promotion choice. */
	needsPromotion(from: string, to: string): boolean;
	/** Plays a legal UCI/UCCI move. Returns null when the move is illegal. */
	play(uci: string): PlayedMove | null;
	undo(): PlayedMove | null;
	history(): PlayedMove[];
	lastMove(): { from: string; to: string } | null;
	fen(): string;
	status(): GameStatus;
	/** Square of the king/general of a side that is currently in check. */
	checkedKing(): string | null;
	/** Pieces each side has captured, as roles. */
	captured(): Record<Side, string[]>;
	/** Moves of the side to move that a repetition rule forbids. */
	bannedMoves?(): BannedMove[];
	drawWatch?(): DrawWatch;
	/** Gomoku: the winning row of stones, when a side has five or more in a row. */
	winningLine?(): string[];
}
