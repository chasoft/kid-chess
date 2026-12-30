import { db, type OngoingGame } from '#lib/db.js';
import { hasNotes } from '#lib/annotate/model.js';
import { createGame } from '#lib/game/index.js';
import { isJieqiSetup } from '#lib/game/jieqi-adapter.js';
import type { GameType } from '#lib/types.js';

export const ongoingKey = (profileId: string, gameType: GameType) => profileId + ':' + gameType;

export async function loadOngoing(
	profileId: string,
	gameType: GameType
): Promise<OngoingGame | null> {
	const saved = await db.ongoing.get(ongoingKey(profileId, gameType));
	if (!saved || (!saved.moves.length && !hasNotes(saved.notes))) return null;
	// Cờ Úp needs its hidden shuffle; without it the saved moves belong to another setup.
	if (gameType === 'jieqi' && !isJieqiSetup(saved.setup)) {
		await db.ongoing.delete(saved.id);
		return null;
	}
	// Drop a record whose moves no longer replay (corrupt or from another rules version).
	const g = createGame(gameType, saved.startFen, saved.setup);
	for (const uci of saved.moves) {
		if (!g.play(uci)) {
			await db.ongoing.delete(saved.id);
			return null;
		}
	}
	if (g.status().over) {
		await db.ongoing.delete(saved.id);
		return null;
	}
	return saved;
}

export function saveOngoing(record: OngoingGame): Promise<string> {
	return db.ongoing.put(record);
}

export async function clearOngoing(profileId: string, gameType: GameType): Promise<void> {
	await db.ongoing.delete(ongoingKey(profileId, gameType));
}
