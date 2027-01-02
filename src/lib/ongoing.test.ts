import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { db, type OngoingGame } from './db.js';
import { createGame } from './game/index.js';
import { clearOngoing, loadOngoing, ongoingKey, saveOngoing } from './ongoing.js';
import { GUEST_ID } from './types.js';

describe('guest games', () => {
	it('are kept in memory and never written to the database', async () => {
		const record: OngoingGame = {
			id: ongoingKey(GUEST_ID, 'chess'),
			profileId: GUEST_ID,
			gameType: 'chess',
			startFen: createGame('chess').fen(),
			moves: ['e2e4'],
			evals: [],
			judgements: [],
			mode: 'bot',
			level: 2,
			side: 'w',
			updatedAt: new Date().toISOString()
		};
		await saveOngoing(record);

		expect(await db.ongoing.count()).toBe(0);
		expect((await loadOngoing(GUEST_ID, 'chess'))?.moves).toEqual(['e2e4']);

		await clearOngoing(GUEST_ID, 'chess');
		expect(await loadOngoing(GUEST_ID, 'chess')).toBeNull();
	});
});
