import { describe, expect, it } from 'vitest';
import { fromUsiMove, handSquare, shogiFromFen, ShogiGame, toUsiMove, usiSquare } from './shogi.js';

const play = (moves: string) => {
	const g = new ShogiGame();
	for (const m of moves.split(' ')) expect(g.play(m), m).not.toBeNull();
	return g;
};

describe('Shogi rules', () => {
	it('starts with 40 pieces, Sente to move and 30 moves', () => {
		const g = new ShogiGame();
		expect(g.pieces()).toHaveLength(40);
		expect(g.turn()).toBe('w');
		expect(g.legalMoves()).toHaveLength(30);
		expect(g.pieceAt('e1')).toMatchObject({ role: 'king', side: 'w' });
		expect(g.pieceAt('h2')?.role).toBe('rook');
		expect(usiSquare('a1')).toBe('9i');
		expect(usiSquare('h2')).toBe('2h');
		expect(toUsiMove('b2h8+')).toBe('8h2b+');
		expect(fromUsiMove('P*5e')).toBe('P*e5');
	});

	it('offers promotion, takes pieces into hand and drops them', () => {
		const g = play('c3c4 g7g6');
		expect(g.needsPromotion('b2', 'h8')).toBe(true);
		expect(g.moveId('b2', 'h8', true)).toBe('b2h8+');
		expect(g.moveId('b2', 'h8', false)).toBe('b2h8');
		const taken = g.play('b2h8+');
		expect(taken?.captured?.role).toBe('bishop');
		expect(g.pieceAt('h8')?.role).toBe('horse');
		expect(g.hand('w')).toEqual([{ role: 'bishop', count: 1 }]);
		g.play('g9h8');
		expect(g.hand('b')).toEqual([{ role: 'bishop', count: 1 }]);
		const drops = g.legalMovesFrom(handSquare('bishop'));
		expect(drops.length).toBeGreaterThan(30);
		const drop = drops.find((m) => m.uci === 'B*e5')!;
		expect(g.play(drop.uci)).toMatchObject({ from: '*bishop', to: 'e5', captured: null });
		expect(g.hand('w')).toEqual([]);
		expect(g.lastMove()).toEqual({ from: '*bishop', to: 'e5' });
	});

	it('undoes a move and replays from its fen', () => {
		const g = play('c3c4 g7g6 b2h8+ g9h8 B*e5');
		expect(shogiFromFen(g.fen()).pieces()).toEqual(g.pieces());
		expect(g.undo()?.uci).toBe('B*e5');
		expect(g.hand('w')).toEqual([{ role: 'bishop', count: 1 }]);
		expect(g.history()).toHaveLength(4);
	});

	it('forbids a second unpromoted pawn in a file', () => {
		const g = play('c3c4 g7g6 h3h4 f7f6 h4h5 f6f5 h5h6 h7h6');
		g.play('h2h6');
		expect(g.legalMovesFrom(handSquare('pawn')).some((m) => m.uci.startsWith('P*5'))).toBe(false);
	});

	it('reports checkmate', () => {
		const g = new ShogiGame('4k4/9/4P4/9/9/9/9/9/4K4 b G 1');
		expect(g.play('G*e8')).toMatchObject({ check: true });
		expect(g.status()).toMatchObject({ over: true, winner: 'w', reason: 'checkmate' });
		expect(g.checkedKing()).toBe('e9');
	});

	it('forbids giving mate by dropping a pawn', () => {
		const g = new ShogiGame('3lkl3/9/4G4/9/9/9/9/9/4K4 b P 1');
		expect(g.legalMoves().map((m) => m.uci)).not.toContain('P*e8');
		expect(g.legalMoves().map((m) => m.uci)).toContain('P*e6');
	});

	it('draws when a position appears a fourth time', () => {
		const cycle = 'h2g2 b8c8 g2h2 c8b8';
		const g = play([cycle, cycle].join(' '));
		expect(g.status().over).toBe(false);
		for (const m of cycle.split(' ')) g.play(m);
		expect(g.status()).toMatchObject({ over: true, winner: 'draw', reason: 'repetition' });
		expect(g.legalMoves()).toEqual([]);
		g.undo();
		expect(g.status().over).toBe(false);
	});

	it('makes the side that checks every move of a repetition lose', () => {
		const g = new ShogiGame('8k/9/9/9/9/9/9/7R1/K8 b - 1');
		for (let i = 0; i < 3; i++)
			for (const m of ['h2i2', 'i9h9', 'i2h2', 'h9i9']) expect(g.play(m), m).not.toBeNull();
		expect(g.status()).toMatchObject({ over: true, winner: 'b', reason: 'perpetual-check' });
	});

	it('declares an entering king with enough pieces and points', () => {
		// King, rook, bishop and nine small pieces in the far camp: 19 points, 28 with three golds.
		const board = '+R+B7/PPPPPPPPP/K8/9/9/9/9/9/8k';
		expect(new ShogiGame(`${board} b 8P 1`).status()).toMatchObject({ over: false });
		expect(new ShogiGame(`${board} b 9P 1`).status()).toMatchObject({
			over: true,
			winner: 'w',
			reason: 'entering-king'
		});
	});
});
