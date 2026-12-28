// Xiangqi piece styles, board styles and the standard starting-position markers.
// Pieces are drawn procedurally (no third-party art), so every style is self-contained.

export type XiangqiSide = 'w' | 'b';

export const XIANGQI_ROLES = ['k', 'a', 'b', 'n', 'r', 'c', 'p'] as const;
export type XiangqiRole = (typeof XIANGQI_ROLES)[number];

export const XIANGQI_PIECE_KEYS = [
	'rK',
	'rA',
	'rB',
	'rN',
	'rR',
	'rC',
	'rP',
	'bK',
	'bA',
	'bB',
	'bN',
	'bR',
	'bC',
	'bP'
] as const;
export type XiangqiPieceKey = (typeof XIANGQI_PIECE_KEYS)[number];

export const XIANGQI_GLYPH: Record<XiangqiSide, Record<XiangqiRole, string>> = {
	w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
	b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' }
};

/** Short English names for kids learning Xiangqi. */
export const XIANGQI_LABEL: Record<XiangqiRole, string> = {
	k: 'GEN',
	a: 'ADV',
	b: 'ELE',
	n: 'HOR',
	r: 'CAR',
	c: 'CAN',
	p: 'SOL'
};

export const XIANGQI_FONT =
	'"KaiTi", "STKaiti", "Kaiti SC", "DFKai-SB", "Noto Serif TC", "Noto Serif SC", "Songti SC", Georgia, serif';
const SANS_FONT =
	'system-ui, -apple-system, "Segoe UI", "Noto Sans CJK SC", "PingFang SC", sans-serif';

// ---------- piece styles ----------

export const XIANGQI_PIECE_STYLE_IDS = [
	'classic-wood',
	'lacquer',
	'porcelain',
	'kid-friendly'
] as const;
export type XiangqiPieceStyleId = (typeof XIANGQI_PIECE_STYLE_IDS)[number];
export const XIANGQI_PIECE_STYLE_KEY = 'kid-chess-xiangqi-piece-style';
export const DEFAULT_XIANGQI_PIECE_STYLE: XiangqiPieceStyleId = 'classic-wood';

export const XIANGQI_PIECE_STYLES: { id: XiangqiPieceStyleId; name: string; tagline: string }[] = [
	{ id: 'classic-wood', name: 'Classic Wood', tagline: 'Carved warm wood' },
	{ id: 'lacquer', name: 'Red & Black Lacquer', tagline: 'Bold tournament discs' },
	{ id: 'porcelain', name: 'Porcelain Clean', tagline: 'Flat modern ivory' },
	{ id: 'kid-friendly', name: 'Kid Dual-Label', tagline: 'Character + English' }
];

export function isXiangqiPieceStyleId(value: unknown): value is XiangqiPieceStyleId {
	return (
		typeof value === 'string' && (XIANGQI_PIECE_STYLE_IDS as readonly string[]).includes(value)
	);
}

export function normalizeXiangqiPieceStyle(value: unknown): XiangqiPieceStyleId {
	return isXiangqiPieceStyleId(value) ? value : DEFAULT_XIANGQI_PIECE_STYLE;
}

// ---------- board styles ----------

export const XIANGQI_BOARD_STYLE_IDS = ['double-frame', 'minimal'] as const;
export type XiangqiBoardStyleId = (typeof XIANGQI_BOARD_STYLE_IDS)[number];
export const XIANGQI_BOARD_STYLE_KEY = 'kid-chess-xiangqi-board-style';
export const DEFAULT_XIANGQI_BOARD_STYLE: XiangqiBoardStyleId = 'double-frame';

export const XIANGQI_BOARD_STYLES: { id: XiangqiBoardStyleId; name: string; tagline: string }[] = [
	{ id: 'double-frame', name: 'Classic Frame', tagline: 'Thick double border' },
	{ id: 'minimal', name: 'Clean Minimal', tagline: 'Single thin line' }
];

export function isXiangqiBoardStyleId(value: unknown): value is XiangqiBoardStyleId {
	return (
		typeof value === 'string' && (XIANGQI_BOARD_STYLE_IDS as readonly string[]).includes(value)
	);
}

export function normalizeXiangqiBoardStyle(value: unknown): XiangqiBoardStyleId {
	return isXiangqiBoardStyleId(value) ? value : DEFAULT_XIANGQI_BOARD_STYLE;
}

// ---------- storage + <html> data attributes ----------

type Reader = Pick<Storage, 'getItem'> | undefined;
type Writer = Pick<Storage, 'setItem'> | undefined;

