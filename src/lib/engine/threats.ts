import { attacks } from 'chessops/attacks';
import { Chess } from 'chessops/chess';
import { parseFen } from 'chessops/fen';
import { makeSquare } from 'chessops/util';
import { isAttacked, parseFen as parseXqFen, squareName } from '@pikafish-js/rules';
import type { Side } from '#lib/game/types.js';
import type { GameType } from '#lib/types.js';

const CHESS_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

/**
 * Friendly pieces of `side` that are in danger: attacked and undefended, or
 * attacked by a cheaper enemy piece. Kings are skipped (check has its own glow).
 */
export function hangingPieces(gameType: GameType, fen: string, side: Side): string[] {
	if (gameType === 'xiangqi') return xiangqiHanging(fen, side);
	if (gameType === 'chess') return chessHanging(fen, side);
	return [];
}

function chessHanging(fen: string, side: Side): string[] {
	const pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
	const board = pos.board;
	const color = side === 'w' ? 'white' : 'black';
	const out: string[] = [];
	for (const [sq, piece] of board) {
		if (piece.color !== color || piece.role === 'king') continue;
		let cheapest = Infinity;
		let defended = false;
		for (const [from, attacker] of board) {
			if (from === sq) continue;
			if (!attacks(attacker, from, board.occupied).has(sq)) continue;
			if (attacker.color === color) defended = true;
			else cheapest = Math.min(cheapest, CHESS_VALUE[attacker.role]);
		}
		if (cheapest === Infinity) continue;
		if (!defended || cheapest < CHESS_VALUE[piece.role]) out.push(makeSquare(sq));
	}
	return out;
}

function xiangqiHanging(fen: string, side: Side): string[] {
	const { board } = parseXqFen(fen);
	const foe: Side = side === 'w' ? 'b' : 'w';
	const out: string[] = [];
	board.forEach((row, rank) => {
		row.forEach((piece, file) => {
			if (!piece || piece.color !== side || piece.type === 'k') return;
			const target = { file, rank };
			if (!isAttacked(board, target, foe)) return;
			// Lift the piece so friends that defended it can be seen.
			const copy = board.map((r) => [...r]);
			copy[rank][file] = null;
			if (!isAttacked(copy, target, side)) out.push(squareName(target));
		});
	});
	return out;
}
