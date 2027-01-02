import {
	applyStep,
	BACKGAMMON_PASS,
	backgammonFromFen,
	canBearOff,
	legalStepsFor,
	parsePoint,
	pipCount,
	type BackgammonBoardState,
	type LegalStep
} from '#lib/game/backgammon.js';
import type { Side } from '#lib/game/types.js';
import type { StatusListener } from './status.js';
import type { Analysis, EngineController } from './types.js';

interface TurnCandidate {
	steps: string[];
	board: BackgammonBoardState;
	score: number;
}

const ALL_ROLLS: { roll: [number, number]; weight: number }[] = [];
for (let a = 1; a <= 6; a++) {
	for (let b = a; b <= 6; b++) {
		ALL_ROLLS.push({ roll: [a, b], weight: a === b ? 1 : 2 });
	}
}

function boardSignature(s: BackgammonBoardState): string {
	return `${s.bar.w},${s.bar.b},${s.off.w},${s.off.b}|${s.points.join(',')}`;
}

/** True if opponent still has any checker that can hit a blot at `pt`. */
function hasContactAt(s: BackgammonBoardState, pt: number, side: Side): boolean {
	const opp: Side = side === 'w' ? 'b' : 'w';
	if (s.bar[opp] > 0) return true;
	if (side === 'w') {
		for (let i = 1; i < pt; i++) if (s.points[i] < 0) return true;
		return false;
	}
	for (let i = pt + 1; i <= 24; i++) if (s.points[i] > 0) return true;
	return false;
}

/** Heuristic evaluation of `s` from `side`'s perspective (higher is better for `side`). */
export function evaluateBackgammon(s: BackgammonBoardState, side: Side): number {
	const opp: Side = side === 'w' ? 'b' : 'w';
	if (s.off[side] === 15) return 10000;
	if (s.off[opp] === 15) return -10000;

	const sign = side === 'w' ? 1 : -1;
	let score = (pipCount(s, opp) - pipCount(s, side)) * 1.4;
	score += s.off[side] * 18 - s.off[opp] * 18;
	score += s.bar[opp] * 38 - s.bar[side] * 45;

	const racing = !hasContactAt(s, side === 'w' ? 24 : 1, side) && s.bar[side] === 0;
	let primeRun = 0;
	let maxPrime = 0;

	for (let pt = 1; pt <= 24; pt++) {
		const mine = s.points[pt] * sign;
		const inMyHome = side === 'w' ? pt <= 6 : pt >= 19;
		const inOppHome = side === 'w' ? pt >= 19 : pt <= 6;

		if (mine >= 2) {
			score += inMyHome ? 16 : inOppHome ? 14 : 9;
			primeRun++;
			if (primeRun > maxPrime) maxPrime = primeRun;
			if (!canBearOff(s, side) && mine > 4) score -= (mine - 4) * 2.5;
		} else {
			primeRun = 0;
			if (mine === 1) {
				const contact = !racing && hasContactAt(s, pt, side);
				score -= contact ? (inMyHome ? 28 : 20) : 1.5;
			}
		}
	}

	if (maxPrime >= 3) score += (maxPrime - 2) * 14;
	return score;
}

/** Enumerate distinct full-turn outcomes from `s`, returning the step sequence for each. */
function collectTurnCandidates(s: BackgammonBoardState, side: Side): TurnCandidate[] {
	const seen = new Map<string, TurnCandidate>();

	function dfs(cur: BackgammonBoardState, steps: string[]) {
		if (cur.remaining.length === 0 || cur.off[side] === 15) {
			const sig = boardSignature(cur);
			if (!seen.has(sig)) {
				seen.set(sig, { steps, board: cur, score: evaluateBackgammon(cur, side) });
			}
			return;
		}
		const legal: LegalStep[] = legalStepsFor(cur);
		if (legal.length === 1 && legal[0].uci === BACKGAMMON_PASS) {
			const sig = boardSignature(cur);
			if (!seen.has(sig)) {
				seen.set(sig, {
					steps: [...steps, BACKGAMMON_PASS],
					board: cur,
					score: evaluateBackgammon(cur, side)
				});
			}
			return;
		}
		for (const st of legal) {
			const next = applyStep(cur, {
				from: st.from,
				to: st.to,
				die: st.die,
				hit: st.capture
			});
			dfs(next, [...steps, st.uci]);
		}
	}

	dfs(s, []);
	return [...seen.values()].sort((a, b) => b.score - a.score);
}

