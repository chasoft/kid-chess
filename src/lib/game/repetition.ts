/**
 * Repetition in xiangqi and Cờ Úp: a side may not force the same position again and again
 * with checks or chases (cấm chiếu dai, đuổi dai). Quiet repetition is a draw.
 */
import type { BanRule, Side } from './types.js';

export interface Attack {
	side: Side;
	check: boolean;
	/** Ids of the pieces this move newly chases. */
	chased: readonly number[];
}

export interface Repetition {
	/** Times the latest position has occurred. */
	count: number;
	/** How each side has forced the cycle, or null when it made a quiet move in it. */
	forcing: Record<Side, Exclude<BanRule, 'ko'> | null>;
}

function forcingOf(moves: Attack[]): Exclude<BanRule, 'ko'> | null {
	if (!moves.length) return null;
	const chases = moves.filter((m) => !m.check);
	if (!chases.length) return 'perpetual-check';
	// Every other move must chase, and one same piece all along.
	const same = chases[0].chased.some((id) => chases.every((m) => m.chased.includes(id)));
	return same ? 'perpetual-chase' : null;
}

/**
 * `keys[i]` is the position after i moves and `attack(i)` describes move i + 1. The cycle looked
 * at runs from up to two occurrences back to the latest position.
 */
export function judgeRepetition(
	keys: readonly string[],
	attack: (ply: number) => Attack
): Repetition {
	const last = keys.at(-1);
	const at: number[] = [];
	keys.forEach((k, i) => {
		if (k === last) at.push(i);
	});
	const count = at.length;
	const cycle: Attack[] = [];
	if (count > 1) {
		for (let i = at[Math.max(0, count - 3)]; i < keys.length - 1; i++) cycle.push(attack(i));
	}
	return {
		count,
		forcing: {
			w: forcingOf(cycle.filter((m) => m.side === 'w')),
			b: forcingOf(cycle.filter((m) => m.side === 'b'))
		}
	};
}

/** Fewest plies before any position can stand on the board for the third time. */
export const MIN_REPEAT_PLIES = 8;

/** A third occurrence is a draw unless exactly one side is forcing it; that side must deviate. */
export const isRepetitionDraw = (r: Repetition) => r.count >= 3 && !r.forcing.w === !r.forcing.b;

/** The rule broken by `mover` when the move just judged would complete its forced cycle. */
export function banFor(r: Repetition, mover: Side): Exclude<BanRule, 'ko'> | null {
	const other: Side = mover === 'w' ? 'b' : 'w';
	return r.count >= 3 && !r.forcing[other] ? r.forcing[mover] : null;
}
