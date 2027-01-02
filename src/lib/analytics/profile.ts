import { Chess } from 'chessops/chess';
import { attacks } from 'chessops/attacks';
import { parseUci } from 'chessops/util';
import type { Role } from 'chessops/types';
import { winChance } from '#lib/engine/coach.js';
import { createGame } from '#lib/game/index.js';
import type { Side } from '#lib/game/types.js';
import type { ShelfId } from '#lib/library/model.js';
import type { Game, GameType } from '#lib/types.js';
import { evalCp, type EvalPoint } from './analytics.js';
import { detectOpening, type OpeningInfo } from './openings.js';

export type GamePhase = 'opening' | 'middle' | 'endgame';

export type AxisKey = 'opening' | 'middle' | 'endgame' | 'tactics' | 'conversion' | 'consistency';

export interface AxisScore {
	key: AxisKey;
	/** 0..100 score, or null if not enough data for this axis yet. */
	score: number | null;
}

export interface PhaseStats {
	phase: GamePhase;
	moves: number;
	accuracy: number | null;
	blunders: number;
	mistakes: number;
}

export type StrengthKind = 'phase' | 'opening' | 'conversion' | 'consistency';

export interface StrengthItem {
	id: string;
	kind: StrengthKind;
	phase?: GamePhase;
	opening?: OpeningInfo;
	side?: Side;
	/** Main metric value (percentage 0..100). */
	score: number;
	/** Context counts for the subtitle. */
	moves?: number;
	wins?: number;
	draws?: number;
	losses?: number;
	games?: number;
}

export type WeaknessKey =
	| 'missedMate'
	| 'hangingPiece'
	| 'backRank'
	| 'rookEndgame'
	| 'pawnEndgame'
	| 'endgameSlip'
	| 'missedTactic'
	| 'kingSafety'
	| 'openingSlip'
	| 'conversionSlip';

export interface MistakeExample {
	gameId: string;
	ply: number;
	/** Win-chance % lost on this move. */
	winDrop: number;
	quality: 'blunder' | 'mistake';
	bestMove?: string;
}

export interface WeaknessItem {
	key: WeaknessKey;
	count: number;
	/** Average win-chance % lost per occurrence (rounded to 1 decimal). */
	avgWinDrop: number;
	/** Recommended Library shelf for study/missions. */
	shelf: ShelfId;
	/** Most recent examples to jump directly into Replay or drills. */
	examples: MistakeExample[];
}

export interface SkillProfile {
	gameType: GameType;
	/** False for variants that do not record move-by-move evaluations (jieqi, gomoku, shogi, backgammon). */
	supported: boolean;
	totalGames: number;
	analyzedGames: number;
	judgedMoves: number;
	blunders: number;
	mistakes: number;
	bestMoves: number;
	avgAccuracy: number | null;
	/** Advantage conversion: winning when reaching >= +3.0 pawns (300 cp). */
	winningGames: number;
	convertedWins: number;
	conversionRate: number | null;
	/** Recent reviewable mistakes with a recorded engine bestMove (feeds drills). */
	reviewQueue: MistakeExample[];
	totalMistakeDrills: number;
	axes: AxisScore[];
	phases: Record<GamePhase, PhaseStats>;
	strengths: StrengthItem[];
	weaknesses: WeaknessItem[];
}

const UNSUPPORTED_GAMES = new Set<GameType>(['jieqi', 'gomoku', 'shogi', 'backgammon']);
const WINNING_CP = 300;
const CHESS_VALUE: Record<Role, number> = {
	pawn: 1,
	knight: 3,
	bishop: 3,
	rook: 5,
	queen: 9,
	king: 0
};
const XIANGQI_VALUE: Record<string, number> = {
	r: 9,
	c: 4.5,
	n: 4
};

function sideForPly(ply: number): Side {
	return ply % 2 === 1 ? 'w' : 'b';
}

function cpForSide(p: Pick<EvalPoint, 'cp' | 'mate'>, side: Side): number {
	const w = evalCp(p);
	return side === 'b' ? -w : w;
}

function chessNonKingPawnWeight(pos: Chess): number {
	let total = 0;
	for (const [, piece] of pos.board) {
		if (piece.role !== 'king' && piece.role !== 'pawn') total += CHESS_VALUE[piece.role];
	}
	return total;
}

function chessPhase(pos: Chess, ply: number): GamePhase {
	if (chessNonKingPawnWeight(pos) <= 22) return 'endgame';
	if (ply <= 20) return 'opening';
	return 'middle';
}

