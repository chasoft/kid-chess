import type { Component } from 'svelte';

/** Named poses the result dialog asks a mascot for. */
export type MascotSlot =
	'win-jump' | 'win-peek' | 'lose-sit' | 'lose-flop' | 'draw-highfive' | 'draw-cheer';

export type MascotLayer = 'back' | 'front';

export type Outcome = 'win' | 'loss' | 'draw';

export interface Mascot {
	id: string;
	/** Poses to pick from at random, per outcome. */
	slots: Record<Outcome, readonly MascotSlot[]>;
	/** Draws one slot's layer: behind the dialog card, or in front of it. */
	view: Component<{ slot: MascotSlot; layer: MascotLayer }>;
	/** Which layers a slot uses, so the dialog only mounts the layers that exist. */
	layers: Partial<Record<MascotSlot, readonly MascotLayer[]>>;
}
