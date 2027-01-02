import { db, type OngoingGame } from '#lib/db.js';
import { hasNotes } from '#lib/annotate/model.js';
import { createGame } from '#lib/game/index.js';
import { isJieqiSetup } from '#lib/game/jieqi-adapter.js';
import type { GameType } from '#lib/types.js';
import { guestGames, isGuestKey } from '#lib/guest-games.js';

export const ongoingKey = (profileId: string, gameType: GameType) => profileId + ':' + gameType;

export async function deleteOngoing(id: string): Promise<void> {
	if (isGuestKey(id)) guestGames.delete(id);
	else await db.ongoing.delete(id);
}

export async function loadOngoing(
	profileId: string,
	gameType: GameType
): Promise<OngoingGame | null> {
	const id = ongoingKey(profileId, gameType);
	const saved = isGuestKey(id) ? structuredClone(guestGames.get(id)) : await db.ongoing.get(id);
	if (!saved || (!saved.moves.length && !hasNotes(saved.notes))) return null;
	// Cờ Úp needs its hidden shuffle; without it the saved moves belong to another setup.
	if (gameType === 'jieqi' && !isJieqiSetup(saved.setup)) {
		await deleteOngoing(saved.id);
		return null;
	}
	// Drop a record whose moves no longer replay (corrupt or from another rules version).
	const g = createGame(gameType, saved.startFen, saved.setup);
	for (const uci of saved.moves) {
		if (!g.play(uci)) {
			await deleteOngoing(saved.id);
			return null;
		}
	}
	if (g.status().over) {
		await deleteOngoing(saved.id);
		return null;
	}
	return saved;
}

export async function saveOngoing(record: OngoingGame): Promise<void> {
	if (isGuestKey(record.id)) guestGames.set(record.id, structuredClone(record));
	else await db.ongoing.put(record);
}

export async function clearOngoing(profileId: string, gameType: GameType): Promise<void> {
	await deleteOngoing(ongoingKey(profileId, gameType));
}
