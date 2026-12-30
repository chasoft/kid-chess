import { describe, expect, it } from 'vitest';
import {
	JIEQI_START_FEN,
	JieqiGame,
	engineFen,
	randomSetup,
	slotRole,
	type JieqiRole,
	type JieqiSetup
} from './jieqi.js';
import type { Side } from './types.js';

/** Build a setup: standard slot roles, then overrides. */
function setup(overrides: Record<string, [Side, JieqiRole]> = {}): JieqiSetup {
	const pieces: JieqiSetup['pieces'] = {};
	for (const sq of Object.keys(overrides))
		pieces[sq] = { side: overrides[sq][0], role: overrides[sq][1] };
	return { pieces };
}

const dests = (g: JieqiGame, sq: string) =>
	g
		.legalMovesFrom(sq)
		.map((m) => m.to)
		.sort();

function seeded(seed: number) {
	let s = seed;
	return () => {
		s = (s * 1664525 + 1013904223) % 4294967296;
		return s / 4294967296;
	};
}

describe('Cờ Úp rules', () => {
	it('starts with generals face up and 15 face-down pieces per side on the xiangqi squares', () => {
		const g = new JieqiGame(randomSetup(seeded(1)));
		const view = g.publicView();
		expect(view.pieces).toHaveLength(32);
		expect(view.pieces.filter((p) => p.faceDown)).toHaveLength(30);
		expect(view.pieces.find((p) => p.square === 'e0')).toMatchObject({
			faceDown: false,
			role: 'king'
		});
		const red = Object.values(randomSetup(seeded(2)).pieces).filter((p) => p.side === 'w');
		expect(red.map((p) => p.role).sort()).toEqual([
			'advisor',
			'advisor',
			'cannon',
			'cannon',
			'elephant',
			'elephant',
			'horse',
			'horse',
			'king',
			'pawn',
			'pawn',
			'pawn',
			'pawn',
			'pawn',
			'rook',
			'rook'
		]);
	});

	it('a face-down piece moves as its starting square and is revealed after the move', () => {
		// b0 is a horse square, but the piece under it is a rook.
		const g = new JieqiGame(
			setup({ e0: ['w', 'king'], d9: ['b', 'king'], b0: ['w', 'rook'], a0: ['w', 'horse'] })
		);
		expect(slotRole('b0')).toBe('horse');
		expect(dests(g, 'b0')).toEqual(['a2', 'c2', 'd1']);
		const m = g.play('b0c2');
		expect(m).toMatchObject({ movedAs: 'horse', revealed: 'rook' });
		// Revealed, it now moves as a rook.
		g.play('d9d8');
		expect(dests(g, 'c2')).toContain('c9');
		expect(dests(g, 'c2')).not.toContain('b4');
	});

	it('face-down advisors stay in the palace, revealed advisors may leave it', () => {
		const dark = new JieqiGame(setup({ e0: ['w', 'king'], d9: ['b', 'king'], d0: ['w', 'rook'] }));
		expect(dests(dark, 'd0')).toEqual(['e1']);
		const open = new JieqiGame(
			setup({ e0: ['w', 'king'], d9: ['b', 'king'], d0: ['w', 'advisor'] })
		);
		open.play('d0e1');
		open.play('d9d8');
		expect(dests(open, 'e1')).toEqual(['d0', 'd2', 'f0', 'f2']);
		const revealed = new JieqiGame(
			setup({ e0: ['w', 'king'], d9: ['b', 'king'], c3: ['w', 'advisor'], a3: ['w', 'pawn'] })
		);
		// c3 is a pawn square: it moves forward, then as a revealed advisor it can go diagonally anywhere.
		revealed.play('c3c4');
		revealed.play('d9d8');
		expect(dests(revealed, 'c4')).toEqual(['b3', 'b5', 'd3', 'd5']);
	});

	it('elephants may cross the river, face down or revealed', () => {
		const g = new JieqiGame(setup({ e0: ['w', 'king'], d9: ['b', 'king'], c0: ['w', 'elephant'] }));
		g.play('c0e2');
		g.play('d9d8');
		g.play('e2c4');
		g.play('d8d9');
		expect(dests(g, 'c4')).toContain('e6');
	});

	it('respects the horse leg and the cannon screen', () => {
		const g = new JieqiGame(
			setup({
				e0: ['w', 'king'],
				d9: ['b', 'king'],
				b0: ['w', 'horse'],
				b1: ['w', 'pawn'],
				h2: ['w', 'cannon'],
				h7: ['b', 'cannon']
			})
		);
		expect(dests(g, 'b0')).toEqual(['d1']);
		// No screen between h2 and h7, so the cannon cannot take h7; it stops on h6.
		expect(dests(g, 'h2')).toContain('h6');
		expect(dests(g, 'h2')).not.toContain('h7');
	});

	it('a player with no legal move loses, and undo restores the position', () => {
		// Red rooks on a8 and b8 cover every square around the black king on d9.
		const g = new JieqiGame(
			setup({
				e0: ['w', 'king'],
				d9: ['b', 'king'],
				a8: ['w', 'rook'],
				b8: ['w', 'rook'],
				i0: ['w', 'rook']
			})
		);
		const before = engineFen(g.publicView());
		// i0 rook is face down on a rook square; moving it reveals a rook and mates.
		expect(g.play('i0i7')).not.toBeNull();
		expect(g.status()).toMatchObject({ over: true, winner: 'w' });
		expect(g.legalMoves()).toEqual([]);
		g.undo();
		expect(g.status().over).toBe(false);
		expect(engineFen(g.publicView())).toBe(before);
	});
});

