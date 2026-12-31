import type { Component } from 'svelte';

/** Named poses a dialog asks a mascot for. */
export type MascotSlot =
	'win-jump' | 'win-peek' | 'lose-sit' | 'lose-flop' | 'draw-highfive' | 'draw-cheer' | 'ask-think';

export type MascotLayer = 'back' | 'front';

export type Outcome = 'win' | 'loss' | 'draw';

/** A dialog that asks the mascot for a pose: a finished game, or a new-game question. */
export type MascotMoment = Outcome | 'ask';

export interface Mascot {
	id: string;
	/** Poses to pick from at random, per moment. */
	slots: Record<MascotMoment, readonly MascotSlot[]>;
	/** Draws one slot's layer: behind the dialog card, or in front of it. */
	view: Component<{ slot: MascotSlot; layer: MascotLayer }>;
	/** Which layers a slot uses, so the dialog only mounts the layers that exist. */
	layers: Partial<Record<MascotSlot, readonly MascotLayer[]>>;
}
