import type { Quality } from '#lib/engine/coach.js';
import { ShogiGame, type HandPiece } from '#lib/game/shogi.js';
import { BackgammonGame, type BackgammonBoardState } from '#lib/game/backgammon.js';
import { createGame } from '#lib/game/index.js';
import type { Side } from '#lib/game/types.js';
import type { Game, GameType } from '#lib/types.js';

/** Five kid-friendly buckets; the coach's brilliant/great both count as `best`. */
export type MoveQuality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';

export const MOVE_QUALITIES: MoveQuality[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

export const QUALITY_INFO: Record<MoveQuality, { icon: string; label: string; color: string }> = {
	best: { icon: '🌟', label: 'Best', color: '#f5b700' },
	good: { icon: '👍', label: 'Good', color: '#3cb44b' },
	inaccuracy: { icon: '🤔', label: 'Inaccuracy', color: '#f2c230' },
	mistake: { icon: '😬', label: 'Mistake', color: '#f28c28' },
	blunder: { icon: '💥', label: 'Blunder', color: '#e53935' }
};

export function bucketQuality(q: Quality): MoveQuality {
	return q === 'brilliant' || q === 'great' ? 'best' : q;
}

export type MoveCounts = Record<MoveQuality, number>;

export const emptyCounts = (): MoveCounts => ({
	best: 0,
	good: 0,
	inaccuracy: 0,
	mistake: 0,
	blunder: 0
});

/** Evaluation after a ply, from White/Red's point of view. `ply` 0 is the starting position. */
export interface EvalPoint {
	ply: number;
	cp: number;
	mate?: number;
	quality?: MoveQuality;
	/** Per-move accuracy 0..100, kept so the game accuracy can be recomputed later. */
	accuracy?: number;
	bestMove?: string;
}

export function countQualities(points: readonly (EvalPoint | undefined)[]): MoveCounts {
	const counts = emptyCounts();
	for (const p of points) if (p?.quality) counts[p.quality]++;
	return counts;
}

export function averageAccuracy(points: readonly (EvalPoint | undefined)[]): number | null {
	const values = points.flatMap((p) =>
		p?.quality && typeof p.accuracy === 'number' ? [p.accuracy] : []
	);
	if (!values.length) return null;
	const avg = values.reduce((s, v) => s + v, 0) / values.length;
	return Math.round(Math.max(0, Math.min(100, avg)));
}

export const EVAL_LIMIT = 600;

/** Centipawn value of an eval point with mates pushed to the edges. */
export function evalCp(p: Pick<EvalPoint, 'cp' | 'mate'>): number {
	if (p.mate !== undefined && p.mate !== 0) return p.mate > 0 ? 10000 : -10000;
	return p.cp;
}

/** Map a White/Red-POV score to 0..1 (1 = top of the graph), clamped at ±600 cp. */
export function evalToY(cp: number): number {
	const c = Math.max(-EVAL_LIMIT, Math.min(EVAL_LIMIT, cp));
	return 0.5 - c / (2 * EVAL_LIMIT);
}

export function formatEval(p: Pick<EvalPoint, 'cp' | 'mate'> | undefined): string {
	if (!p) return '–';
	if (p.mate !== undefined && p.mate !== 0) return (p.mate > 0 ? 'M' : '-M') + Math.abs(p.mate);
	const pawns = p.cp / 100;
	return (pawns > 0 ? '+' : '') + pawns.toFixed(1);
}

export type ReviewStory =
	| { key: 'chart.turned' | 'chart.slips'; ply: number }
	| { key: 'chart.steadyWin' | 'chart.noTurn'; ply?: undefined };

/**
 * The one sentence that sums up a reviewed game: the move where it turned (a drop of at least
 * 1.5 pawns), else the biggest slip. Null when the game has no move analysis.
 */
export function reviewStory(
	evals: readonly EvalPoint[],
	side: 'w' | 'b',
	result?: Game['result']
): ReviewStory | null {
	if (!evals.some((e) => e.quality)) return null;
	const points = [...evals].sort((a, b) => a.ply - b.ply);
	const forKid = (e: EvalPoint) => (side === 'b' ? -evalCp(e) : evalCp(e));
	const drop = (e: EvalPoint) => {
		const before = points.find((b) => b.ply === e.ply - 1);
		return (before ? forKid(before) : 0) - forKid(e);
	};
	const biggest = (list: EvalPoint[]) =>
		list.reduce<EvalPoint | null>((a, b) => (!a || drop(b) > drop(a) ? b : a), null);
	const turned = biggest(points.filter((e) => e.quality && drop(e) >= 150));
	if (turned) return { key: 'chart.turned', ply: turned.ply };
	// A slip has to cost the kid something, which leaves out the opponent's mistakes.
	const slip = biggest(
		points.filter((e) => (e.quality === 'mistake' || e.quality === 'blunder') && drop(e) > 0)
	);
	if (slip) return { key: 'chart.slips', ply: slip.ply };
	return { key: result === 'win' ? 'chart.steadyWin' : 'chart.noTurn' };
}

export interface GraphPoint {
	ply: number;
	/** 0..1 horizontal position. */
	x: number;
	/** 0..1 vertical position, 0 = top. */
	y: number;
	cp: number;
	quality?: MoveQuality;
}

/**
 * One graph point per ply from 0 to `plies`. Plies without a recorded eval reuse the
 * previous known value so the line stays continuous.
 */
export function graphPoints(evals: readonly EvalPoint[], plies: number): GraphPoint[] {
	const byPly = new Map<number, EvalPoint>();
	for (const e of evals) byPly.set(e.ply, e);
	const last = Math.max(plies, ...evals.map((e) => e.ply), 0);
	const out: GraphPoint[] = [];
	let cp = 0;
	for (let ply = 0; ply <= last; ply++) {
		const e = byPly.get(ply);
		if (e) cp = evalCp(e);
		out.push({ ply, x: last === 0 ? 0 : ply / last, y: evalToY(cp), cp, quality: e?.quality });
	}
	return out;
}

export interface Summary {
	played: number;
	wins: number;
	draws: number;
	losses: number;
	avgAccuracy: number | null;
	streak: number;
}

const byNewest = (a: Game, b: Game) => Date.parse(b.createdAt) - Date.parse(a.createdAt);

export function summarize(games: readonly Game[]): Summary {
	const scored = games.filter((g) => typeof g.accuracy === 'number');
	let streak = 0;
	for (const g of [...games].sort(byNewest)) {
		if (g.result !== 'win') break;
		streak++;
	}
	return {
		played: games.length,
		wins: games.filter((g) => g.result === 'win').length,
		draws: games.filter((g) => g.result === 'draw').length,
		losses: games.filter((g) => g.result === 'loss').length,
		avgAccuracy: scored.length
			? Math.round(scored.reduce((s, g) => s + (g.accuracy ?? 0), 0) / scored.length)
			: null,
		streak
	};
}

/** Highest Beat Dad level the kid has beaten (won as bot opponent) per variant, 0 if none. */
export function levelsBeaten(games: readonly Game[]): Record<GameType, number> {
	const out: Record<GameType, number> = {
		chess: 0,
		xiangqi: 0,
		jieqi: 0,
		gomoku: 0,
		checkers: 0,
		go: 0,
		othello: 0,
		shogi: 0,
		backgammon: 0
	};
	for (const g of games) {
		if (g.mode === 'bot' && g.result === 'win' && g.botLevel) {
			out[g.gameType] = Math.max(out[g.gameType], Math.min(6, g.botLevel));
		}
	}
	return out;
}

/** Accuracy of the most recent `limit` scored games, oldest first. */
export function accuracyTrend(
	games: readonly Game[],
	limit = 12
): { id: string; accuracy: number; gameType: GameType }[] {
	return [...games]
		.filter((g) => typeof g.accuracy === 'number')
		.sort(byNewest)
		.slice(0, limit)
		.reverse()
		.map((g) => ({ id: g.id, accuracy: g.accuracy ?? 0, gameType: g.gameType }));
}

export function sortNewest(games: readonly Game[]): Game[] {
	return [...games].sort(byNewest);
}

export interface ReplayFrame {
	ply: number;
	label: string;
	side: Side | null;
	pieces: ReturnType<ReturnType<typeof createGame>['pieces']>;
	lastMove: { from: string; to: string } | null;
	checkedKing: string | null;
	over: boolean;
	winLine?: string[];
	/** Shogi: what each side holds. */
	hands?: Record<Side, HandPiece[]>;
	/** Backgammon: full board & dice state for BackgammonBoard. */
	bgBoard?: BackgammonBoardState;
}

/** Rebuild every position of a saved game from its UCI moves, without any engine. */
export function replayFrames(gameType: GameType, moves: string, setup?: unknown) {
	const game = createGame(gameType, undefined, setup);
	const snap = (ply: number, label: string, side: Side | null): ReplayFrame => ({
		ply,
		label,
		side,
		pieces: game.pieces(),
		lastMove: game.lastMove(),
		checkedKing: game.checkedKing(),
		over: game.status().over && game.status().reason === 'checkmate',
		hands: game instanceof ShogiGame ? { w: game.hand('w'), b: game.hand('b') } : undefined,
		bgBoard: game instanceof BackgammonGame ? game.boardState() : undefined,
		winLine: game.winningLine?.() ?? []
	});
	const frames: ReplayFrame[] = [snap(0, 'Start', null)];
	for (const uci of moves.split(/\s+/).filter(Boolean)) {
		const played = game.play(uci);
		if (!played) break;
		frames.push(snap(frames.length, played.label, played.side));
	}
	return {
		frames,
		files: game.files,
		ranks: game.ranks,
		intersections: game.intersections
	};
}