describe('Cờ Úp hidden information', () => {
	it('the engine FEN is the same for different shuffles with the same public state', () => {
		const a = new JieqiGame(randomSetup(seeded(7)));
		const b = new JieqiGame(randomSetup(seeded(99)));
		expect(JSON.stringify(a.setup)).not.toBe(JSON.stringify(b.setup));
		expect(engineFen(a.publicView())).toBe(JIEQI_START_FEN);
		expect(engineFen(b.publicView())).toBe(engineFen(a.publicView()));

		// Two setups that differ only in pieces that stay hidden, including one captured face down.
		const mk = (h0: JieqiRole, i0: JieqiRole, a9: JieqiRole, b9: JieqiRole) =>
			new JieqiGame(
				setup({
					e0: ['w', 'king'],
					d9: ['b', 'king'],
					a0: ['w', 'rook'],
					h0: ['w', h0],
					i0: ['w', i0],
					a9: ['b', a9],
					b9: ['b', b9]
				})
			);
		const c = mk('horse', 'cannon', 'elephant', 'pawn');
		const d = mk('cannon', 'horse', 'pawn', 'elephant');
		for (const g of [c, d]) {
			expect(g.play('a0a9')).not.toBeNull();
			expect(g.play('d9d8')).not.toBeNull();
		}
		expect(c.setup.pieces.h0.role).not.toBe(d.setup.pieces.h0.role);
		expect(JSON.stringify(c.publicView())).toBe(JSON.stringify(d.publicView()));
		expect(engineFen(c.publicView())).toBe(engineFen(d.publicView()));
		expect(c.history()[0].captured).toEqual({ side: 'b', faceDown: true, role: null });
	});

	it('the public view never names a face-down piece', () => {
		const g = new JieqiGame(randomSetup(seeded(5)));
		for (const p of g.publicView().pieces) if (p.faceDown) expect(p.role).toBeUndefined();
	});

	it('a face-down capture stays hidden and stays in the pool', () => {
		const g = new JieqiGame(
			setup({
				e0: ['w', 'king'],
				d9: ['b', 'king'],
				a0: ['w', 'rook'],
				a9: ['b', 'horse'],
				b0: ['w', 'horse']
			})
		);
		const poolBefore = g.publicView().pool.b.horse;
		g.play('a0a9');
		const view = g.publicView();
		expect(view.pool.b.horse).toBe(poolBefore);
		expect(view.pieces.some((p) => p.square === 'a9' && !p.faceDown && p.role === 'rook')).toBe(
			true
		);
	});
});
