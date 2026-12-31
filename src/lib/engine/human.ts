import type { Score } from './types.js';

/** One engine candidate: the move plus its score from the side-to-move point of view. */
export interface Candidate {
	move: string;
	score: Score | null;
}

export type Mood = 'focused' | 'careless' | 'inspired';

/** Carried from one bot move to the next within a game. */
export interface HumanMemory {
	/** Current offset of the temperature around the level target, -0.45..0.45. */
	drift: number;
	mood: Mood;
}

export interface HumanContext {
	level: number;
	memory: HumanMemory;
	/** The opponent's previous move, to spot a recapture. */
	lastMove?: { to: string; captured: boolean } | null;
	/** Legal moves, to know which candidates capture and where they land. */
	legal?: readonly { uci: string; to: string; capture: boolean }[];
	random?: () => number;
}

export interface HumanChoice {
	move: string;
	memory: HumanMemory;
}

/** Candidate lines asked from the engine. */
export const HUMAN_MULTI_PV = 6;

export const START_MEMORY: HumanMemory = { drift: 0, mood: 'focused' };

/** Base temperature in centipawns per level: how freely the bot picks weaker moves. */
const TEMPERATURE = [0, 220, 140, 85, 50, 28, 12];
const DRIFT_LIMIT = 0.45;
const NEAR_CP = 60;
const OBVIOUS_GAP_CP = 220;
const CARELESS_LOSS_CP = 60;

/** Centipawns, with mates mapped far outside the normal range; shorter mates rank higher. */
export function mateAwareCp(score: Score | null): number {
	if (!score) return 0;
	if (score.type === 'mate') {
		if (score.value > 0) return 100_000 - score.value * 100;
		return -100_000 - score.value * 100;
	}
	return score.value;
}

export function levelTemperature(level: number): number {
	return TEMPERATURE[Math.min(6, Math.max(1, Math.round(level)))];
}

/** Next drift: a mean-reverting random walk, so the game average stays at the level. */
export function nextDrift(drift: number, random: () => number): number {
	const step = (random() * 2 - 1) * 0.3;
	return Math.max(-DRIFT_LIMIT, Math.min(DRIFT_LIMIT, drift * 0.6 + step));
}

function isMateInOne(score: Score | null): boolean {
	return !!score && score.type === 'mate' && score.value === 1;
}

/**
 * Pick a bot move from MultiPV candidates the way a person of this level would.
 * Candidates must be sorted best first (MultiPV order).
 */
export function pickHumanMove(
	candidates: readonly Candidate[],
	ctx: HumanContext
): HumanChoice | null {
	const random = ctx.random ?? Math.random;
	const list = candidates.filter((c) => c.move);
	if (list.length === 0) return null;

	const drift = nextDrift(ctx.memory.drift, random);
	const target = levelTemperature(ctx.level);
	const done = (move: string, mood: Mood): HumanChoice => ({ move, memory: { drift, mood } });
	if (list.length === 1) return done(list[0].move, 'focused');

	const values = list.map((c) => mateAwareCp(c.score));
	const best = Math.max(...values);
	const bestIdx = values.indexOf(best);
	const losses = values.map((v) => best - v);
	const bestMove = list[bestIdx].move;

	// Obvious moves are almost never missed.
	if (isMateInOne(list[bestIdx].score)) {
		return done(bestMove, random() < 0.08 ? 'inspired' : 'focused');
	}
	const last = ctx.lastMove;
	if (last?.captured && ctx.legal) {
		const recapture = list.findIndex((c, i) => {
			const m = ctx.legal!.find((l) => l.uci === c.move);
			return !!m && m.capture && m.to === last.to && losses[i] <= 120;
		});
		if (recapture >= 0 && random() < 0.96) {
			return done(list[recapture].move, recapture === bestIdx ? 'focused' : 'careless');
		}
	}
	const sorted = [...losses].sort((a, b) => a - b);
	if (sorted[1] >= OBVIOUS_GAP_CP && random() < 0.95) return done(bestMove, 'focused');

	let temperature = target * (1 + drift);
	// Many near-equal moves: a complex position, easier to go wrong.
	const near = losses.filter((l) => l <= NEAR_CP).length;
	if (near >= 3) temperature *= 1 + 0.15 * (near - 2);
	// Tilt when losing, complacency when winning big.
	if (best < -250 && best > -50_000) temperature *= 1.22;
	else if (best > 450 && best < 50_000) temperature *= 1.15;
	temperature = Math.max(1, temperature);

	const weights = losses.map((l) => Math.exp(-l / temperature));
	const total = weights.reduce((a, b) => a + b, 0);
	let r = random() * total;
	let idx = weights.length - 1;
	for (let i = 0; i < weights.length; i++) {
		r -= weights[i];
		if (r <= 0) {
			idx = i;
			break;
		}
	}

	// Occasional inspired move: play the best move, above the level.
	if (idx !== bestIdx && random() < 0.08) return done(bestMove, 'inspired');

	const careless = losses[idx] >= CARELESS_LOSS_CP || temperature > target * 1.25;
	return done(list[idx].move, careless ? 'careless' : 'focused');
}
