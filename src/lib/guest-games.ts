import type { OngoingGame } from '#lib/db.js';
import { GUEST_ID } from '#lib/types.js';

/** A guest's games live in memory only, so switching games keeps them until the app closes. */
export const guestGames = new Map<string, OngoingGame>();

export const isGuestKey = (id: string) => id.startsWith(GUEST_ID + ':');
