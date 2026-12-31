/** Named poses the result dialog asks a mascot for. */
export type MascotSlot =
	'win-jump' | 'win-peek' | 'lose-sit' | 'lose-flop' | 'draw-highfive' | 'draw-cheer';

export type Outcome = 'win' | 'loss' | 'draw';

/** Inline SVG markup (a full <svg>) for the parts behind and in front of the dialog card. */
export interface MascotPose {
	back?: string;
	front?: string;
}

export interface Mascot {
	id: string;
	/** Poses to pick from at random, per outcome. */
	slots: Record<Outcome, readonly MascotSlot[]>;
	poses: Partial<Record<MascotSlot, MascotPose>>;
}
