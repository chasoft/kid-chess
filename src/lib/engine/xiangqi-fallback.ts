import { Game, moveToUcci, type Move } from '@pikafish-js/rules';
import { getLevel } from './levels.js';
import type {
	Analysis,
	EngineController,
	EngineInfo,
	EngineLine,
	Score,
	StrongAnalyzeOptions
} from './types.js';

const PIECE_VALUE: Record<string, number> = {
	k: 10000,
	r: 900,
	c: 450,
	n: 400,
	b: 200,
	a: 200,
	p: 100
};

/** Simple positional bonus for Red (rank 0 = Red bottom, rank 9 = Black top); mirrored for Black. */
function positionalBonus(type: string, color: 'w' | 'b', file: number, rank: number): number {
	const r = color === 'w' ? rank : 9 - rank;
	const centerDist = Math.abs(file - 4);
	switch (type) {
		case 'p':
			// Crossing the river (r >= 5) is a big upgrade; central soldiers near enemy palace are strong.
			return r >= 5 ? 65 + Math.min(r - 5, 3) * 14 + (4 - centerDist) * 7 : r * 4;
		case 'n':
			// Horses prefer active central squares over the edges.
			return (4 - centerDist) * 9 + (r >= 2 && r <= 7 ? 16 : 0);
		case 'c':
			// Cannons like the central file and active ranks.
			return (file === 4 ? 18 : (4 - centerDist) * 4) + (r >= 2 && r <= 7 ? 10 : 0);
		case 'r':
			// Chariots gain value once developed off the back rank and toward open central files.
			return (r > 0 ? 18 : 0) + (4 - centerDist) * 5;
		case 'a':
		case 'b':
			return centerDist <= 1 ? 10 : 0;
		case 'k':
			return file === 4 && r === 0 ? 12 : 0;
		default:
			return 0;
	}
}

/** Static evaluation in centipawns from the side-to-move's perspective. */
function evaluate(game: Game): number {
	const turn = game.turn;
	let score = 0;
	for (let rank = 0; rank < 10; rank++) {
		const row = game.board[rank];
		for (let file = 0; file < 9; file++) {
			const piece = row[file];
			if (!piece) continue;
			const val =
				(PIECE_VALUE[piece.type] ?? 0) + positionalBonus(piece.type, piece.color, file, rank);
			score += piece.color === turn ? val : -val;
		}
	}
	return score;
}

function moveOrderScore(game: Game, move: Move): number {
	const target = game.board[move.to.rank][move.to.file];
	const mover = game.board[move.from.rank][move.from.file];
	let s = 0;
	if (target) {
		// MVV-LVA capture ordering
		s += 10 * (PIECE_VALUE[target.type] ?? 100) - (PIECE_VALUE[mover?.type ?? 'p'] ?? 100);
	}
	if (mover?.type === 'p') {
		const crossed = mover.color === 'w' ? move.to.rank >= 5 : move.to.rank <= 4;
		if (crossed) s += 30;
	}
	return s;
}

const MATE_SCORE = 20000;

/**
 * Built-in TypeScript alpha-beta + PST Xiangqi engine using @pikafish-js/rules.
 * Used as an automatic fallback when Pikafish WASM cannot boot (e.g. non-isolated HTTP
 * contexts or constrained WebKit/iPadOS memory environments) so Xiangqi never hangs.
 */
export class XiangqiFallbackEngine implements EngineController {
	private depth = 3;
	private skill = 12;
	private cancelled = false;

	init(): Promise<void> {
		return Promise.resolve();
		// Pure JS engine — ready immediately.
	}

	setDifficulty(level: number): Promise<void> {
		const l = getLevel(level);
		this.skill = l.skill;
		// Keep JS search snappy: levels 1-2 -> depth 1-2, levels 3-4 -> depth 2-3, levels 5-6 -> depth 3.
		this.depth = l.level <= 1 ? 1 : l.level <= 3 ? 2 : 3;
		return Promise.resolve();
	}

	private searchNode(
		game: Game,
		depth: number,
		alpha: number,
		beta: number,
		deadline: number,
		ply: number
	): { score: number; pv: string[] } {
		if (this.cancelled || performance.now() >= deadline) {
			return { score: evaluate(game), pv: [] };
		}
		const legal = game.legalMoves();
		if (legal.length === 0) {
			// In Xiangqi, having no legal moves is always a loss (checkmate or stalemate).
			return { score: -MATE_SCORE + ply, pv: [] };
		}
		if (depth <= 0) {
			return { score: evaluate(game), pv: [] };
		}

		legal.sort((a, b) => moveOrderScore(game, b) - moveOrderScore(game, a));

		let bestScore = -Infinity;
		let bestPv: string[] = [];

		for (const move of legal) {
			game.move(move);
			const child = this.searchNode(game, depth - 1, -beta, -alpha, deadline, ply + 1);
			game.undo();
			const score = -child.score;
			if (score > bestScore) {
				bestScore = score;
				bestPv = [moveToUcci(move), ...child.pv];
			}
			if (score > alpha) alpha = score;
			if (alpha >= beta) break;
			if (this.cancelled || performance.now() >= deadline) break;
		}
		return { score: bestScore, pv: bestPv };
	}

