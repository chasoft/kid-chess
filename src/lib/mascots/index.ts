import { kid } from './kid.js';
import type { Mascot, MascotMoment, MascotSlot } from './types.js';

export type { Mascot, MascotLayer, MascotMoment, MascotSlot, Outcome } from './types.js';

/** Every character. Add a new one by adding its module here. */
export const MASCOTS: Record<string, Mascot> = { kid };

export const DEFAULT_MASCOT = 'kid';

export function mascotById(id: string | null | undefined): Mascot {
	return (id && MASCOTS[id]) || MASCOTS[DEFAULT_MASCOT];
}

export function pickSlot(mascot: Mascot, moment: MascotMoment, random = Math.random): MascotSlot {
	const slots = mascot.slots[moment];
	return slots[Math.min(slots.length - 1, Math.floor(random() * slots.length))];
}
