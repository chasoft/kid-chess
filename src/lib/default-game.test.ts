import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME_TYPES } from './types.js';
import {
	clearDefaultGame,
	readRememberChoice,
	readSavedGame,
	saveDefaultGame
} from './default-game.js';

function mem(initial: Record<string, string> = {}) {
	const data = { ...initial };
	return {
		getItem: (k: string) => (k in data ? data[k] : null),
		setItem: (k: string, v: string) => {
			data[k] = v;
		},
		removeItem: (k: string) => {
			delete data[k];
		}
	};
}

describe('default game', () => {
	it('remembers a choice, treats off as unchecked, and resets to the default', () => {
		const s = mem();
		expect(readSavedGame(null, s)).toBeNull();
		expect(readRememberChoice(null, s)).toBe(true);
		saveDefaultGame('xiangqi', null, s);
		expect(readSavedGame(null, s)).toBe('xiangqi');
		expect(readRememberChoice(null, s)).toBe(true);
		saveDefaultGame(null, null, s);
		expect(readSavedGame(null, s)).toBeNull();
		expect(readRememberChoice(null, s)).toBe(false);
		clearDefaultGame(null, s);
		expect(readRememberChoice(null, s)).toBe(true);
	});
});

describe('per-profile choice', () => {
	it('keeps profiles apart and falls back to the device-wide choice', () => {
		const s = mem();
		saveDefaultGame('chess', null, s);
		expect(readSavedGame('an', s)).toBe('chess');
		saveDefaultGame('go', 'minh', s);
		saveDefaultGame(null, 'an', s);
		expect(readSavedGame('minh', s)).toBe('go');
		expect(readSavedGame('an', s)).toBeNull();
		expect(readRememberChoice('an', s)).toBe(false);
		expect(readSavedGame(null, s)).toBe('chess');
	});

	it('app.html restores every game', () => {
		const html = readFileSync('src/app.html', 'utf8');
		const list = /var games = \[([^\]]*)\]/.exec(html)?.[1] ?? '';
		expect(list.match(/\w+/g)).toEqual([...GAME_TYPES]);
	});
});
