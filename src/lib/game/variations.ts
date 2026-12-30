import type { GameType } from '#lib/types.js';
import { createGame } from './index.js';
import type { GameAdapter, PlayedMove } from './types.js';

/** An alternate move sequence branched from a past main-line ply. */
export interface VariationBranch {
	id: string;
	/** Main-line ply count BEFORE the first move of this variation (0..mainMoves.length). */
	parentPly: number;
	moves: PlayedMove[];
}

export interface PvStep {
	uci: string;
	from: string;
	to: string;
	label: string;
	side: PlayedMove['side'];
}

/** Build a fresh GameAdapter replayed to a main-line ply, optionally stepping into a variation. */
export function replayToPly(
	gameType: GameType,
	mainMoves: readonly PlayedMove[],
	ply: number,
	branch?: VariationBranch | null,
	branchStep = 0,
	setup?: unknown
): GameAdapter {
	const g = createGame(gameType, undefined, setup);
	const limit = branch
		? Math.min(branch.parentPly, mainMoves.length)
		: Math.min(ply, mainMoves.length);
	for (let i = 0; i < limit; i++) {
		g.play(mainMoves[i].uci);
	}
	if (branch && branchStep > 0) {
		const steps = Math.min(branchStep, branch.moves.length);
		for (let i = 0; i < steps; i++) {
			g.play(branch.moves[i].uci);
		}
	}
	return g;
}

/** Replay a UCI PV sequence on top of a base move list to produce readable SAN / Chinese labels. */
export function formatPvFromMoves(
	gameType: GameType,
	baseMoves: readonly PlayedMove[],
	pvUci: readonly string[],
	maxPlies = 6,
	setup?: unknown
): PvStep[] {
	const g = createGame(gameType, undefined, setup);
	for (const m of baseMoves) {
		if (!g.play(m.uci)) break;
	}
	const out: PvStep[] = [];
	const limit = Math.min(pvUci.length, maxPlies);
	for (let i = 0; i < limit; i++) {
		const uci = pvUci[i];
		if (!uci || uci.length < 4) break;
		const played = g.play(uci);
		if (!played) break;
		out.push({
			uci: played.uci,
			from: played.from,
			to: played.to,
			label: played.label,
			side: played.side
		});
	}
	return out;
}

/** Record a move played while inspecting a past position or an active variation branch. */
export function addVariationMove(
	branches: readonly VariationBranch[],
	parentPly: number,
	activeBranchId: string | null,
	branchStep: number,
	played: PlayedMove
): { branches: VariationBranch[]; activeBranchId: string; branchStep: number } {
	if (activeBranchId) {
		const idx = branches.findIndex((b) => b.id === activeBranchId);
		if (idx >= 0) {
			const existing = branches[idx];
			if (branchStep < existing.moves.length && existing.moves[branchStep].uci === played.uci) {
				return { branches: [...branches], activeBranchId, branchStep: branchStep + 1 };
			}
			if (branchStep === existing.moves.length) {
				const updated: VariationBranch = {
					...existing,
					moves: [...existing.moves, played]
				};
				const next = [...branches];
				next[idx] = updated;
				return { branches: next, activeBranchId: updated.id, branchStep: updated.moves.length };
			}
			const id =
				'var-' +
				existing.parentPly +
				'-' +
				Date.now().toString(36) +
				'-' +
				Math.random().toString(36).slice(2, 6);
			const forked: VariationBranch = {
				id,
				parentPly: existing.parentPly,
				moves: [...existing.moves.slice(0, branchStep), played]
			};
			return {
				branches: [...branches, forked],
				activeBranchId: forked.id,
				branchStep: forked.moves.length
			};
		}
	}

	const matching = branches.find(
		(b) => b.parentPly === parentPly && b.moves[0]?.uci === played.uci
	);
	if (matching) {
		return { branches: [...branches], activeBranchId: matching.id, branchStep: 1 };
	}

	const id =
		'var-' +
		parentPly +
		'-' +
		Date.now().toString(36) +
		'-' +
		Math.random().toString(36).slice(2, 6);
	const created: VariationBranch = { id, parentPly, moves: [played] };
	return {
		branches: [...branches, created],
		activeBranchId: created.id,
		branchStep: 1
	};
}

/** Remove a variation branch by id. */
export function removeVariationBranch(
	branches: readonly VariationBranch[],
	id: string
): VariationBranch[] {
	return branches.filter((b) => b.id !== id);
}