function chessEndgameKind(pos: Chess): 'rook' | 'pawn' | 'other' | null {
	if (chessNonKingPawnWeight(pos) > 22) return null;
	let rooks = 0;
	let otherMajorMinor = 0;
	for (const [, piece] of pos.board) {
		if (piece.role === 'rook') rooks++;
		else if (piece.role !== 'king' && piece.role !== 'pawn') otherMajorMinor++;
	}
	if (rooks > 0 && otherMajorMinor === 0) return 'rook';
	if (rooks === 0 && otherMajorMinor === 0) return 'pawn';
	return 'other';
}

/**
 * True if after the move, a piece belonging to `mover` (not a king, worth >= 3 or the moved piece)
 * is attacked by the opponent and either undefended or attacked by a strictly cheaper piece.
 */
function hasHangingPiece(posAfter: Chess, movedTo: number): boolean {
	const opponent = posAfter.turn; // side to move after the blunder
	const mover = opponent === 'white' ? 'black' : 'white';
	const occ = posAfter.board.occupied;
	const ownPieces = posAfter.board[mover];

	const attackerMinValue = (sq: number, byColor: 'white' | 'black'): number | null => {
		let minVal: number | null = null;
		const attackers = posAfter.board[byColor];
		for (const from of attackers) {
			const p = posAfter.board.get(from);
			if (!p) continue;
			const atk = attacks(p, from, occ);
			if (atk.has(sq)) {
				const v = p.role === 'king' ? 10 : CHESS_VALUE[p.role];
				if (minVal === null || v < minVal) minVal = v;
			}
		}
		return minVal;
	};

	const isDefended = (sq: number): boolean => attackerMinValue(sq, mover) !== null;

	// Check the moved piece first, then any other minor/major piece left hanging.
	for (const sq of ownPieces) {
		const piece = posAfter.board.get(sq);
		if (!piece || piece.role === 'king') continue;
		const val = CHESS_VALUE[piece.role];
		if (sq !== movedTo && val < 3) continue;
		const minAtk = attackerMinValue(sq, opponent);
		if (minAtk === null) continue;
		if (minAtk < val || (!isDefended(sq) && (val >= 3 || sq === movedTo))) {
			return true;
		}
	}
	return false;
}

/**
 * True when the mover's king is on the back rank with pawns blocking escape
 * and opponent still has a Rook or Queen (or mate threat appears).
 */
function isBackRankVulnerable(posAfter: Chess, mover: Side, afterPoint: EvalPoint): boolean {
	const moverColor = mover === 'w' ? 'white' : 'black';
	const oppColor = mover === 'w' ? 'black' : 'white';
	const kingSq = posAfter.board.kingOf(moverColor);
	if (kingSq === undefined) return false;
	const kingRank = kingSq >> 3;
	const backRank = mover === 'w' ? 0 : 7;
	if (kingRank !== backRank) return false;

	// Opponent must have a heavy piece (rook or queen) to threaten back-rank mate.
	const hasHeavy = posAfter.board[oppColor]
		.intersect(posAfter.board.rook.union(posAfter.board.queen))
		.nonEmpty();
	if (!hasHeavy) return false;

	// Check if squares directly in front of the king are blocked by own pawns.
	const frontRank = mover === 'w' ? 1 : 6;
	const kingFile = kingSq & 7;
	let frontTotal = 0;
	let blockedByOwnPawns = 0;
	for (let df = -1; df <= 1; df++) {
		const f = kingFile + df;
		if (f < 0 || f > 7) continue;
		frontTotal++;
		const sq = (frontRank << 3) | f;
		const p = posAfter.board.get(sq);
		if (p && p.color === moverColor && p.role === 'pawn') blockedByOwnPawns++;
	}
	if (frontTotal > 0 && blockedByOwnPawns < frontTotal - 1) return false;

	// Confirm the blunder actually created a mate threat or severe drop against this king.
	const afterMoverMate =
		afterPoint.mate !== undefined
			? mover === 'b'
				? -afterPoint.mate
				: afterPoint.mate
			: undefined;
	return (afterMoverMate !== undefined && afterMoverMate < 0) || blockedByOwnPawns === frontTotal;
}

