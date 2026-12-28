import { describe, expect, it } from 'vitest';
import { ChessGame } from './chess.js';
import { XiangqiGame } from './xiangqi.js';
import type { GameAdapter } from './types.js';

function perft(game: GameAdapter, depth: number): number {
	if (depth === 0) return 1;
	let nodes = 0;
	for (const m of game.legalMoves()) {
		game.play(m.uci);
		nodes += depth === 1 ? 1 : perft(game, depth - 1);
		game.undo();
	}
	return nodes;
}

const playAll = (g: GameAdapter, moves: string[]) => {
	for (const m of moves) expect(g.play(m), m).not.toBeNull();
};

describe('chess adapter', () => {
	it('has 20 opening moves and matches perft(3)', () => {
		const g = new ChessGame();
		expect(g.legalMoves()).toHaveLength(20);
		expect(perft(g, 3)).toBe(8902);
	});

	it('plays e2e4 and records SAN', () => {
		const g = new ChessGame();
		const m = g.play('e2e4');
		expect(m?.label).toBe('e4');
		expect(g.turn()).toBe('b');
		expect(g.lastMove()).toEqual({ from: 'e2', to: 'e4' });
	});

	it('castles kingside and queenside', () => {
		const g = new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
		const ucis = g.legalMovesFrom('e1').map((m) => m.uci);
		expect(ucis).toContain('e1g1');
		expect(ucis).toContain('e1c1');
		const m = g.play('e1g1');
		expect(m?.castle).toBe(true);
		expect(m?.label).toBe('O-O');
		expect(g.pieceAt('f1')?.role).toBe('rook');
		expect(g.pieceAt('h1')).toBeNull();
		g.undo();
		expect(g.play('e1c1')?.label).toBe('O-O-O');
		expect(g.pieceAt('d1')?.role).toBe('rook');
	});

	it('captures en passant', () => {
		const g = new ChessGame();
		playAll(g, ['e2e4', 'a7a6', 'e4e5', 'd7d5']);
		const ep = g.legalMovesFrom('e5').find((m) => m.to === 'd6');
		expect(ep?.capture).toBe(true);
		const m = g.play('e5d6');
		expect(m?.captured).toEqual({ square: 'd5', side: 'b', role: 'pawn' });
		expect(g.pieceAt('d5')).toBeNull();
		expect(g.captured().w).toEqual(['pawn']);
	});

	it('offers four promotion choices and promotes', () => {
		const g = new ChessGame('2k5/P7/8/8/8/8/8/K7 w - - 0 1');
		expect(g.needsPromotion('a7', 'a8')).toBe(true);
		expect(
			g
				.legalMovesFrom('a7')
				.map((m) => m.uci)
				.sort()
		).toEqual(['a7a8b', 'a7a8n', 'a7a8q', 'a7a8r']);
		expect(g.play('a7a8q')?.label).toBe('a8=Q+');
		expect(g.pieceAt('a8')?.role).toBe('queen');
		expect(g.status().check).toBe(true);
	});

	it("detects scholar's mate", () => {
		const g = new ChessGame();
		playAll(g, ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6']);
		expect(g.checkedKing()).toBeNull();
		const m = g.play('h5f7');
		expect(m?.label).toBe('Qxf7#');
		expect(g.status()).toMatchObject({ over: true, winner: 'w', reason: 'checkmate' });
		expect(g.play('a7a6')).toBeNull();
	});

	it('detects stalemate and insufficient material', () => {
		expect(new ChessGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1').status()).toMatchObject({
			over: true,
			reason: 'stalemate'
		});
		expect(new ChessGame('8/8/4k3/8/8/4K3/8/8 w - - 0 1').status().reason).toBe('insufficient');
	});

	it('detects threefold repetition', () => {
		const g = new ChessGame();
		playAll(g, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']);
		expect(g.status()).toMatchObject({ over: true, winner: 'draw', reason: 'repetition' });
	});

	it('undo restores the position and FEN', () => {
		const g = new ChessGame();
		const start = g.fen();
		playAll(g, ['e2e4', 'c7c5', 'g1f3']);
		expect(g.fen()).not.toBe(start);
		g.undo();
		g.undo();
		g.undo();
		expect(g.fen()).toBe(start);
		expect(g.history()).toHaveLength(0);
		expect(g.undo()).toBeNull();
	});

	it('rejects illegal moves', () => {
		const g = new ChessGame();
		expect(g.play('e2e5')).toBeNull();
		expect(g.play('e7e5')).toBeNull();
		expect(g.play('zz')).toBeNull();
	});
});

describe('xiangqi adapter', () => {
	it('has 44 opening moves and matches perft', () => {
		const g = new XiangqiGame();
		expect(g.legalMoves()).toHaveLength(44);
		expect(perft(g, 2)).toBe(1920);
	}, 30000);

	it('uses UCCI squares with rank 0 at Red home', () => {
		const g = new XiangqiGame();
		expect(g.pieceAt('e0')).toEqual({ square: 'e0', side: 'w', role: 'k' });
		expect(g.pieceAt('e9')).toEqual({ square: 'e9', side: 'b', role: 'k' });
		expect(g.coords('h2')).toEqual({ file: 7, rank: 2 });
		expect(g.squareAt(7, 2)).toBe('h2');
	});

	it('lets a cannon capture only by jumping one screen', () => {
		// Red cannon on b2, black pawn on b5 as screen, black pawn on b7.
		const g = new XiangqiGame('3k5/9/1p7/9/1p7/9/9/1C7/9/4K4 w - - 0 1');
		const tos = g.legalMovesFrom('b2').map((m) => m.to);
		expect(tos).toContain('b7');
		expect(tos).not.toContain('b5');
		const m = g.play('b2b7');
		expect(m?.captured?.role).toBe('p');
		expect(g.pieceAt('b5')?.role).toBe('p');
	});

	it('blocks the horse leg', () => {
		const open = new XiangqiGame('3k5/9/9/9/9/9/9/9/9/1N2K4 w - - 0 1');
		expect(
			open
				.legalMovesFrom('b0')
				.map((m) => m.to)
				.sort()
		).toEqual(['a2', 'c2', 'd1']);
		const blocked = new XiangqiGame('3k5/9/9/9/9/9/9/9/1P7/1N2K4 w - - 0 1');
		expect(blocked.legalMovesFrom('b0').map((m) => m.to)).toEqual(['d1']);
	});

	it('blocks the elephant eye and keeps elephants on their side', () => {
		const open = new XiangqiGame('3k5/9/9/9/9/9/P8/9/9/2B1K4 w - - 0 1');
		expect(
			open
				.legalMovesFrom('c0')
				.map((m) => m.to)
				.sort()
		).toEqual(['a2', 'e2']);
		const blocked = new XiangqiGame('3k5/9/9/9/9/9/P8/9/1P7/2B1K4 w - - 0 1');
		expect(blocked.legalMovesFrom('c0').map((m) => m.to)).toEqual(['e2']);
	});

	it('forbids moves that leave the generals facing', () => {
		// Red advisor on e1 is the only piece between the generals.
		const g = new XiangqiGame('4k4/9/9/9/9/9/9/9/4A4/4K4 w - - 0 1');
		const tos = g.legalMovesFrom('e1').map((m) => m.to);
		expect(tos).not.toContain('d2');
		expect(tos).not.toContain('f2');
		expect(g.play('e1d2')).toBeNull();
	});

	it('detects check and checkmate', () => {
		const g = new XiangqiGame('3k5/3R5/9/9/9/9/9/9/9/4K4 b - - 0 1');
		expect(g.status()).toMatchObject({ over: false, check: true });
		expect(g.checkedKing()).toBe('d9');
		const mate = new XiangqiGame('3k5/3R5/9/9/9/9/9/9/9/3RK4 b - - 0 1');
		expect(mate.status()).toMatchObject({
			over: true,
			winner: 'w',
			reason: 'checkmate',
			check: true
		});
		expect(mate.checkedKing()).toBe('d9');
		const stale = new XiangqiGame('3k5/R8/9/9/9/9/9/9/9/4K4 b - - 0 1');
		expect(stale.status()).toMatchObject({ over: true, winner: 'w', reason: 'stalemate' });
		const play = new XiangqiGame('3k5/9/9/9/9/9/9/9/9/3RK4 w - - 0 1');
		expect(play.play('d0d8')?.label).toBe('车六进八+');
		play.undo();
		expect(play.history()).toHaveLength(0);
	});

	it('records Chinese notation and undo restores FEN', () => {
		const g = new XiangqiGame();
		const start = g.fen();
		const m = g.play('h2e2');
		expect(m?.label).toBe('炮二平五');
		expect(g.turn()).toBe('b');
		g.undo();
		expect(g.fen()).toBe(start);
		expect(g.history()).toHaveLength(0);
	});
});
