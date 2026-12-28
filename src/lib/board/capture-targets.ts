import type { GameType } from '#lib/types.js';
import type { PieceView } from '#lib/game/types.js';

export interface LegalTarget {
	to: string;
	capture: boolean;
}

/**
 * Squares of opponent pieces the selected piece can capture with a legal move.
 * Usually the target square itself; for chess en passant it is the captured pawn,
 * which sits beside the moving pawn rather than on the landing square.
 */
export function findCapturableSquares(
	gameType: GameType,
	pieces: readonly PieceView[],
	selected: string | null,
	targets: readonly LegalTarget[]
): string[] {
	if (!selected) return [];
	const mover = pieces.find((p) => p.square === selected);
	if (!mover) return [];
	const occupied = new Map(pieces.map((p) => [p.square, p]));
	const out: string[] = [];
	for (const t of targets) {
		if (!t.capture) continue;
		const onTarget = occupied.get(t.to);
		if (onTarget) {
			if (onTarget.side !== mover.side && !out.includes(t.to)) out.push(t.to);
			continue;
		}
		if (gameType !== 'chess') continue;
		const victim = t.to[0] + selected[1];
		const pawn = occupied.get(victim);
		if (pawn && pawn.side !== mover.side && pawn.role === 'pawn' && !out.includes(victim)) {
			out.push(victim);
		}
	}
	return out;
}
