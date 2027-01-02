import { winChance } from '#lib/engine/coach.js';
import { db, type DrillProgress } from '#lib/db.js';
import type { Side } from '#lib/game/types.js';
import type { Game, GameType } from '#lib/types.js';
import { evalCp, type EvalPoint } from './analytics.js';
import type { SkillProfile, WeaknessKey } from './profile.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Kid-friendly Leitner intervals:
 * - Box 0 (new or missed): due immediately
 * - Box 1 (solved once cleanly): review after 1 day
 * - Box 2 (solved twice cleanly -> mastered): review after 7 days
 */
export const MASTERED_BOX = 2;
const BOX_INTERVALS_MS = [0, 1 * DAY_MS, 7 * DAY_MS] as const;

export interface DrillCard {
	/** Same composite key stored in Dexie: `${profileId}:${gameId}:${ply}` */
	id: string;
	gameId: string;
	gameType: GameType;
	ply: number;
	side: Side;
	/** Space-separated moves leading up to the position right before the mistake (`ply - 1`). */
	beforeMoves: string;
	/** Move the kid originally played (UCI / UCCI). */
	playedUci: string;
	/** Engine's recommended move (UCI / UCCI). */
	bestUci: string;
	quality: 'blunder' | 'mistake';
	winDrop: number;
	weaknessKey: WeaknessKey | null;
	setup?: unknown;
	/** Current Leitner box (0..2). */
	box: number;
	/** True when this drill is currently due for review. */
	due: boolean;
	/** True when mastered (`box >= MASTERED_BOX`). */
	mastered: boolean;
	nextDueAt: number;
}

export interface DrillDeck {
	gameType: GameType;
	cards: DrillCard[];
	/** Cards due right now, ordered by weakness priority and win-chance drop. */
	due: DrillCard[];
	/** Recommended daily batch (up to 7 due cards). */
	today: DrillCard[];
	masteredCount: number;
	totalCount: number;
}

export function drillKey(profileId: string, gameId: string, ply: number): string {
	return `${profileId}:${gameId}:${ply}`;
}

function sideForPly(ply: number): Side {
	return ply % 2 === 1 ? 'w' : 'b';
}

function cpForSide(p: Pick<EvalPoint, 'cp' | 'mate'>, side: Side): number {
	const w = evalCp(p);
	return side === 'b' ? -w : w;
}

/** Compute the next Leitner progress state after a practice attempt. */
export function nextDrillProgress(
	profileId: string,
	card: Pick<DrillCard, 'gameId' | 'gameType' | 'ply'>,
	prev: DrillProgress | undefined,
	cleanSolve: boolean,
	now = Date.now()
): DrillProgress {
	const prevBox = prev?.box ?? 0;
	const box = cleanSolve ? Math.min(MASTERED_BOX, prevBox + 1) : 0;
	const streak = cleanSolve ? (prev?.streak ?? 0) + 1 : 0;
	const interval = cleanSolve ? BOX_INTERVALS_MS[box] : 1 * DAY_MS;
	return {
		id: drillKey(profileId, card.gameId, card.ply),
		profileId,
		gameId: card.gameId,
		gameType: card.gameType,
		ply: card.ply,
		box,
		attempts: (prev?.attempts ?? 0) + 1,
		streak,
		nextDueAt: now + interval,
		updatedAt: now
	};
}

/** Persist a drill outcome to Dexie. */
export async function recordDrillOutcome(
	profileId: string,
	card: Pick<DrillCard, 'gameId' | 'gameType' | 'ply'>,
	cleanSolve: boolean,
	now = Date.now()
): Promise<DrillProgress> {
	const id = drillKey(profileId, card.gameId, card.ply);
	const prev = await db.drillProgress.get(id);
	const next = nextDrillProgress(profileId, card, prev, cleanSolve, now);
	await db.drillProgress.put(next);
	return next;
}

const byNewest = (a: Game, b: Game) => Date.parse(b.createdAt) - Date.parse(a.createdAt);

/**
 * Extract all interactive "Fix Your Mistake" drill cards from saved games and pair them
 * with the kid's spaced-repetition progress.
 */
