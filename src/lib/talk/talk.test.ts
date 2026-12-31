import { describe, expect, it } from 'vitest';
import { GENERIC_LINES, PERSONALITY_LINES, TALK_EVENTS } from './lines.js';
import { START_TALK, TALK_COOLDOWN_PLIES, candidateLines, speak } from './picker.js';
import { moveEvents, type MoveFacts } from './events.js';

describe('talk lines', () => {
	it('has 4-6 lines per event in English and Vietnamese, without northern wording', () => {
		for (const e of TALK_EVENTS) {
			expect(GENERIC_LINES[e].length).toBeGreaterThanOrEqual(4);
			expect(GENERIC_LINES[e].length).toBeLessThanOrEqual(6);
		}
		const all = [
			...Object.values(GENERIC_LINES).flat(),
			...Object.values(PERSONALITY_LINES).flatMap((m) => Object.values(m).flat())
		];
		for (const line of all) {
			expect(line.en.length).toBeGreaterThan(0);
			expect(line.vi.length).toBeGreaterThan(0);
			expect(line.vi.toLowerCase()).not.toMatch(/\bbố\b/);
		}
	});
});

describe('speak', () => {
	it('never repeats the previous line back to back', () => {
		let memory = START_TALK;
		let prev: string | null = null;
		let seed = 3;
		const random = () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		};
		for (let ply = 0; ply < 300; ply++) {
			const r = speak('checkGiven', { level: 5, locale: 'vi', ply, memory, random });
			expect(r).not.toBeNull();
			expect(r!.text).not.toBe(prev);
			prev = r!.text;
			memory = r!.memory;
		}
	});

	it('holds normal events during the cooldown but lets big events through', () => {
		const memory = { lastPly: 4, lastText: null };
		const opts = { level: 1, locale: 'en' as const, memory };
		expect(speak('kidCapture', { ...opts, ply: 4 + TALK_COOLDOWN_PLIES - 1 })).toBeNull();
		expect(speak('kidCapture', { ...opts, ply: 4 + TALK_COOLDOWN_PLIES })).not.toBeNull();
		expect(speak('checkReceived', { ...opts, ply: 5 })).not.toBeNull();
		expect(speak('botLoses', { ...opts, ply: 5 })).not.toBeNull();
	});

	it('uses personality lines for some opponents and falls back to generic for others', () => {
		const generic = GENERIC_LINES.botLoses.map((x) => x.en);
		const owl = candidateLines('botLoses', 3, 'en');
		expect(owl).toContain('The student has taught the owl. Bravo.');
		for (const g of generic) expect(owl).toContain(g);
		// Chick and Lion have no personality lines: generic only.
		expect(candidateLines('botLoses', 1, 'en')).toEqual(generic);
		expect(candidateLines('botLoses', 4, 'en')).toEqual(generic);
		// Fox has no inspired lines, so it falls back to generic.
		expect(candidateLines('inspired', 2, 'en')).toEqual(GENERIC_LINES.inspired.map((x) => x.en));
	});
});

describe('moveEvents', () => {
	const base: MoveFacts = {
		mover: 'w',
		kidSide: 'w',
		captured: false,
		check: false,
		over: false,
		winner: null,
		kidAdvantage: 0,
		kidStrong: false
	};

	it('names captures and checks from the bot point of view', () => {
		expect(moveEvents({ ...base, captured: true })).toEqual(['kidCapture']);
		expect(moveEvents({ ...base, mover: 'b', captured: true })).toEqual(['botCapture']);
		expect(moveEvents({ ...base, mover: 'b', check: true })).toEqual(['checkGiven']);
		expect(moveEvents({ ...base, check: true, captured: true })).toEqual([
			'checkReceived',
			'kidCapture'
		]);
	});

	it('reports the end of the game first', () => {
		expect(moveEvents({ ...base, over: true, winner: 'w', check: true })).toEqual(['botLoses']);
		expect(moveEvents({ ...base, over: true, winner: 'b' })).toEqual(['botWins']);
		expect(moveEvents({ ...base, over: true, winner: 'draw' })).toEqual([]);
	});

	it('adds mood only after bot moves, and winning big', () => {
		expect(moveEvents({ ...base, mover: 'b', botMood: 'careless' })).toEqual(['careless']);
		expect(moveEvents({ ...base, botMood: 'inspired' })).toEqual([]);
		expect(moveEvents({ ...base, kidAdvantage: 6 })).toEqual(['kidWinning']);
		expect(moveEvents({ ...base, kidStrong: true })).toEqual(['kidStrong']);
	});
});