function isKingUncastledCenter(pos: Chess, mover: Side, ply: number): boolean {
	if (ply < 14) return false;
	const moverColor = mover === 'w' ? 'white' : 'black';
	const oppColor = mover === 'w' ? 'black' : 'white';
	const kingSq = pos.board.kingOf(moverColor);
	if (kingSq === undefined) return false;
	const homeSq = mover === 'w' ? 4 : 60; // e1 or e8
	if (kingSq !== homeSq) return false;
	// Only relevant while opponent still has queens or rooks to attack the center.
	return pos.board[oppColor].intersect(pos.board.queen.union(pos.board.rook)).nonEmpty();
}

function genericPhase(
	gameType: GameType,
	pieces: readonly { role: string }[],
	ply: number,
	totalPlies: number
): GamePhase {
	if (gameType === 'xiangqi') {
		let attackWeight = 0;
		for (const p of pieces) attackWeight += XIANGQI_VALUE[p.role] ?? 0;
		if (attackWeight <= 26) return 'endgame';
		if (ply <= 20) return 'opening';
		return 'middle';
	}
	if (gameType === 'checkers') {
		if (pieces.length <= 8) return 'endgame';
		if (ply <= 12) return 'opening';
		return 'middle';
	}
	// Go or fallback: split cleanly by game length.
	const openCut = Math.min(16, Math.max(6, Math.floor(totalPlies * 0.25)));
	const endCut = Math.max(openCut + 2, Math.floor(totalPlies * 0.7));
	if (ply <= openCut) return 'opening';
	if (ply >= endCut && totalPlies >= 16) return 'endgame';
	return 'middle';
}

const WEAKNESS_SHELF: Record<WeaknessKey, ShelfId> = {
	missedMate: 'middle',
	hangingPiece: 'middle',
	backRank: 'endgame',
	rookEndgame: 'endgame',
	pawnEndgame: 'endgame',
	endgameSlip: 'endgame',
	missedTactic: 'middle',
	kingSafety: 'opening',
	openingSlip: 'opening',
	conversionSlip: 'endgame'
};

interface WeaknessAcc {
	count: number;
	totalWinDrop: number;
	examples: MistakeExample[];
}

interface PhaseAcc {
	moves: number;
	accSum: number;
	accCount: number;
	blunders: number;
	mistakes: number;
}

interface OpeningAcc {
	info: OpeningInfo;
	side: Side;
	wins: number;
	draws: number;
	losses: number;
}

const emptyPhase = (): PhaseAcc => ({
	moves: 0,
	accSum: 0,
	accCount: 0,
	blunders: 0,
	mistakes: 0
});

const byNewest = (a: Game, b: Game) => Date.parse(b.createdAt) - Date.parse(a.createdAt);

/**
 * Build a full Strengths & Weaknesses skill profile for a single game type.
 * Runs completely offline from saved games and their engine evaluations.
 */
