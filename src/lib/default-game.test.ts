import { describe, expect, it } from 'vitest';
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
		expect(readSavedGame(s)).toBeNull();
		expect(readRememberChoice(s)).toBe(true);
		saveDefaultGame('xiangqi', s);
		expect(readSavedGame(s)).toBe('xiangqi');
		expect(readRememberChoice(s)).toBe(true);
		saveDefaultGame(null, s);
		expect(readSavedGame(s)).toBeNull();
		expect(readRememberChoice(s)).toBe(false);
		clearDefaultGame(s);
		expect(readRememberChoice(s)).toBe(true);
	});
});
