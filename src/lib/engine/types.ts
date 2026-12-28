import type { Side } from '#lib/game/types.js';

/** Engine score from the side-to-move point of view. */
export interface Score {
	type: 'cp' | 'mate';
	value: number;
}

export interface EngineInfo {
	depth: number;
	multipv: number;
	score: Score | null;
	pv: string[];
}

export interface Analysis {
	bestMove: string | null;
	/** Score from the side-to-move point of view (last full-depth info line). */
	score: Score | null;
	pv: string[];
	/** Best moves per MultiPV line, index 0 = best. */
	lines: { move: string; score: Score | null }[];
}

export interface EngineController {
	init(): Promise<void>;
	setDifficulty(level: number): Promise<void>;
	bestMove(fen: string, movetimeMs?: number): Promise<string | null>;
	analyze(
		fen: string,
		depth: number,
		onInfo?: (info: EngineInfo) => void,
		multiPV?: number
	): Promise<Analysis>;
	stop(): void;
	terminate(): void;
}

/** Flip a side-to-move score so it is seen from White/Red's point of view. */
export function toFirstPov(score: Score, turn: Side): Score {
	return turn === 'w' ? score : { type: score.type, value: -score.value };
}

/** Parse `info ... score cp|mate N ...` lines. Returns null for lines without a score. */
export function parseInfo(line: string): EngineInfo | null {
	if (!line.startsWith('info ') || !/ score (cp|mate) /.test(line)) return null;
	if (/ (lowerbound|upperbound)( |$)/.test(line)) return null;
	const depth = /\bdepth (\d+)/.exec(line);
	const multipv = /\bmultipv (\d+)/.exec(line);
	const score = /\bscore (cp|mate) (-?\d+)/.exec(line);
	const pv = /\bpv (.+)$/.exec(line);
	if (!score) return null;
	return {
		depth: depth ? Number(depth[1]) : 0,
		multipv: multipv ? Number(multipv[1]) : 1,
		score: { type: score[1] as 'cp' | 'mate', value: Number(score[2]) },
		pv: pv ? pv[1].trim().split(/\s+/) : []
	};
}

/** Parse `bestmove e2e4` / `bestmove h2e2`. Returns null for `(none)`. */
export function parseBestMove(line: string): string | null | undefined {
	const m = /^bestmove\s+(\S+)/.exec(line);
	if (!m) return undefined;
	return m[1] === '(none)' || m[1] === 'none' ? null : m[1];
}

/** Centipawn-like number for comparisons; mates map to large values. */
export function scoreToCp(score: Score | null): number {
	if (!score) return 0;
	if (score.type === 'cp') return score.value;
	const sign = score.value >= 0 ? 1 : -1;
	return sign * (10000 - Math.min(Math.abs(score.value), 100) * 10);
}

/** Compact label like `+1.4`, `-0.3`, `M3`, `-M2`, from White/Red's point of view. */
export function formatScore(score: Score | null): string {
	if (!score) return '0.0';
	if (score.type === 'mate') {
		if (score.value === 0) return '0.0';
		return (score.value > 0 ? 'M' : '-M') + Math.abs(score.value);
	}
	const pawns = score.value / 100;
	return (pawns > 0 ? '+' : pawns < 0 ? '-' : '') + Math.abs(pawns).toFixed(1);
}

/** Share of the eval bar (0..1) filled by White/Red. */
export function evalShare(score: Score | null): number {
	if (!score) return 0.5;
	if (score.type === 'mate') return score.value >= 0 ? 1 : 0;
	return 1 / (1 + Math.exp(-score.value / 300));
}
