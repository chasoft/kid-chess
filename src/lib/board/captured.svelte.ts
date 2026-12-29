import { normalizePieceStyle, type PieceStyleId } from './pieces.js';
// Loaded after startup; $state so captured icons re-render once the art arrives.
let art = $state.raw<typeof import('./piece-art.js') | null>(null);
export const pieceArtReady = import('./piece-art.js').then((m) => (art = m));
import type { Side } from '#lib/game/types.js';
import type { GameType } from '#lib/types.js';

export type ChessShortRole = 'q' | 'r' | 'b' | 'n' | 'p' | 'k';
export type XiangqiShortRole = 'r' | 'c' | 'n' | 'b' | 'a' | 'p' | 'k';

const CHESS_ROLE_MAP: Record<string, ChessShortRole> = {
	k: 'k',
	king: 'k',
	q: 'q',
	queen: 'q',
	r: 'r',
	rook: 'r',
	b: 'b',
	bishop: 'b',
	n: 'n',
	knight: 'n',
	p: 'p',
	pawn: 'p'
};

const XQ_ROLE_MAP: Record<string, XiangqiShortRole> = {
	k: 'k',
	king: 'k',
	general: 'k',
	r: 'r',
	rook: 'r',
	chariot: 'r',
	c: 'c',
	cannon: 'c',
	n: 'n',
	knight: 'n',
	horse: 'n',
	b: 'b',
	bishop: 'b',
	elephant: 'b',
	a: 'a',
	advisor: 'a',
	p: 'p',
	pawn: 'p',
	soldier: 'p'
};

const CHESS_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const XQ_VALUE: Record<string, number> = { p: 1, a: 2, b: 2, n: 4, c: 4.5, r: 9 };

const CHESS_ORDER: Record<string, number> = { q: 0, r: 1, b: 2, n: 3, p: 4, k: 5 };
const XQ_ORDER: Record<string, number> = { r: 0, c: 1, n: 2, b: 3, a: 4, p: 5, k: 6 };

const CHESS_NAME: Record<string, string> = {
	k: 'King',
	q: 'Queen',
	r: 'Rook',
	b: 'Bishop',
	n: 'Knight',
	p: 'Pawn'
};

const XQ_NAME: Record<string, string> = {
	k: 'General',
	r: 'Chariot',
	c: 'Cannon',
	n: 'Horse',
	b: 'Elephant',
	a: 'Advisor',
	p: 'Soldier'
};

export const XQ_GLYPH: Record<Side, Record<string, string>> = {
	w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
	b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' }
};

export function normalizeCapturedRole(gameType: GameType, role: string): string {
	const key = role.toLowerCase();
	return gameType === 'xiangqi' ? (XQ_ROLE_MAP[key] ?? key) : (CHESS_ROLE_MAP[key] ?? key);
}

export function sortCaptured(gameType: GameType, roles: readonly string[]): string[] {
	const order = gameType === 'xiangqi' ? XQ_ORDER : CHESS_ORDER;
	return roles
		.map((r) => normalizeCapturedRole(gameType, r))
		.sort((a, b) => (order[a] ?? 99) - (order[b] ?? 99));
}

export function capturedMaterialSum(gameType: GameType, roles: readonly string[]): number {
	const table = gameType === 'xiangqi' ? XQ_VALUE : CHESS_VALUE;
	let total = 0;
	for (const r of roles) {
		total += table[normalizeCapturedRole(gameType, r)] ?? 0;
	}
	return total;
}

/** Key like "wQ" or "bP" for `pieceSvg(style, key)`. */
export function capturedChessPieceKey(side: Side, role: string): string {
	const short = normalizeCapturedRole('chess', role);
	return side + short.toUpperCase();
}

export function capturedPieceLabel(gameType: GameType, side: Side, role: string): string {
	const short = normalizeCapturedRole(gameType, role);
	const sideLabel =
		gameType === 'xiangqi' ? (side === 'w' ? 'Red' : 'Black') : side === 'w' ? 'White' : 'Black';
	const pieceLabel = (gameType === 'xiangqi' ? XQ_NAME : CHESS_NAME)[short] ?? short;
	return `${sideLabel} ${pieceLabel}`;
}

export function capturedXiangqiGlyph(side: Side, role: string): string {
	const short = normalizeCapturedRole('xiangqi', role);
	return XQ_GLYPH[side][short] ?? short;
}

const dataUrlCache: Record<string, string> = {};

/** Data URL for an SVG chess piece icon matching the selected piece style. */
export function capturedChessPieceUrl(style: PieceStyleId, side: Side, role: string): string {
	const norm = normalizePieceStyle(style);
	const key = capturedChessPieceKey(side, role);
	const cacheKey = `${norm}:${key}`;
	const hit = dataUrlCache[cacheKey];
	if (hit) return hit;
	if (!art) return '';
	const svg = art.pieceSvg(norm, key) ?? '';
	const url = svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : '';
	dataUrlCache[cacheKey] = url;
	return url;
}