/** Best 1-ply response score for `opp` given a specific roll. */
function bestReplyScore(base: BackgammonBoardState, opp: Side, roll: [number, number]): number {
	const s: BackgammonBoardState = {
		points: [...base.points],
		bar: { ...base.bar },
		off: { ...base.off },
		turn: opp,
		turnIndex: base.turnIndex + 1,
		roll,
		remaining: roll[0] === roll[1] ? [roll[0], roll[0], roll[0], roll[0]] : [roll[0], roll[1]]
	};
	const replies = collectTurnCandidates(s, opp);
	return replies.length > 0 ? replies[0].score : evaluateBackgammon(s, opp);
}

/** 2-ply expectiminimax over the top candidate turns (used at Level 6). */
function pickExpectiminimax(candidates: TurnCandidate[], side: Side): TurnCandidate {
	const opp: Side = side === 'w' ? 'b' : 'w';
	const top = candidates.slice(0, 5);
	let best = top[0];
	let bestVal = -Infinity;
	for (const cand of top) {
		if (cand.board.off[side] === 15) return cand;
		let total = 0;
		let weightSum = 0;
		for (const { roll, weight } of ALL_ROLLS) {
			total += -bestReplyScore(cand.board, opp, roll) * weight;
			weightSum += weight;
		}
		const expected = total / weightSum;
		if (expected > bestVal) {
			bestVal = expected;
			best = cand;
		}
	}
	return best;
}

const NOISE_BY_LEVEL: Record<number, number> = {
	1: 999,
	2: 45,
	3: 22,
	4: 8,
	5: 0,
	6: 0
};

/** Built-in TypeScript Backgammon engine (no WASM download, instant start on all devices). */
export class BackgammonEngine implements EngineController {
	private level = 3;
	source: 'stored' | 'network' = 'stored';

	constructor(private onStatus?: StatusListener) {}

	init(): Promise<void> {
		this.onStatus?.({ phase: 'ready' });
		return Promise.resolve();
	}

	setDifficulty(level: number): Promise<void> {
		this.level = Math.min(6, Math.max(1, Math.round(level)));
		return Promise.resolve();
	}

	private pick(fen: string, level: number): Analysis {
		const game = backgammonFromFen(fen);
		const s = game.boardState();
		const side = s.turn;
		const legal = game.legalMoves();
		if (legal.length === 0) return { bestMove: null, score: null, pv: [], lines: [] };
		if (legal.length === 1) {
			const move = legal[0].uci;
			return {
				bestMove: move,
				score: { type: 'cp', value: 0 },
				pv: [move],
				lines: [{ multipv: 1, move, score: { type: 'cp', value: 0 }, pv: [move] }]
			};
		}

		const candidates = collectTurnCandidates(s, side);
		if (candidates.length === 0) {
			const move = legal[0].uci;
			return { bestMove: move, score: null, pv: [move], lines: [] };
		}

		let chosen: TurnCandidate;
		if (level <= 1) {
			chosen = candidates[Math.floor(Math.random() * candidates.length)];
		} else if (level >= 6 && candidates.length > 1) {
			chosen = pickExpectiminimax(candidates, side);
		} else {
			const noise = NOISE_BY_LEVEL[level] ?? 0;
			if (noise > 0) {
				chosen = candidates.reduce((best, c) =>
					c.score + (Math.random() - 0.5) * 2 * noise >
					best.score + (Math.random() - 0.5) * 2 * noise
						? c
						: best
				);
			} else {
				chosen = candidates[0];
			}
		}

		const cp = Math.round(chosen.score * 5);
		const bestMove = chosen.steps[0] ?? legal[0].uci;
		return {
			bestMove,
			score: { type: 'cp', value: cp },
			pv: chosen.steps,
			lines: candidates.slice(0, 3).map((c, i) => ({
				multipv: i + 1,
				move: c.steps[0],
				score: { type: 'cp', value: Math.round(c.score * 5) },
				pv: c.steps
			}))
		};
	}

	bestMove(fen: string) {
		return Promise.resolve(this.pick(fen, this.level).bestMove);
	}

	analyze(fen: string): Promise<Analysis> {
		return Promise.resolve(this.pick(fen, 5));
	}

	analyzeStrong(fen: string): Promise<Analysis> {
		return Promise.resolve(this.pick(fen, 5));
	}

	stop(): void {}
	terminate(): void {}
}

export { parsePoint };
