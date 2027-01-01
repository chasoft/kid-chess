import { describe, expect, it } from 'vitest';
import { explainScore, scoreForSide } from './eval-bar.js';

const cp = (value: number) => ({ type: 'cp' as const, value });
const mate = (value: number) => ({ type: 'mate' as const, value });

describe('eval badge', () => {
	it('turns the first player score to the second player view', () => {
		expect(scoreForSide(cp(120), 'w')).toEqual(cp(120));
		expect(scoreForSide(cp(120), 'b')).toEqual(cp(-120));
		expect(scoreForSide(null, 'b')).toBeNull();
	});

	it('explains leads, mates and forced wins', () => {
		expect(explainScore(null, false).kind).toBe('even');
		expect(explainScore(cp(4), false).kind).toBe('even');
		expect(explainScore(cp(-120), false)).toEqual({ kind: 'behind', amount: '1.2' });
		expect(explainScore(mate(3), false)).toEqual({ kind: 'mating', amount: '3' });
		expect(explainScore(mate(-1), true).kind).toBe('lost');
		expect(explainScore(cp(99998), false).kind).toBe('winning');
	});
});
