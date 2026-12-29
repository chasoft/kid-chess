import { createGame } from '#lib/game/index.js';
import type { PlayedMove } from '#lib/game/types.js';
import type { GameType } from '#lib/types.js';

const FILES = 'abcdefghi';

export interface Step {
	fen: string;
	move: PlayedMove;
}

/**
 * Play a recorded library move from a position. Library games may run past the
 * app's draw rules (sixty-move, repetition), and a few hold odd recorded moves,
 * so when the rules refuse a move the piece is moved on the board anyway.
 * Returns null only when there is no piece to move.
 */
export function playRecorded(game: GameType, fen: string | null, uci: string): Step | null {
	const g = createGame(game, fen ?? undefined);
	const before = g.fen();
	const played = g.play(uci);
	if (played) return { fen: g.fen(), move: played };
	const from = uci.slice(0, 2);
	const to = uci.slice(2, 4);
	const piece = g.pieceAt(from);
	if (!piece || from === to || !g.coords(to)) return null;
	return {
		fen: forceMove(before, from, to, game, uci.slice(4, 5)),
		move: {
			uci,
			from,
			to,
			label: from + '-' + to,
			side: g.turn(),
			captured: g.pieceAt(to),
			castle: false,
			check: false
		}
	};
}

function expand(row: string): string[] {
	const out: string[] = [];
	for (const ch of row) {
		if (ch >= '0' && ch <= '9') out.push(...Array<string>(Number(ch)).fill(''));
		else out.push(ch);
	}
	return out;
}

function shrink(row: string[]): string {
	let out = '';
	let gap = 0;
	for (const ch of row) {
		if (!ch) gap++;
		else {
			if (gap) out += gap;
			gap = 0;
			out += ch;
		}
	}
	return out + (gap || '');
}

/** Move the piece at from to to in a FEN and give the turn to the other side. */
export function forceMove(
	fen: string,
	from: string,
	to: string,
	game: GameType,
	promo = ''
): string {
	const parts = fen.split(' ');
	const rows = parts[0].split('/').map(expand);
	const ranks = game === 'xiangqi' ? 10 : 8;
	const base = game === 'xiangqi' ? 0 : 1;
	const at = (sq: string) => ({ f: FILES.indexOf(sq[0]), r: ranks - 1 - (Number(sq[1]) - base) });
	const a = at(from);
	const b = at(to);
	let piece = rows[a.r]?.[a.f] ?? '';
	if (!piece) return fen;
	rows[a.r][a.f] = '';
	// En passant: a pawn moving diagonally onto an empty square removes the passed pawn.
	if (game === 'chess' && piece.toLowerCase() === 'p' && a.f !== b.f && !rows[b.r][b.f])
		rows[a.r][b.f] = '';
	if (game === 'chess' && promo) piece = piece === 'P' ? promo.toUpperCase() : promo.toLowerCase();
	// Castling: move the rook too.
	if (game === 'chess' && piece.toLowerCase() === 'k' && Math.abs(a.f - b.f) === 2) {
		const right = b.f > a.f;
		rows[a.r][right ? 5 : 3] = rows[a.r][right ? 7 : 0];
		rows[a.r][right ? 7 : 0] = '';
	}
	rows[b.r][b.f] = piece;
	const side = parts[1] === 'b' ? 'w' : 'b';
	return [rows.map(shrink).join('/'), side, '-', '-', '0', '1'].join(' ');
}
