import type { Side } from '#lib/game/types.js';
import type { MoveQuality } from '#lib/analytics/analytics.js';

export interface MoveData {
	label: string;
	ply?: number;
	side?: Side | null;
	quality?: MoveQuality | null;
	/** Clickable moves call the sentence's selection handler with this ply. */
	selectPly?: number;
}

export type TextPart = { text: string } | { move: MoveData };

export function numberedMove(
	label: string,
	ply: number,
	side?: Side | null,
	quality?: MoveQuality | null,
	selectPly?: number
): MoveData {
	return { label, ply, side, quality, selectPly };
}

export function moveText(move: MoveData): string {
	if (!move.ply) return move.label;
	const black = move.side ? move.side === 'b' : move.ply % 2 === 0;
	return Math.ceil(move.ply / 2) + (black ? '… ' : '. ') + move.label;
}
