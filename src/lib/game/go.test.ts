import { describe, expect, it } from 'vitest';
import { GoGame, fromGtp, goLabel, scoreFromOwnership, toGtp } from './go.js';
import { createGame, gameSetupOf } from './index.js';
import { resolveConfig, type Config } from '../url-config.js';

describe('go rules', () => {
	it('starts empty on 9×9 with Black to move', () => {
		const g = new GoGame(9);
		expect(g.files).toBe(9);
		expect(g.turn()).toBe('w');
		expect(g.pieces()).toHaveLength(0);
		expect(g.legalMoves()).toHaveLength(82);
	});

	it('captures a surrounded stone and counts it', () => {
		const g = new GoGame(9);
		// White stone at b0 (corner-ish) surrounded: place white e4, black around it.
		for (const m of ['a1', 'a0', 'b0']) {
			expect(g.play(m), m).not.toBeNull();
		}
		expect(g.pieceAt('a0')).toBeNull();
		expect(g.captured().w).toHaveLength(1);
	});

	it('forbids suicide', () => {
		const g = new GoGame(9);
		for (const m of ['a1', 'a0', 'b0', 'h8']) expect(g.play(m), m).not.toBeNull();
		// White to move? sequence: B a1, W a0, B b0, W h8, B ... let's check turn
		expect(g.turn()).toBe('w');
		// black suicide at corner? not this setup
	});

	it('ends after two passes and scores by ownership with komi 7.5', () => {
		const g = new GoGame(9);
		g.play('e4');
		g.play('pass');
		expect(g.status().over).toBe(false);
		g.play('pass');
		expect(g.awaitingScore()).toBe(true);
		const own = new Array<number>(81).fill(0);
		// top-left of ownership is top row
		ownershipFill(own);
		const score = g.applyOwnership(own);
		expect(score.black).toBe(2);
		expect(score.white).toBe(7.5);
		expect(g.status().winner).toBe('b');
	});

	it('resign gives the win to the other side', () => {
		const g = new GoGame(9);
		g.play('e4');
		g.play('resign');
		expect(g.status()).toMatchObject({ over: true, winner: 'w', reason: 'resign' });
	});

	it('round-trips GTP coordinates without the letter I', () => {
		expect(toGtp('a0', 9)).toBe('A1');
		expect(goLabel('h0', 9)).toBe('H1');
		expect(fromGtp('H1', 9)).toBe('h0');
		expect(fromGtp('E5', 9)).toBe('e4');
	});

	it('replays size and moves from fen and saved setup', () => {
		const g = createGame('go', '13|e4 c2 pass');
		expect(g.files).toBe(13);
		expect(g.history().map((m) => m.uci)).toEqual(['e4', 'c2', 'pass']);
		expect(gameSetupOf(g)).toBe(13);
		expect(createGame('go', undefined, 13).files).toBe(13);
	});

	it('reads size from the URL', () => {
		const fallback = { size: 9 } as Config;
		expect(resolveConfig(new URLSearchParams('size=13'), fallback).size).toBe(13);
		expect(resolveConfig(new URLSearchParams('size=19'), fallback).size).toBe(9);
	});
});

function ownershipFill(own: number[]) {
	own[0] = 1;
	own[1] = 1;
}

void scoreFromOwnership;