function readStored<T>(storage: Reader, key: string, normalize: (v: unknown) => T): T {
	try {
		return normalize(storage?.getItem(key));
	} catch {
		return normalize(undefined);
	}
}

function apply(value: string, attr: string, key: string, root: HTMLElement, storage: Writer): void {
	root.setAttribute(attr, value);
	try {
		storage?.setItem(key, value);
	} catch {
		// Storage can be unavailable (private mode); the style still applies for this visit.
	}
}

export const readStoredXiangqiPieceStyle = (storage: Reader): XiangqiPieceStyleId =>
	readStored(storage, XIANGQI_PIECE_STYLE_KEY, normalizeXiangqiPieceStyle);
export const readStoredXiangqiBoardStyle = (storage: Reader): XiangqiBoardStyleId =>
	readStored(storage, XIANGQI_BOARD_STYLE_KEY, normalizeXiangqiBoardStyle);

export const readXiangqiPieceStyle = (root: HTMLElement = document.documentElement) =>
	normalizeXiangqiPieceStyle(root.getAttribute('data-xiangqi-piece-style'));
export const readXiangqiBoardStyle = (root: HTMLElement = document.documentElement) =>
	normalizeXiangqiBoardStyle(root.getAttribute('data-xiangqi-board-style'));

export const applyXiangqiPieceStyle = (
	style: XiangqiPieceStyleId,
	root: HTMLElement = document.documentElement,
	storage: Writer = globalThis.localStorage
) => apply(style, 'data-xiangqi-piece-style', XIANGQI_PIECE_STYLE_KEY, root, storage);

export const applyXiangqiBoardStyle = (
	style: XiangqiBoardStyleId,
	root: HTMLElement = document.documentElement,
	storage: Writer = globalThis.localStorage
) => apply(style, 'data-xiangqi-board-style', XIANGQI_BOARD_STYLE_KEY, root, storage);

// ---------- special position markers (炮兵卒位) ----------

/** The 14 standard starting positions: 4 cannons and 10 soldiers, as [col, row]. */
export const XIANGQI_MARK_POINTS: readonly (readonly [number, number])[] = [
	[1, 2],
	[7, 2],
	[1, 7],
	[7, 7],
	[0, 3],
	[2, 3],
	[4, 3],
	[6, 3],
	[8, 3],
	[0, 6],
	[2, 6],
	[4, 6],
	[6, 6],
	[8, 6]
];

export type MarkCorner = 'tl' | 'tr' | 'bl' | 'br';

/** Corners drawn around a marker; edge columns only get the inward side. */
export function markCorners(col: number): MarkCorner[] {
	if (col === 0) return ['tr', 'br'];
	if (col === 8) return ['tl', 'bl'];
	return ['tl', 'tr', 'bl', 'br'];
}

