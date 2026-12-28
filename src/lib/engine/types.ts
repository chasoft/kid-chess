import type { Side } from '#lib/game/types.js';
import type { GameType } from '#lib/types.js';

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

export interface EngineLine {
	multipv: number;
	move: string;
	score: Score | null;
	pv: string[];
}

export interface Analysis {
	bestMove: string | null;
	/** Score from the side-to-move point of view (last full-depth info line). */
	score: Score | null;
	pv: string[];
	/** Best moves per MultiPV line, index 0 = best. */
	lines: EngineLine[];
}

export interface StrongAnalyzeOptions {
	depth?: number;
	movetimeMs?: number;
	multiPV?: number;
	onInfo?: (info: EngineInfo) => void;
}

/** Strong coach Hint settings — always full skill and deeper than casual bot presets. */
export function coachHintOptions(gameType: GameType): { depth: number; movetimeMs: number } {
	return gameType === 'xiangqi' ? { depth: 14, movetimeMs: 1100 } : { depth: 16, movetimeMs: 1100 };
}

/** MultiPV variation inspector settings (top 3 candidate lines). */
export function multiPvOptions(gameType: GameType): {
	depth: number;
	movetimeMs: number;
	multiPV: number;
} {
	return gameType === 'xiangqi'
		? { depth: 12, movetimeMs: 900, multiPV: 3 }
		: { depth: 14, movetimeMs: 900, multiPV: 3 };
}

export interface EngineController {
	init(): Promise<void>;
	setDifficulty(level: number): Promise<void>;
	bestMove(
		fen: string,
		movetimeMs?: number,
		onInfo?: (info: EngineInfo) => void
	): Promise<string | null>;
	analyze(
		fen: string,
		depth: number,
		onInfo?: (info: EngineInfo) => void,
		multiPV?: number
	): Promise<Analysis>;
	/** Analyze at full coach strength (Skill 20, no strength limit), then restore bot difficulty. */
	analyzeStrong(fen: string, opts?: StrongAnalyzeOptions): Promise<Analysis>;
	stop(): void;
	terminate(): void;
}

/** Flip a side-to-move score so it is seen from White/Red's point of view. */
export function toFirstPov(score: Score, turn: Side): Score {
	return turn === 'w' ? score : { type: score.type, value: -score.value };
}

/** Parse info ... score cp|mate N ... lines. Returns null for lines without a score. */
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

/** Parse bestmove <uci> (or (none)). Returns undefined for other lines. */
export function parseBestMove(line: string): string | null | undefined {
	if (!line.startsWith('bestmove ')) return undefined;
	const move = line.split(/\s+/)[1];
	return !move || move === '(none)' ? null : move;
}

/** Collect the latest deepest MultiPV lines from a stream of EngineInfo updates. */
export function collectMultiPvLines(infos: EngineInfo[]): EngineLine[] {
	const byIdx = new Map<number, EngineLine>();
	for (const i of infos) {
		if (!i.pv[0]) continue;
		const idx = Math.max(1, i.multipv);
		byIdx.set(idx, {
			multipv: idx,
			move: i.pv[0],
			score: i.score,
			pv: i.pv
		});
	}
	return [...byIdx.entries()].sort((a, b) => a[0] - b[0]).map(([, line]) => line);
}

/** Compact label for the eval bar, e.g. +1.4, -0.3, M3, -M2. */
export function formatScore(score: Score | null): string {
	if (!score) return '0.0';
	if (score.type === 'mate') {
		return (score.value < 0 ? '-M' : 'M') + Math.abs(score.value);
	}
	const pawns = score.value / 100;
	if (Math.abs(pawns) < 0.05) return '0.0';
	return (pawns > 0 ? '+' : '') + pawns.toFixed(1);
}

/** Share of the eval bar belonging to White / Red, in 0..1. */
export function evalShare(score: Score | null): number {
	if (!score) return 0.5;
	if (score.type === 'mate') return score.value > 0 ? 1 : 0;
	const clamped = Math.max(-1000, Math.min(1000, score.value));
	return 0.5 + 0.45 * Math.tanh(clamped / 350);
}

/** Convert a score into a bounded centipawn value for comparisons. */
export function scoreToCp(score: Score | null): number {
	if (!score) return 0;
	if (score.type === 'mate') return score.value > 0 ? 10000 : -10000;
	return score.value;
}