export function buildDrillDeck(
	profileId: string,
	games: readonly Game[],
	profile: SkillProfile,
	progressRows: readonly DrillProgress[],
	now = Date.now(),
	dailyLimit = 7
): DrillDeck {
	if (!profile.supported) {
		return {
			gameType: profile.gameType,
			cards: [],
			due: [],
			today: [],
			masteredCount: 0,
			totalCount: 0
		};
	}

	const progressById = new Map<string, DrillProgress>();
	for (const r of progressRows) progressById.set(r.id, r);

	// Map known weakness examples so drills carry their weakness topic.
	const weaknessByPos = new Map<string, WeaknessKey>();
	for (const w of profile.weaknesses) {
		for (const ex of w.examples) {
			const posKey = `${ex.gameId}:${ex.ply}`;
			if (!weaknessByPos.has(posKey)) weaknessByPos.set(posKey, w.key);
		}
	}

	const scoped = games.filter((g) => g.gameType === profile.gameType).sort(byNewest);
	const cards: DrillCard[] = [];
	const seen = new Set<string>();

	for (const g of scoped) {
		const moves = g.moves.trim().split(/\s+/).filter(Boolean);
		if (!moves.length || !g.evals.length) continue;

		const evalByPly = new Map<number, EvalPoint>();
		for (const e of g.evals) evalByPly.set(e.ply, e);

		for (const ev of g.evals) {
			if (ev.quality !== 'blunder' && ev.quality !== 'mistake') continue;
			if (!ev.bestMove) continue;
			if (ev.ply < 1 || ev.ply > moves.length) continue;

			const mover = sideForPly(ev.ply);
			if (g.mode === 'bot' && mover !== g.playerSide) continue;

			const playedUci = moves[ev.ply - 1];
			if (!playedUci || playedUci.slice(0, 4) === ev.bestMove.slice(0, 4)) continue;

			const id = drillKey(profileId, g.id, ev.ply);
			if (seen.has(id)) continue;
			seen.add(id);

			const before = evalByPly.get(ev.ply - 1) ?? { ply: ev.ply - 1, cp: 0 };
			const winDrop = Math.max(
				0,
				Math.round((winChance(cpForSide(before, mover)) - winChance(cpForSide(ev, mover))) * 10) /
					10
			);

			const prog = progressById.get(id);
			const box = prog?.box ?? 0;
			const nextDueAt = prog?.nextDueAt ?? 0;
			const due = !prog || nextDueAt <= now;
			const mastered = box >= MASTERED_BOX;

			cards.push({
				id,
				gameId: g.id,
				gameType: g.gameType,
				ply: ev.ply,
				side: mover,
				beforeMoves: moves.slice(0, ev.ply - 1).join(' '),
				playedUci,
				bestUci: ev.bestMove,
				quality: ev.quality,
				winDrop,
				weaknessKey: weaknessByPos.get(`${g.id}:${ev.ply}`) ?? null,
				setup: g.setup,
				box,
				due,
				mastered,
				nextDueAt
			});
		}
	}

	// Prioritize blunders & bigger win-chance drops, with tagged weakness items first.
	const rankCard = (c: DrillCard) =>
		(c.quality === 'blunder' ? 100 : 0) + (c.weaknessKey ? 30 : 0) + c.winDrop;

	const due = cards.filter((c) => c.due).sort((a, b) => rankCard(b) - rankCard(a));
	const masteredCount = cards.filter((c) => c.mastered).length;

	return {
		gameType: profile.gameType,
		cards,
		due,
		today: due.slice(0, dailyLimit),
		masteredCount,
		totalCount: cards.length
	};
}

/** Return cards for a specific weakness (due ones first, falling back to any matching drill). */
export function drillsForWeakness(deck: DrillDeck, key: WeaknessKey): DrillCard[] {
	const matching = deck.cards.filter((c) => c.weaknessKey === key);
	const due = matching.filter((c) => c.due);
	return (due.length ? due : matching).slice(0, 7);
}
