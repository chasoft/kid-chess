import type { BookEntry, ShelfId } from '#lib/library/model.js';
import type { GameRecord } from '#lib/library/records.js';
import type { GameType } from '#lib/types.js';
import type { DrillDeck } from './drills.js';
import type { SkillProfile, WeaknessItem, WeaknessKey } from './profile.js';

export type MissionKind = 'drill' | 'library' | 'play';

export interface LibraryRecommendation {
	book: BookEntry;
	/** True when the book explicitly declared this weakness topic. */
	exactTopic: boolean;
	viewedCount: number;
}

export interface Mission {
	id: string;
	kind: MissionKind;
	/** Primary weakness this mission helps improve, if any. */
	weaknessKey: WeaknessKey | null;
	/** For `drill`: number of drills due today. */
	drillCount?: number;
	/** For `library`: matched book (if catalog has one) and fallback shelf. */
	book?: BookEntry;
	shelf?: ShelfId;
	viewedCount?: number;
	/** For `play`: suggested Beat Dad level to try next. */
	level?: number;
	/** True when today's goal for this mission is already complete. */
	done: boolean;
}

/**
 * Find the best Library book or puzzle pack for a weakness.
 * Priority: exact `topics` match > matching `shelf`; puzzles before general books; unread before read.
 */
export function recommendBookForWeakness(
	weakness: Pick<WeaknessItem, 'key' | 'shelf'>,
	gameType: GameType,
	catalog: readonly BookEntry[],
	records: readonly GameRecord[] = []
): LibraryRecommendation | null {
	const candidates = catalog.filter((b) => b.game === gameType);
	if (!candidates.length) return null;

	const viewedByBook = new Map<string, number>();
	for (const r of records) {
		if (r.game === gameType && r.viewCount > 0) {
			viewedByBook.set(r.bookId, (viewedByBook.get(r.bookId) ?? 0) + 1);
		}
	}

	const scored = candidates
		.map((book) => {
			const exactTopic = !!book.topics?.includes(weakness.key);
			const shelfMatch = book.shelf === weakness.shelf;
			if (!exactTopic && !shelfMatch) return null;
			const viewedCount = viewedByBook.get(book.id) ?? 0;
			const score =
				(exactTopic ? 100 : 40) +
				(book.kind === 'puzzle' ? 25 : 0) +
				(book.level === 'beginner' ? 10 : book.level === 'improver' ? 5 : 0) -
				Math.min(viewedCount, 20);
			return { book, exactTopic, viewedCount, score };
		})
		.filter((x): x is LibraryRecommendation & { score: number } => x !== null)
		.sort((a, b) => b.score - a.score);

	if (!scored.length) return null;
	const top = scored[0];
	return { book: top.book, exactTopic: top.exactTopic, viewedCount: top.viewedCount };
}

/**
 * Build up to 3 actionable daily missions tailored to the kid's weaknesses, mistake drills,
 * Library catalog, and Beat Dad progress.
 */
export function buildDailyMissions(opts: {
	profile: SkillProfile;
	deck: DrillDeck;
	catalog: readonly BookEntry[];
	records: readonly GameRecord[];
	nextLevel: number;
}): Mission[] {
	const { profile, deck, catalog, records, nextLevel } = opts;
	if (!profile.supported || profile.totalGames === 0) return [];

	const missions: Mission[] = [];
	const topWeak = profile.weaknesses[0] ?? null;

	// 1. Mistake drill mission (always shown if any mistakes exist across saved games).
	if (deck.totalCount > 0) {
		missions.push({
			id: 'mission-drill',
			kind: 'drill',
			weaknessKey: deck.today[0]?.weaknessKey ?? topWeak?.key ?? null,
			drillCount: deck.today.length,
			done: deck.due.length === 0
		});
	}

	// 2. Library study / puzzle mission (Chess & Xiangqi where Library has shelves/books).
	if (profile.gameType === 'chess' || profile.gameType === 'xiangqi') {
		let matchedWeakness: WeaknessKey | null = topWeak?.key ?? null;
		let rec: LibraryRecommendation | null = null;
		for (const w of profile.weaknesses) {
			const hit = recommendBookForWeakness(w, profile.gameType, catalog, records);
			if (hit) {
				rec = hit;
				matchedWeakness = w.key;
				break;
			}
		}
		const targetShelf: ShelfId = topWeak?.shelf ?? 'opening';
		if (!rec) {
			const fallback = catalog.find(
				(b) => b.game === profile.gameType && (b.kind === 'puzzle' || b.shelf === targetShelf)
			);
			if (fallback) {
				const viewedCount = records.filter(
					(r) => r.bookId === fallback.id && r.viewCount > 0
				).length;
				rec = { book: fallback, exactTopic: false, viewedCount };
			}
		}

		missions.push({
			id: 'mission-library',
			kind: 'library',
			weaknessKey: matchedWeakness,
			book: rec?.book,
			shelf: rec?.book.shelf ?? targetShelf,
			viewedCount: rec?.viewedCount ?? 0,
			done: false
		});
	}

	// 3. Focused play mission tying the kid's #1 weakness back into their next game.
	missions.push({
		id: 'mission-play',
		kind: 'play',
		weaknessKey: topWeak?.key ?? null,
		level: nextLevel,
		done: false
	});

	return missions;
}
