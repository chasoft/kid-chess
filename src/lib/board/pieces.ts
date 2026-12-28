// International Chess piece styles. All sets come from lichess-org/lila (public/piece)
// under licenses that allow redistribution; see each piece-sets module for credits.
import { SVG as cburnett } from './piece-sets/cburnett.js';
import { SVG as chessnut } from './piece-sets/chessnut.js';
import { SVG as fantasy } from './piece-sets/fantasy.js';
import { SVG as merida } from './piece-sets/merida.js';
import { SVG as totoy } from './piece-sets/totoy.js';

export const PIECE_KEYS = [
	'wK',
	'wQ',
	'wR',
	'wB',
	'wN',
	'wP',
	'bK',
	'bQ',
	'bR',
	'bB',
	'bN',
	'bP'
] as const;
export type PieceKey = (typeof PIECE_KEYS)[number];

export const PIECE_STYLE_IDS = ['cburnett', 'merida', 'chessnut', 'totoy', 'fantasy'] as const;
export type PieceStyleId = (typeof PIECE_STYLE_IDS)[number];

export const PIECE_STYLE_KEY = 'kid-chess-piece-style';
export const DEFAULT_PIECE_STYLE: PieceStyleId = 'cburnett';

export interface PieceStyleInfo {
	id: PieceStyleId;
	name: string;
	tagline: string;
}

export const PIECE_STYLES: PieceStyleInfo[] = [
	{ id: 'cburnett', name: 'Classic', tagline: 'Lichess Staunton' },
	{ id: 'merida', name: 'Merida', tagline: 'Tournament classic' },
	{ id: 'chessnut', name: 'Chessnut', tagline: 'Bold clean outlines' },
	{ id: 'totoy', name: 'Totoy', tagline: 'Playful rounded shapes' },
	{ id: 'fantasy', name: 'Fantasy', tagline: 'Ornate carved look' }
];

export const PIECE_SET_SVG: Record<PieceStyleId, Record<string, string>> = {
	cburnett,
	merida,
	chessnut,
	totoy,
	fantasy
};

/** Default Classic set, kept for callers that only need one set. */
export const CHESS_PIECE_SVG = cburnett;

export function isPieceStyleId(value: unknown): value is PieceStyleId {
	return typeof value === 'string' && (PIECE_STYLE_IDS as readonly string[]).includes(value);
}

export function normalizePieceStyle(value: unknown): PieceStyleId {
	return isPieceStyleId(value) ? value : DEFAULT_PIECE_STYLE;
}

/** SVG markup for a piece, falling back to the Classic set for unknown styles. */
export function pieceSvg(style: unknown, key: string): string | undefined {
	return PIECE_SET_SVG[normalizePieceStyle(style)][key] ?? cburnett[key];
}

export function readStoredPieceStyle(storage: Pick<Storage, 'getItem'> | undefined): PieceStyleId {
	try {
		return normalizePieceStyle(storage?.getItem(PIECE_STYLE_KEY));
	} catch {
		return DEFAULT_PIECE_STYLE;
	}
}

export function readPieceStyle(root: HTMLElement = document.documentElement): PieceStyleId {
	return normalizePieceStyle(root.getAttribute('data-piece-style'));
}

export function applyPieceStyle(
	style: PieceStyleId,
	root: HTMLElement = document.documentElement,
	storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage
): void {
	root.setAttribute('data-piece-style', style);
	try {
		storage?.setItem(PIECE_STYLE_KEY, style);
	} catch {
		// Storage can be unavailable (private mode); the style still applies for this visit.
	}
}