export function buildSkillProfile(games: readonly Game[], gameType: GameType): SkillProfile {
	const scoped = games.filter((g) => g.gameType === gameType).sort(byNewest);

	const emptyPhases: Record<GamePhase, PhaseStats> = {
		opening: { phase: 'opening', moves: 0, accuracy: null, blunders: 0, mistakes: 0 },
		middle: { phase: 'middle', moves: 0, accuracy: null, blunders: 0, mistakes: 0 },
		endgame: { phase: 'endgame', moves: 0, accuracy: null, blunders: 0, mistakes: 0 }
	};

	const emptyAxes: AxisScore[] = [
		{ key: 'opening', score: null },
		{ key: 'middle', score: null },
		{ key: 'endgame', score: null },
		{ key: 'tactics', score: null },
		{ key: 'conversion', score: null },
		{ key: 'consistency', score: null }
	];

	if (UNSUPPORTED_GAMES.has(gameType)) {
		return {
			gameType,
			supported: false,
			totalGames: scoped.length,
			analyzedGames: 0,
			judgedMoves: 0,
			blunders: 0,
			mistakes: 0,
			bestMoves: 0,
			avgAccuracy: null,
			winningGames: 0,
			convertedWins: 0,
			conversionRate: null,
			reviewQueue: [],
			totalMistakeDrills: 0,
			axes: emptyAxes,
			phases: emptyPhases,
			strengths: [],
			weaknesses: []
		};
	}

	let analyzedGames = 0;
	let judgedMoves = 0;
	let blunders = 0;
	let mistakes = 0;
	let bestMoves = 0;
	let moveAccSum = 0;
	let moveAccCount = 0;
	let tacticalAccSum = 0;
	let tacticalAccCount = 0;
	let winningGames = 0;
	let convertedWins = 0;

	const phaseAcc: Record<GamePhase, PhaseAcc> = {
		opening: emptyPhase(),
		middle: emptyPhase(),
		endgame: emptyPhase()
	};
	const openingMap = new Map<string, OpeningAcc>();
	const weaknessMap = new Map<WeaknessKey, WeaknessAcc>();
	const allDrills: MistakeExample[] = [];

	const addWeakness = (key: WeaknessKey, example: MistakeExample) => {
		let acc = weaknessMap.get(key);
		if (!acc) {
			acc = { count: 0, totalWinDrop: 0, examples: [] };
			weaknessMap.set(key, acc);
		}
		acc.count++;
		acc.totalWinDrop += example.winDrop;
		if (acc.examples.length < 5) acc.examples.push(example);
	};

	for (const g of scoped) {
		const moves = g.moves.trim().split(/\s+/).filter(Boolean);
		const evalByPly = new Map<number, EvalPoint>();
		for (const e of g.evals) evalByPly.set(e.ply, e);

		const judgedPoints = g.evals.filter((e) => !!e.quality);
		const hasAnalysis = judgedPoints.length > 0 || typeof g.accuracy === 'number';
		if (hasAnalysis) analyzedGames++;

		// Opening W/D/L record (independent of whether every ply was analyzed).
		const opening = detectOpening(gameType, g.moves);
		if (opening) {
			const k = `${opening.code}:${opening.en}:${g.playerSide}`;
			let o = openingMap.get(k);
			if (!o) {
				o = { info: opening, side: g.playerSide, wins: 0, draws: 0, losses: 0 };
				openingMap.set(k, o);
			}
			if (g.result === 'win') o.wins++;
			else if (g.result === 'draw') o.draws++;
			else o.losses++;
		}

		// Advantage conversion check from the player's POV.
		let peakAdvantagePly: number | null = null;
		let peakAdvantageCp = 0;
		for (const e of g.evals) {
			const cp = cpForSide(e, g.playerSide);
			if (cp >= WINNING_CP && cp > peakAdvantageCp) {
				peakAdvantageCp = cp;
				peakAdvantagePly = e.ply;
			}
		}
		if (peakAdvantagePly !== null) {
			winningGames++;
			if (g.result === 'win') {
				convertedWins++;
			} else {
				// Find the biggest blunder after reaching the winning advantage for quick replay.
				let slipPly = peakAdvantagePly;
				let slipDrop = 25;
				let slipBest: string | undefined;
				for (const e of g.evals) {
					if (e.ply <= peakAdvantagePly || !e.quality) continue;
					if (g.mode === 'bot' && sideForPly(e.ply) !== g.playerSide) continue;
					const before = evalByPly.get(e.ply - 1);
					if (!before) continue;
					const drop = Math.max(
						0,
						winChance(cpForSide(before, g.playerSide)) - winChance(cpForSide(e, g.playerSide))
					);
					if (drop > slipDrop) {
						slipDrop = drop;
						slipPly = e.ply;
						slipBest = e.bestMove;
					}
				}
				addWeakness('conversionSlip', {
					gameId: g.id,
					ply: slipPly,
					winDrop: Math.round(slipDrop * 10) / 10,
					quality: 'blunder',
					bestMove: slipBest
				});
			}
		}

		if (!judgedPoints.length) continue;

		// Replay game positions to classify phases and tactical motifs.
		if (gameType === 'chess') {
			const pos = Chess.default();
			for (let i = 0; i < moves.length; i++) {
				const ply = i + 1;
				const mover = sideForPly(ply);
				const uci = moves[i];
				const parsed = parseUci(uci);
				if (!parsed || !('from' in parsed) || !pos.isLegal(parsed)) break;

				const phase = chessPhase(pos, ply);
				const egKind = chessEndgameKind(pos);
				const uncastledCenter = isKingUncastledCenter(pos, mover, ply);
				const playedCapture =
					pos.board.has(parsed.to) ||
					(pos.board.get(parsed.from)?.role === 'pawn' && (parsed.from & 7) !== (parsed.to & 7));

				// Check if bestMove was a capture or check (tactical indicator).
				const ev = evalByPly.get(ply);
				let bestIsTactical = false;
				if (ev?.bestMove) {
					const bestParsed = parseUci(ev.bestMove);
					if (bestParsed && 'from' in bestParsed && pos.isLegal(bestParsed)) {
						const bestCap = pos.board.has(bestParsed.to);
						const probe = pos.clone();
						probe.play(bestParsed);
						bestIsTactical = bestCap || probe.isCheck();
					}
				}

				pos.play(parsed);
				const playedCheck = pos.isCheck();

				if (!ev?.quality) continue;
				if (g.mode === 'bot' && mover !== g.playerSide) continue;

				judgedMoves++;
				if (ev.quality === 'blunder') blunders++;
				else if (ev.quality === 'mistake') mistakes++;
				else if (ev.quality === 'best') bestMoves++;

				const pAcc = phaseAcc[phase];
				pAcc.moves++;
				if (ev.quality === 'blunder') pAcc.blunders++;
				else if (ev.quality === 'mistake') pAcc.mistakes++;
				if (typeof ev.accuracy === 'number') {
					pAcc.accSum += ev.accuracy;
					pAcc.accCount++;
					moveAccSum += ev.accuracy;
					moveAccCount++;
				}

				const before = evalByPly.get(ply - 1) ?? { ply: ply - 1, cp: 0 };
				const beforeCp = cpForSide(before, mover);
				const afterCp = cpForSide(ev, mover);
				const winDrop = Math.max(0, winChance(beforeCp) - winChance(afterCp));
				const beforeMate =
					before.mate !== undefined ? (mover === 'b' ? -before.mate : before.mate) : undefined;
				const afterMate = ev.mate !== undefined ? (mover === 'b' ? -ev.mate : ev.mate) : undefined;

				const isTacticalTurn =
					playedCapture ||
					playedCheck ||
					bestIsTactical ||
					beforeMate !== undefined ||
					afterMate !== undefined ||
					winDrop >= 12;

				if (isTacticalTurn && typeof ev.accuracy === 'number') {
					tacticalAccSum += ev.accuracy;
					tacticalAccCount++;
				}

				if (ev.quality === 'blunder' || ev.quality === 'mistake') {
					const example: MistakeExample = {
						gameId: g.id,
						ply,
						winDrop: Math.round(winDrop * 10) / 10,
						quality: ev.quality,
						bestMove: ev.bestMove
					};
					if (ev.bestMove) allDrills.push(example);

					// Classify into kid-relevant Chess weakness motifs.
					let tagged = false;
					if (
						beforeMate !== undefined &&
						beforeMate > 0 &&
						!(afterMate !== undefined && afterMate > 0)
					) {
						addWeakness('missedMate', example);
						tagged = true;
					}
					if (isBackRankVulnerable(pos, mover, ev)) {
						addWeakness('backRank', example);
						tagged = true;
					}
					if (hasHangingPiece(pos, parsed.to)) {
						addWeakness('hangingPiece', example);
						tagged = true;
					}
					if (egKind === 'rook') {
						addWeakness('rookEndgame', example);
						tagged = true;
					} else if (egKind === 'pawn') {
						addWeakness('pawnEndgame', example);
						tagged = true;
					} else if (phase === 'endgame') {
						addWeakness('endgameSlip', example);
						tagged = true;
					}
					if (uncastledCenter && phase !== 'endgame') {
						addWeakness('kingSafety', example);
						tagged = true;
					}
					if (!tagged && (bestIsTactical || (phase === 'middle' && winDrop >= 12))) {
						addWeakness('missedTactic', example);
						tagged = true;
					}
					if (!tagged && phase === 'opening') {
						addWeakness('openingSlip', example);
					}
				}
			}
		} else {
			// Xiangqi, Checkers, Go: use the generic GameAdapter replay (still 100% engine-free).
			const sim = createGame(gameType, undefined, g.setup);
			for (let i = 0; i < moves.length; i++) {
				const ply = i + 1;
				const mover = sideForPly(ply);
				const phase = genericPhase(gameType, sim.pieces(), ply, moves.length);
				const played = sim.play(moves[i]);
				if (!played) break;

				const ev = evalByPly.get(ply);
				if (!ev?.quality) continue;
				if (g.mode === 'bot' && mover !== g.playerSide) continue;

				judgedMoves++;
				if (ev.quality === 'blunder') blunders++;
				else if (ev.quality === 'mistake') mistakes++;
				else if (ev.quality === 'best') bestMoves++;

				const pAcc = phaseAcc[phase];
				pAcc.moves++;
				if (ev.quality === 'blunder') pAcc.blunders++;
				else if (ev.quality === 'mistake') pAcc.mistakes++;
				if (typeof ev.accuracy === 'number') {
					pAcc.accSum += ev.accuracy;
					pAcc.accCount++;
					moveAccSum += ev.accuracy;
					moveAccCount++;
				}

				const before = evalByPly.get(ply - 1) ?? { ply: ply - 1, cp: 0 };
				const beforeCp = cpForSide(before, mover);
				const afterCp = cpForSide(ev, mover);
				const winDrop = Math.max(0, winChance(beforeCp) - winChance(afterCp));
				const beforeMate =
					before.mate !== undefined ? (mover === 'b' ? -before.mate : before.mate) : undefined;
				const afterMate = ev.mate !== undefined ? (mover === 'b' ? -ev.mate : ev.mate) : undefined;

				const isTacticalTurn =
					!!played.captured ||
					played.check ||
					beforeMate !== undefined ||
					afterMate !== undefined ||
					winDrop >= 12;

				if (isTacticalTurn && typeof ev.accuracy === 'number') {
					tacticalAccSum += ev.accuracy;
					tacticalAccCount++;
				}

				if (ev.quality === 'blunder' || ev.quality === 'mistake') {
					const example: MistakeExample = {
						gameId: g.id,
						ply,
						winDrop: Math.round(winDrop * 10) / 10,
						quality: ev.quality,
						bestMove: ev.bestMove
					};
					if (ev.bestMove) allDrills.push(example);

					if (
						beforeMate !== undefined &&
						beforeMate > 0 &&
						!(afterMate !== undefined && afterMate > 0)
					) {
						addWeakness('missedMate', example);
					} else if (phase === 'endgame') {
						addWeakness('endgameSlip', example);
					} else if (phase === 'opening') {
						addWeakness('openingSlip', example);
					} else {
						addWeakness('missedTactic', example);
					}
				}
			}
		}
	}

	const round1 = (v: number) => Math.round(v * 10) / 10;
	const roundInt = (v: number) => Math.round(Math.max(0, Math.min(100, v)));

	const avgAccuracy =
		moveAccCount > 0
			? round1(moveAccSum / moveAccCount)
			: (() => {
					const scored = scoped.filter((g) => typeof g.accuracy === 'number');
					if (!scored.length) return null;
					return round1(scored.reduce((s, g) => s + (g.accuracy ?? 0), 0) / scored.length);
				})();

	const conversionRate = winningGames > 0 ? roundInt((convertedWins / winningGames) * 100) : null;

	const consistencyScore =
		judgedMoves > 0
			? roundInt(100 - (blunders / judgedMoves) * 260 - (mistakes / judgedMoves) * 95)
			: null;

	const phases: Record<GamePhase, PhaseStats> = {
		opening: {
			phase: 'opening',
			moves: phaseAcc.opening.moves,
			accuracy:
				phaseAcc.opening.accCount > 0
					? round1(phaseAcc.opening.accSum / phaseAcc.opening.accCount)
					: null,
			blunders: phaseAcc.opening.blunders,
			mistakes: phaseAcc.opening.mistakes
		},
		middle: {
			phase: 'middle',
			moves: phaseAcc.middle.moves,
			accuracy:
				phaseAcc.middle.accCount > 0
					? round1(phaseAcc.middle.accSum / phaseAcc.middle.accCount)
					: null,
			blunders: phaseAcc.middle.blunders,
			mistakes: phaseAcc.middle.mistakes
		},
		endgame: {
			phase: 'endgame',
			moves: phaseAcc.endgame.moves,
			accuracy:
				phaseAcc.endgame.accCount > 0
					? round1(phaseAcc.endgame.accSum / phaseAcc.endgame.accCount)
					: null,
			blunders: phaseAcc.endgame.blunders,
			mistakes: phaseAcc.endgame.mistakes
		}
	};

	const tacticsScore = tacticalAccCount > 0 ? roundInt(tacticalAccSum / tacticalAccCount) : null;

	const axes: AxisScore[] = [
		{
			key: 'opening',
			score: phases.opening.accuracy !== null ? roundInt(phases.opening.accuracy) : null
		},
		{
			key: 'middle',
			score: phases.middle.accuracy !== null ? roundInt(phases.middle.accuracy) : null
		},
		{
			key: 'endgame',
			score: phases.endgame.accuracy !== null ? roundInt(phases.endgame.accuracy) : null
		},
		{ key: 'tactics', score: tacticsScore },
		{ key: 'conversion', score: conversionRate },
		{ key: 'consistency', score: consistencyScore }
	];

	// Build Top 3 Strengths (best phase, best openings by side, conversion/consistency).
	const strengthCandidates: { rank: number; item: StrengthItem }[] = [];

	const bestPhase = (['opening', 'middle', 'endgame'] as const)
		.map((k) => phases[k])
		.filter((p) => p.accuracy !== null && p.moves >= 4)
		.sort((a, b) => (b.accuracy ?? 0) - (a.accuracy ?? 0))[0];

	if (bestPhase && bestPhase.accuracy !== null && bestPhase.accuracy >= 65) {
		strengthCandidates.push({
			rank: bestPhase.accuracy + 5,
			item: {
				id: `phase-${bestPhase.phase}`,
				kind: 'phase',
				phase: bestPhase.phase,
				score: bestPhase.accuracy,
				moves: bestPhase.moves
			}
		});
	}

	for (const o of openingMap.values()) {
		const total = o.wins + o.draws + o.losses;
		if (total < 2) continue;
		const pct = roundInt(((o.wins + o.draws * 0.5) / total) * 100);
		if (pct < 55) continue;
		strengthCandidates.push({
			rank: pct + Math.min(total, 10),
			item: {
				id: `opening-${o.info.code}-${o.side}`,
				kind: 'opening',
				opening: o.info,
				side: o.side,
				score: pct,
				wins: o.wins,
				draws: o.draws,
				losses: o.losses,
				games: total
			}
		});
	}

	if (conversionRate !== null && winningGames >= 2 && conversionRate >= 70) {
		strengthCandidates.push({
			rank: conversionRate,
			item: {
				id: 'conversion',
				kind: 'conversion',
				score: conversionRate,
				wins: convertedWins,
				games: winningGames
			}
		});
	}

	if (consistencyScore !== null && judgedMoves >= 10 && consistencyScore >= 75) {
		strengthCandidates.push({
			rank: consistencyScore - 2,
			item: {
				id: 'consistency',
				kind: 'consistency',
				score: consistencyScore,
				moves: judgedMoves
			}
		});
	}

	const strengths = strengthCandidates
		.sort((a, b) => b.rank - a.rank)
		.slice(0, 3)
		.map((x) => x.item);

	// Prefer specific tactical/endgame motifs over generic conversion slips on ties.
	const WEAKNESS_PRIORITY: Record<WeaknessKey, number> = {
		missedMate: 10,
		backRank: 9,
		hangingPiece: 8,
		rookEndgame: 7,
		pawnEndgame: 7,
		missedTactic: 6,
		kingSafety: 5,
		endgameSlip: 4,
		openingSlip: 3,
		conversionSlip: 1
	};

	// Build Top 3 Weaknesses ranked by total win-chance impact (count * avgWinDrop).
	const weaknesses: WeaknessItem[] = [...weaknessMap.entries()]
		.map(([key, acc]) => ({
			key,
			count: acc.count,
			avgWinDrop: round1(acc.totalWinDrop / acc.count),
			shelf: WEAKNESS_SHELF[key],
			examples: acc.examples,
			impact: acc.totalWinDrop
		}))
		.sort(
			(a, b) =>
				b.impact - a.impact ||
				b.count - a.count ||
				WEAKNESS_PRIORITY[b.key] - WEAKNESS_PRIORITY[a.key]
		)
		.slice(0, 3)
		.map((w): WeaknessItem => ({
			key: w.key,
			count: w.count,
			avgWinDrop: w.avgWinDrop,
			shelf: w.shelf,
			examples: w.examples
		}));

	// Daily mistake review queue: prioritize biggest blunders from recent games.
	const reviewQueue = [...allDrills]
		.sort((a, b) => {
			if (a.quality !== b.quality) return a.quality === 'blunder' ? -1 : 1;
			return b.winDrop - a.winDrop;
		})
		.slice(0, 7);

	return {
		gameType,
		supported: true,
		totalGames: scoped.length,
		analyzedGames,
		judgedMoves,
		blunders,
		mistakes,
		bestMoves,
		avgAccuracy,
		winningGames,
		convertedWins,
		conversionRate,
		reviewQueue,
		totalMistakeDrills: allDrills.length,
		axes,
		phases,
		strengths,
		weaknesses
	};
}
