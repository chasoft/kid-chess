import type { MessageKey } from '#lib/i18n/index.svelte.js';

/** What the play screen says about a coming draw or a forbidden repetition. */
export interface DrawNotice {
	/** A change of key pops the full message up again. */
	key: string;
	level: 'info' | 'warn' | 'ban';
	/** Short label kept beside the turn label; `{n}` is the count. */
	chip: MessageKey;
	/** Full sentence shown for a few seconds. */
	text: MessageKey;
	n: number;
}

/** Moves left when the draw countdown appears. */
export const COUNTDOWN_FROM = 20;
