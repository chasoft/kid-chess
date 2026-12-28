import { scoreToCp, type Score } from './types.js';

export type Quality = 'brilliant' | 'great' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export interface Judgement {
	quality: Quality;
	badge: string;
	tip: string;
	/** Centipawns lost compared with the engine's best move (>= 0). */
	loss: number;
	/** 0..100 score for this move. */
	accuracy: number;
}

export const BADGES: Record<Quality, string> = {
	brilliant: '✨ Brilliant',
	great: '🌟 Great',
	good: '👍 Good',
	inaccuracy: '🤔 Inaccuracy',
	mistake: '😬 Mistake',
	blunder: '💥 Blunder'
};

const TIPS: Record<Quality, string> = {
	brilliant: 'Brilliant! You found a winning idea!',
	great: 'Great find! That is the best move.',
	good: 'Good move, keep it up!',
	inaccuracy: 'Not bad, but there was a stronger move.',
	mistake: 'Careful — there was a much better move.',
	blunder: 'Oops — that drops material or lets the opponent in!'
};

/** Win chance (0..100) for the side with this centipawn score. */
export function winChance(cp: number): number {
	return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

export function moveAccuracy(loss: number, beforeCp: number, afterCp: number): number {
	if (loss <= 0) return 100;
	const drop = Math.max(0, winChance(beforeCp) - winChance(afterCp));
	const raw = 103.1668 * Math.exp(-0.04354 * drop) - 3.1669;
	return Math.round(Math.max(0, Math.min(100, raw)) * 10) / 10;
}

/**
 * Judge a move.
 * `before` is the eval of the position before the move, from the mover's point of view.
 * `after` is the eval of the position after the move, also from the mover's point of view.
 */
export function judgeMove(
	before: Score | null,
	after: Score | null,
	opts: { playedBest?: boolean; sacrifice?: boolean } = {}
): Judgement {
	const b = scoreToCp(before);
	const a = scoreToCp(after);
	const loss = Math.max(0, b - a);
	let quality: Quality;
	if (loss <= 10 && opts.playedBest && opts.sacrifice && a >= -50) quality = 'brilliant';
	else if (loss <= 20) quality = opts.playedBest ? 'great' : 'good';
	else if (loss <= 50) quality = 'good';
	else if (loss <= 120) quality = 'inaccuracy';
	else if (loss <= 300) quality = 'mistake';
	else quality = 'blunder';
	return {
		quality,
		badge: BADGES[quality],
		tip: TIPS[quality],
		loss,
		accuracy: moveAccuracy(loss, b, a)
	};
}

/** Overall accuracy (0..100) as the average of per-move accuracies. */
export function gameAccuracy(moveAccuracies: number[]): number | null {
	if (!moveAccuracies.length) return null;
	const avg = moveAccuracies.reduce((s, v) => s + v, 0) / moveAccuracies.length;
	return Math.round(Math.max(0, Math.min(100, avg)));
}
