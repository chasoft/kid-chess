import type { Locale } from '#lib/i18n/types.js';
import { GENERIC_LINES, PERSONALITY_LINES, lineText, type TalkEvent } from './lines.js';

/** Big events always speak; others wait for the cooldown. */
const BIG_EVENTS: ReadonlySet<TalkEvent> = new Set([
	'start',
	'checkGiven',
	'checkReceived',
	'botWins',
	'botLoses'
]);

/** Plies to wait after a normal line before another normal line. */
export const TALK_COOLDOWN_PLIES = 4;

export interface TalkMemory {
	/** Ply of the last line shown, or null if none yet. */
	lastPly: number | null;
	/** Text of the last line shown, so it is not repeated back to back. */
	lastText: string | null;
}

export const START_TALK: TalkMemory = { lastPly: null, lastText: null };

export function isBigEvent(event: TalkEvent): boolean {
	return BIG_EVENTS.has(event);
}

export function canSpeak(event: TalkEvent, ply: number, memory: TalkMemory): boolean {
	if (isBigEvent(event) || memory.lastPly === null) return true;
	return ply - memory.lastPly >= TALK_COOLDOWN_PLIES;
}

/** Candidate texts for an event: the opponent's personality lines plus the generic set. */
export function candidateLines(event: TalkEvent, level: number, locale: Locale): string[] {
	const personal = PERSONALITY_LINES[level]?.[event] ?? [];
	return [...personal, ...GENERIC_LINES[event]].map((line) => lineText(line, locale));
}

/**
 * Pick a line for an event if allowed now. Returns null when the cooldown blocks it.
 * Personality lines are twice as likely as generic ones. The last line is never repeated.
 */
export function speak(
	event: TalkEvent,
	opts: { level: number; locale: Locale; ply: number; memory: TalkMemory; random?: () => number }
): { text: string; memory: TalkMemory } | null {
	if (!canSpeak(event, opts.ply, opts.memory)) return null;
	const random = opts.random ?? Math.random;
	const personal = (PERSONALITY_LINES[opts.level]?.[event] ?? []).map((x) =>
		lineText(x, opts.locale)
	);
	const generic = GENERIC_LINES[event].map((x) => lineText(x, opts.locale));
	let pool = [...personal, ...personal, ...generic].filter((t) => t !== opts.memory.lastText);
	if (pool.length === 0) pool = [...personal, ...generic];
	const text = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
	return { text, memory: { lastPly: opts.ply, lastText: text } };
}