export interface MarkSegment {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

/**
 * Line segments for every L-tick. X/Y map grid coordinates to pixels.
 * Gap from the intersection is 0.1 cell, arm length 0.155 cell.
 */
export function xiangqiMarkSegments(
	cell: number,
	X: (col: number) => number,
	Y: (row: number) => number
): MarkSegment[] {
	const d = Math.max(3, cell * 0.1);
	const arm = Math.max(5.5, cell * 0.155);
	const out: MarkSegment[] = [];
	for (const [col, row] of XIANGQI_MARK_POINTS) {
		const cx = X(col);
		const cy = Y(row);
		for (const corner of markCorners(col)) {
			const sx = corner[1] === 'l' ? -1 : 1;
			const sy = corner[0] === 't' ? -1 : 1;
			out.push({ x1: cx + sx * (d + arm), y1: cy + sy * d, x2: cx + sx * d, y2: cy + sy * d });
			out.push({ x1: cx + sx * d, y1: cy + sy * d, x2: cx + sx * d, y2: cy + sy * (d + arm) });
		}
	}
	return out;
}

// ---------- piece SVG ----------

export interface XiangqiInk {
	red?: string;
	black?: string;
	rim?: string;
}

const n = (v: number) => Math.round(v * 100) / 100;

function circle(x: number, y: number, rad: number, attrs: string): string {
	return '<circle cx="' + n(x) + '" cy="' + n(y) + '" r="' + n(rad) + '" ' + attrs + '/>';
}

function text(
	content: string,
	x: number,
	y: number,
	size: number,
	fill: string,
	font = XIANGQI_FONT,
	extra = ''
): string {
	return (
		'<text x="' +
		n(x) +
		'" y="' +
		n(y) +
		'" font-family=\'' +
		font +
		'\' font-size="' +
		n(size) +
		'" font-weight="700" text-anchor="middle" dominant-baseline="central" fill="' +
		fill +
		'"' +
		extra +
		'>' +
		content +
		'</text>'
	);
}

function arc(cx: number, cy: number, rad: number, a0: number, a1: number): string {
	const x0 = cx + rad * Math.cos(a0);
	const y0 = cy + rad * Math.sin(a0);
	const x1 = cx + rad * Math.cos(a1);
	const y1 = cy + rad * Math.sin(a1);
	return 'M' + n(x0) + ' ' + n(y0) + ' A' + n(rad) + ' ' + n(rad) + ' 0 0 1 ' + n(x1) + ' ' + n(y1);
}

/**
 * SVG markup for one Xiangqi piece. Geometry matches the original canvas drawing:
 * 118x118 box, disc centre (59, 56.05), radius 45.2. classic-wood uses the theme ink and rim.
 */
export function xiangqiPieceSvg(
	style: unknown,
	side: XiangqiSide,
	role: string,
	theme: XiangqiInk = {}
): string {
	const s = normalizeXiangqiPieceStyle(style);
	const rl = role.toLowerCase();
	const r0 = ((XIANGQI_ROLES as readonly string[]).includes(rl) ? rl : 'k') as XiangqiRole;
	const glyph = XIANGQI_GLYPH[side][r0];
	const red = side === 'w';
	const cx = 59;
	const cy = 56.05;
	const r = 45.2;
	const id = 'xq-' + s + '-' + side + '-' + r0;
	const open =
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 118 118" width="118" height="118">';
	const end = '</svg>';

	if (s === 'classic-wood') {
		const ink = red ? (theme.red ?? '#b51d1d') : (theme.black ?? '#18232c');
		const rim = theme.rim ?? '#7d5027';
		const faceR = r * 0.92;
		return (
			open +
			'<defs>' +
			'<linearGradient id="' +
			id +
			'-rim" gradientUnits="userSpaceOnUse" x1="' +
			n(cx - r) +
			'" y1="' +
			n(cy - r * 0.2) +
			'" x2="' +
			n(cx + r) +
			'" y2="' +
			n(cy + r * 1.1) +
			'"><stop offset="0" stop-color="#c69963"/><stop offset="0.5" stop-color="' +
			rim +
			'"/><stop offset="1" stop-color="#4a2e14"/></linearGradient>' +
			'<linearGradient id="' +
			id +
			'-bev" gradientUnits="userSpaceOnUse" x1="' +
			n(cx - r) +
			'" y1="' +
			n(cy - r) +
			'" x2="' +
			n(cx + r) +
			'" y2="' +
			n(cy + r) +
			'"><stop offset="0" stop-color="#f3dfb9"/><stop offset="0.45" stop-color="#d5ae78"/><stop offset="1" stop-color="#8c5d2f"/></linearGradient>' +
			'<radialGradient id="' +
			id +
			'-face" gradientUnits="userSpaceOnUse" cx="' +
			n(cx - r * 0.28) +
			'" cy="' +
			n(cy - r * 0.3) +
			'" r="' +
			n(faceR) +
			'"><stop offset="0" stop-color="#fffdf7"/><stop offset="0.55" stop-color="#faedd4"/><stop offset="0.88" stop-color="#ebd3aa"/><stop offset="1" stop-color="#d8b784"/></radialGradient>' +
			'<filter id="' +
			id +
			'-sh" x="-40%" y="-40%" width="180%" height="190%"><feGaussianBlur stdDeviation="' +
			n((r * 0.22) / 2) +
			'"/></filter>' +
			'</defs>' +
			circle(
				cx,
				cy + r * 0.07 + r * 0.14,
				r * 0.99,
				'fill="' + rim + '" opacity="0.55" filter="url(#' + id + '-sh)"'
			) +
			circle(cx, cy + r * 0.085, r, 'fill="url(#' + id + '-rim)"') +
			circle(cx, cy, r, 'fill="url(#' + id + '-bev)"') +
			circle(cx, cy, faceR, 'fill="url(#' + id + '-face)"') +
			'<path d="' +
			arc(cx, cy, faceR * 0.96, Math.PI * 1.12, Math.PI * 1.88) +
			'" fill="none" stroke="rgba(255,255,255,0.7)" stroke-width="' +
			n(Math.max(1.2, r * 0.04)) +
			'"/>' +
			circle(
				cx,
				cy + Math.max(1, r * 0.025),
				r * 0.79,
				'fill="none" stroke="rgba(255,255,255,0.62)" stroke-width="' +
					n(Math.max(1.5, r * 0.072)) +
					'"'
			) +
			circle(
				cx,
				cy,
				r * 0.79,
				'fill="none" stroke="' +
					ink +
					'" stroke-opacity="0.92" stroke-width="' +
					n(Math.max(1.6, r * 0.074)) +
					'"'
			) +
			circle(
				cx,
				cy,
				r * 0.695,
				'fill="none" stroke="' +
					ink +
					'" stroke-opacity="0.35" stroke-width="' +
					n(Math.max(0.8, r * 0.026)) +
					'"'
			) +
			text(glyph, cx, cy + r * 0.055 + Math.max(1, r * 0.03), r * 1.13, 'rgba(255,255,255,0.65)') +
			text(glyph, cx, cy + r * 0.045, r * 1.13, ink) +
			end
		);
	}

	const shadow = circle(cx, cy + r * 0.09, r * 0.98, 'fill="rgba(24,14,6,0.2)"');

	if (s === 'lacquer') {
		const body = red ? '#b3161b' : '#1f2124';
		const hi = red ? '#d8322f' : '#3c4046';
		const edge = red ? '#6e0b0e' : '#08090a';
		const gold = '#f4dda2';
		return (
			open +
			'<defs><radialGradient id="' +
			id +
			'-b" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="' +
			hi +
			'"/><stop offset="0.7" stop-color="' +
			body +
			'"/><stop offset="1" stop-color="' +
			edge +
			'"/></radialGradient></defs>' +
			circle(cx, cy + r * 0.1, r, 'fill="' + edge + '"') +
			shadow +
			circle(
				cx,
				cy,
				r,
				'fill="url(#' + id + '-b)" stroke="' + edge + '" stroke-width="' + n(r * 0.045) + '"'
			) +
			circle(
				cx,
				cy,
				r * 0.8,
				'fill="none" stroke="' + gold + '" stroke-width="' + n(r * 0.06) + '"'
			) +
			circle(
				cx,
				cy,
				r * 0.7,
				'fill="none" stroke="' + gold + '" stroke-opacity="0.5" stroke-width="' + n(r * 0.022) + '"'
			) +
			text(glyph, cx + r * 0.015, cy + r * 0.06, r * 1.08, 'rgba(0,0,0,0.35)') +
			text(glyph, cx, cy + r * 0.03, r * 1.08, gold) +
			end
		);
	}

	if (s === 'porcelain') {
		const ink = red ? '#c8202a' : '#2b3a55';
		return (
			open +
			shadow +
			circle(cx, cy, r, 'fill="#fffdf8" stroke="#d6d0c3" stroke-width="' + n(r * 0.035) + '"') +
			circle(
				cx,
				cy,
				r * 0.86,
				'fill="none" stroke="' + ink + '" stroke-width="' + n(r * 0.055) + '"'
			) +
			circle(
				cx,
				cy,
				r * 0.75,
				'fill="none" stroke="' + ink + '" stroke-width="' + n(r * 0.022) + '"'
			) +
			text(glyph, cx, cy + r * 0.03, r * 1.02, ink, SANS_FONT) +
			end
		);
	}

	// kid-friendly: ivory disc, coloured rim, character on top and English label below.
	const rim = red ? '#c8202a' : '#1f5f63';
	return (
		open +
		shadow +
		circle(
			cx,
			cy,
			r * 0.94,
			'fill="#fff8ea" stroke="' + rim + '" stroke-width="' + n(r * 0.12) + '"'
		) +
		circle(
			cx,
			cy,
			r * 0.8,
			'fill="none" stroke="' + rim + '" stroke-opacity="0.3" stroke-width="' + n(r * 0.022) + '"'
		) +
		text(glyph, cx, cy - r * 0.2, r * 0.9, rim) +
		text(
			XIANGQI_LABEL[r0],
			cx,
			cy + r * 0.46,
			r * 0.34,
			rim,
			SANS_FONT,
			' letter-spacing="' + n(r * 0.03) + '"'
		).replace('font-weight="700"', 'font-weight="800"') +
		end
	);
}

export function xiangqiPieceDataUrl(
	style: unknown,
	side: XiangqiSide,
	role: string,
	theme?: XiangqiInk
): string {
	return (
		'data:image/svg+xml;charset=utf-8,' +
		encodeURIComponent(xiangqiPieceSvg(style, side, role, theme))
	);
}
