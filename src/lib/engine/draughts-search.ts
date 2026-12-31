import { CheckersGame, type CheckersRules } from '#lib/game/checkers.js';
import { createGame } from '#lib/game/index.js';
import type { MoveOption } from '#lib/game/types.js';

/** Bot strength per level: search depth and time per move. */
export const CHECKERS_LEVELS: Record<number, { depth: number; timeMs: number }> = {
	1: { depth: 1, timeMs: 250 },
	2: { depth: 2, timeMs: 400 },
	3: { depth: 4, timeMs: 600 },
	4: { depth: 5, timeMs: 900 },
	5: { depth: 6, timeMs: 1300 },
	6: { depth: 8, timeMs: 2000 }
};

const WIN = 100000;
const MAN = 100;
const KING = 175;

class Timeout extends Error {}

interface Ctx {
	deadline: number;
	nodes: number;
}

function evaluate(g: CheckersGame): number {
	const st = g.status();
	if (st.over) {
		if (st.winner === 'draw' || st.winner === null) return 0;
		return st.winner === g.turn() ? WIN : -WIN;
	}
	let score = 0;
	const me = g.turn();
	for (const p of g.pieces()) {
		const v = p.role === 'king' ? KING : MAN;
		score += p.side === me ? v : -v;
	}
	return score;
}

function ordered(g: CheckersGame): MoveOption[] {
	return g.legalMoves().sort((a, b) => Number(b.capture) - Number(a.capture));
}

function tick(ctx: Ctx) {
	if ((++ctx.nodes & 255) === 0 && performance.now() > ctx.deadline) throw new Timeout();
}

function negamax(
	g: CheckersGame,
	depth: number,
	alpha: number,
	beta: number,
	ctx: Ctx,
	ply: number
): number {
	tick(ctx);
	const st = g.status();
	if (st.over) {
		if (st.winner === 'draw' || st.winner === null) return 0;
		return -WIN + ply;
	}
	const moves = ordered(g);
	if (depth <= 0) {
		// Look past the horizon while captures are forced, so a hanging jump is not missed.
		if (!moves.some((m) => m.capture) || ply > 24) return evaluate(g);
	}
	let best = -Infinity;
	for (const m of moves) {
		g.play(m.uci);
		const score = -negamax(g, depth - 1, -beta, -alpha, ctx, ply + 1);
		g.undo();
		if (score > best) best = score;
		if (best > alpha) alpha = best;
		if (alpha >= beta) break;
	}
	return best;
}

export interface CheckersSearch {
	bestMove: string | null;
	score: number;
	pv: string[];
	lines: { move: string; score: number }[];
}

export function gameFromFen(fen: string): CheckersGame {
	return createGame('checkers', fen) as CheckersGame;
}

/** Iterative deepening alpha-beta. Returns every root move scored when multiPV > 1. */
export function searchCheckers(
	fen: string,
	depth: number,
	timeMs: number,
	multiPV = 1
): CheckersSearch {
	const g = gameFromFen(fen);
	const roots = ordered(g);
	if (!roots.length) return { bestMove: null, score: 0, pv: [], lines: [] };
	let scored = roots.map((m) => ({ move: m.uci, score: 0 }));
	const ctx: Ctx = { deadline: performance.now() + Math.max(50, timeMs), nodes: 0 };
	for (let d = 1; d <= Math.max(1, depth); d++) {
		const next: { move: string; score: number }[] = [];
		try {
			for (const m of scored) {
				g.play(m.move);
				const score = -negamax(g, d - 1, -Infinity, Infinity, ctx, 1);
				g.undo();
				next.push({ move: m.move, score });
			}
		} catch (err) {
			if (err instanceof Timeout) break;
			throw err;
		}
		scored = next.sort((a, b) => b.score - a.score);
		if (Math.abs(scored[0].score) >= WIN - 100) break;
	}
	const lines = multiPV > 1 ? scored.slice(0, multiPV) : scored.slice(0, 1);
	return {
		bestMove: scored[0].move,
		score: scored[0].score,
		pv: [scored[0].move],
		lines
	};
}

export type { CheckersRules };
