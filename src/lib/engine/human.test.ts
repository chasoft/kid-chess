import { describe, expect, it } from 'vitest';
import {
	START_MEMORY,
	levelTemperature,
	mateAwareCp,
	nextDrift,
	pickHumanMove,
	type Candidate
} from './human.js';

/** Deterministic random sequence, repeating the last value. */
function seq(...values: number[]): () => number {
	let i = 0;
	return () => values[Math.min(i++, values.length - 1)];
}

const cp = (move: string, value: number): Candidate => ({ move, score: { type: 'cp', value } });

describe('human mode scoring', () => {
	it('ranks mates by distance and above any centipawn score', () => {
		expect(mateAwareCp({ type: 'mate', value: 1 })).toBeGreaterThan(
			mateAwareCp({ type: 'mate', value: 4 })
		);
		expect(mateAwareCp({ type: 'mate', value: 4 })).toBeGreaterThan(
			mateAwareCp({ type: 'cp', value: 3000 })
		);
		expect(mateAwareCp({ type: 'mate', value: -3 })).toBeGreaterThan(
			mateAwareCp({ type: 'mate', value: -1 })
		);
		expect(mateAwareCp({ type: 'cp', value: -42 })).toBe(-42);
	});

	it('gives lower levels a higher temperature', () => {
		for (let l = 2; l <= 6; l++) expect(levelTemperature(l)).toBeLessThan(levelTemperature(l - 1));
	});

	it('keeps the drift bounded and centred on zero', () => {
		let drift = 0;
		let sum = 0;
		let seed = 7;
		const random = () => {
			seed = (seed * 16807) % 2147483647;
			return seed / 2147483647;
		};
		for (let i = 0; i < 5000; i++) {
			drift = nextDrift(drift, random);
			expect(Math.abs(drift)).toBeLessThanOrEqual(0.45);
			sum += drift;
		}
		expect(Math.abs(sum / 5000)).toBeLessThan(0.05);
	});
});

describe('pickHumanMove', () => {
	const spread = [cp('a1a2', 30), cp('b1b2', 0), cp('c1c2', -40), cp('d1d2', -90)];

	it('returns null without candidates and the only move when there is one', () => {
		expect(pickHumanMove([], { level: 3, memory: START_MEMORY })).toBeNull();
		expect(pickHumanMove([cp('a1a2', 0)], { level: 1, memory: START_MEMORY })?.move).toBe('a1a2');
	});

	it('always plays mate in 1', () => {
		const list: Candidate[] = [
			{ move: 'h5f7', score: { type: 'mate', value: 1 } },
			cp('a1a2', 900)
		];
		for (let i = 0; i < 50; i++) {
			expect(pickHumanMove(list, { level: 1, memory: START_MEMORY })?.move).toBe('h5f7');
		}
	});

	it('almost always plays an obvious move that is far ahead', () => {
		const list = [cp('a1a2', 500), cp('b1b2', 100), cp('c1c2', 0)];
		let best = 0;
		for (let i = 0; i < 400; i++) {
			if (pickHumanMove(list, { level: 1, memory: START_MEMORY })?.move === 'a1a2') best++;
		}
		expect(best).toBeGreaterThan(360);
	});

	it('recaptures on the square where the opponent just took a piece', () => {
		const list = [cp('a1a2', 20), cp('e4d5', 10), cp('c1c2', -10)];
		const legal = [
			{ uci: 'a1a2', to: 'a2', capture: false },
			{ uci: 'e4d5', to: 'd5', capture: true },
			{ uci: 'c1c2', to: 'c2', capture: false }
		];
		let recaptured = 0;
		for (let i = 0; i < 300; i++) {
			const pick = pickHumanMove(list, {
				level: 1,
				memory: START_MEMORY,
				lastMove: { to: 'd5', captured: true },
				legal
			});
			if (pick?.move === 'e4d5') recaptured++;
		}
		expect(recaptured).toBeGreaterThan(280);
	});

	it('plays weaker levels more loosely than stronger ones', () => {
		const share = (level: number) => {
			let best = 0;
			let seed = 11;
			const random = () => {
				seed = (seed * 16807) % 2147483647;
				return seed / 2147483647;
			};
			for (let i = 0; i < 3000; i++) {
				if (pickHumanMove(spread, { level, memory: START_MEMORY, random })?.move === 'a1a2') best++;
			}
			return best / 3000;
		};
		const low = share(1);
		const high = share(6);
		expect(low).toBeLessThan(high);
		expect(high).toBeGreaterThan(0.85);
	});

	it('marks a clearly weaker pick as careless', () => {
		// drift step, softmax draw lands on the last candidate, no inspired override
		const pick = pickHumanMove(spread, {
			level: 1,
			memory: START_MEMORY,
			random: seq(0.5, 0.999, 0.9)
		});
		expect(pick?.move).toBe('d1d2');
		expect(pick?.memory.mood).toBe('careless');
	});

	it('sometimes plays an inspired best move instead of a weaker pick', () => {
		const pick = pickHumanMove(spread, {
			level: 1,
			memory: START_MEMORY,
			random: seq(0.5, 0.999, 0.01)
		});
		expect(pick?.move).toBe('a1a2');
		expect(pick?.memory.mood).toBe('inspired');
	});
});