	private runSearch(
		fen: string,
		maxDepth: number,
		movetimeMs: number,
		opts?: { onInfo?: (info: EngineInfo) => void; multiPV?: number; strong?: boolean }
	): Analysis {
		this.cancelled = false;
		const game = new Game(fen);
		const legal = game.legalMoves();
		if (legal.length === 0) {
			return { bestMove: null, score: null, pv: [], lines: [] };
		}

		const targetDepth = Math.max(1, Math.min(3, maxDepth));
		const deadline = performance.now() + Math.max(120, movetimeMs);
		const multiPV = Math.max(1, Math.min(opts?.multiPV ?? 1, legal.length));

		legal.sort((a, b) => moveOrderScore(game, b) - moveOrderScore(game, a));

		let scored: { uci: string; score: number; pv: string[] }[] = legal.map((m) => ({
			uci: moveToUcci(m),
			score: 0,
			pv: [moveToUcci(m)]
		}));

		for (let d = 1; d <= targetDepth; d++) {
			const nextScored: { uci: string; score: number; pv: string[] }[] = [];
			let alpha = -Infinity;
			for (const move of legal) {
				const uci = moveToUcci(move);
				game.move(move);
				// For multiPV > 1 we keep full window so top-K lines have accurate scores.
				const child = this.searchNode(
					game,
					d - 1,
					-Infinity,
					multiPV > 1 ? Infinity : -alpha,
					deadline,
					1
				);
				game.undo();
				const sc = -child.score;
				nextScored.push({ uci, score: sc, pv: [uci, ...child.pv] });
				if (multiPV === 1 && sc > alpha) alpha = sc;
				if (this.cancelled || performance.now() >= deadline) break;
			}
			if (nextScored.length > 0) {
				nextScored.sort((a, b) => b.score - a.score);
				scored = nextScored;
				// Re-order root moves for next iteration
				const byUci = new Map(legal.map((m) => [moveToUcci(m), m]));
				legal.length = 0;
				for (const item of scored) {
					const m = byUci.get(item.uci);
					if (m) legal.push(m);
				}
				for (let i = 0; i < Math.min(multiPV, scored.length); i++) {
					const entry = scored[i];
					opts?.onInfo?.({
						depth: d,
						multipv: i + 1,
						score: toScore(entry.score),
						pv: entry.pv
					});
				}
			}
			if (this.cancelled || performance.now() >= deadline) break;
		}

		// Slight controlled variety at lower skill levels when not in strong coach mode
		let pickIdx = 0;
		if (!opts?.strong && this.skill <= 3 && scored.length > 1 && Math.random() < 0.25) {
			pickIdx = Math.min(
				scored.length - 1,
				1 + Math.floor(Math.random() * Math.min(2, scored.length - 1))
			);
		}

		const top = scored[pickIdx] ?? scored[0];
		const lines: EngineLine[] = scored.slice(0, multiPV).map((item, idx) => ({
			multipv: idx + 1,
			move: item.uci,
			score: toScore(item.score),
			pv: item.pv
		}));

		return {
			bestMove: top.uci,
			score: toScore(top.score),
			pv: top.pv,
			lines
		};
	}

	bestMove(
		fen: string,
		movetimeMs = 500,
		onInfo?: (info: EngineInfo) => void
	): Promise<string | null> {
		const a = this.runSearch(fen, this.depth, movetimeMs, { onInfo });
		return Promise.resolve(a.bestMove);
	}

	analyze(
		fen: string,
		depth: number,
		onInfo?: (info: EngineInfo) => void,
		multiPV = 1
	): Promise<Analysis> {
		return Promise.resolve(this.runSearch(fen, Math.min(depth, 3), 450, { onInfo, multiPV }));
	}

	analyzeStrong(fen: string, opts: StrongAnalyzeOptions = {}): Promise<Analysis> {
		return Promise.resolve(
			this.runSearch(fen, Math.min(opts.depth ?? 3, 3), opts.movetimeMs ?? 600, {
				onInfo: opts.onInfo,
				multiPV: opts.multiPV ?? 1,
				strong: true
			})
		);
	}

	stop(): void {
		this.cancelled = true;
	}

	terminate(): void {
		this.cancelled = true;
	}
}

function toScore(cp: number): Score {
	if (Math.abs(cp) >= MATE_SCORE - 50) {
		const plies = Math.max(1, MATE_SCORE - Math.abs(cp));
		const moves = Math.max(1, Math.ceil(plies / 2));
		return { type: 'mate', value: cp > 0 ? moves : -moves };
	}
	return { type: 'cp', value: Math.round(cp) };
}
