import type { Score } from '#lib/engine/types.js';

const STORAGE_KEY = 'kid-chess-evalbar';

/** The eval bar is off until someone turns it on in Settings. */
export function storedEvalbar(): boolean {
	try {
		return localStorage.getItem(STORAGE_KEY) === '1';
	} catch {
		return false;
	}
}

export function storeEvalbar(on: boolean) {
	try {
		localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
	} catch {
		// ignore
	}
}

/** A first-player (White/Red) score as seen by `side`. */
export function scoreForSide(score: Score | null, side: 'w' | 'b'): Score | null {
	if (!score || side === 'w') return score;
	return { type: score.type, value: -score.value };
}

export interface ScoreMeaning {
	kind: 'even' | 'ahead' | 'behind' | 'mating' | 'mated' | 'winning' | 'losing' | 'won' | 'lost';
	/** Lead size as shown on the badge without its sign, or moves to mate. */
	amount: string;
}

/** What a player's own score says, for the badge tip. */
export function explainScore(score: Score | null, over: boolean): ScoreMeaning {
	if (score?.type === 'mate') {
		const good = score.value > 0;
		const amount = String(Math.abs(score.value));
		if (over) return { kind: good ? 'won' : 'lost', amount };
		return { kind: good ? 'mating' : 'mated', amount };
	}
	const value = score?.value ?? 0;
	const amount = (Math.abs(value) / 100).toFixed(1);
	// The checkers engine reports a forced win as a huge score rather than a mate.
	if (Math.abs(value) >= 90000) {
		return { kind: value > 0 ? (over ? 'won' : 'winning') : over ? 'lost' : 'losing', amount };
	}
	if (amount === '0.0') return { kind: 'even', amount };
	return { kind: value > 0 ? 'ahead' : 'behind', amount };
}
