/**
 * Shogi pieces drawn on a canvas, pointing up. The board turns the far side's pieces round.
 * The kids' style shows how a piece moves; the kanji style shows its Japanese name.
 */

type Step = readonly [number, number];

const N: Step = [0, -1];
const S: Step = [0, 1];
const E: Step = [1, 0];
const W: Step = [-1, 0];
const NE: Step = [1, -1];
const NW: Step = [-1, -1];
const SE: Step = [1, 1];
const SW: Step = [-1, 1];
const ORTHOGONAL = [N, S, E, W];
const DIAGONAL = [NE, NW, SE, SW];
const GOLD = [N, NE, NW, E, W, S];

/** One-square steps and long-range slides, seen by the piece's owner. */
export const SHOGI_MOVES: Record<string, { steps: Step[]; slides: Step[] }> = {
	pawn: { steps: [N], slides: [] },
	lance: { steps: [], slides: [N] },
	knight: {
		steps: [
			[-1, -2],
			[1, -2]
		],
		slides: []
	},
	silver: { steps: [N, NE, NW, SE, SW], slides: [] },
	gold: { steps: GOLD, slides: [] },
	bishop: { steps: [], slides: DIAGONAL },
	rook: { steps: [], slides: ORTHOGONAL },
	king: { steps: [...ORTHOGONAL, ...DIAGONAL], slides: [] },
	tokin: { steps: GOLD, slides: [] },
	promotedlance: { steps: GOLD, slides: [] },
	promotedknight: { steps: GOLD, slides: [] },
	promotedsilver: { steps: GOLD, slides: [] },
	horse: { steps: ORTHOGONAL, slides: DIAGONAL },
	dragon: { steps: DIAGONAL, slides: ORTHOGONAL }
};

export const SHOGI_KANJI: Record<string, string> = {
	pawn: '歩',
	lance: '香',
	knight: '桂',
	silver: '銀',
	gold: '金',
	bishop: '角',
	rook: '飛',
	king: '王',
	tokin: 'と',
	promotedlance: '杏',
	promotedknight: '圭',
	promotedsilver: '全',
	horse: '馬',
	dragon: '龍'
};

const PROMOTED = ['tokin', 'promotedlance', 'promotedknight', 'promotedsilver', 'horse', 'dragon'];

/** How much of its square each piece fills: stronger pieces are a little bigger. */
const SIZE: Record<string, number> = { king: 1, rook: 0.97, bishop: 0.97, pawn: 0.88, tokin: 0.88 };

export function drawShogiPiece(
	ctx: CanvasRenderingContext2D,
	px: number,
	role: string,
	kanji: boolean
): void {
	const k = SIZE[role] ?? 0.93;
	ctx.save();
	ctx.translate(px / 2, px / 2);
	ctx.scale((px / 100) * k, (px / 100) * k);

	ctx.beginPath();
	ctx.moveTo(0, -46);
	ctx.lineTo(31, -31);
	ctx.lineTo(42, 46);
	ctx.lineTo(-42, 46);
	ctx.lineTo(-31, -31);
	ctx.closePath();
	ctx.shadowColor = 'rgba(15, 23, 42, 0.35)';
	ctx.shadowBlur = px * 0.05;
	ctx.shadowOffsetY = px * 0.03;
	const wood = ctx.createLinearGradient(0, -46, 0, 46);
	wood.addColorStop(0, '#fff1cc');
	wood.addColorStop(1, '#f5cf85');
	ctx.fillStyle = wood;
	ctx.fill();
	ctx.shadowColor = 'transparent';
	ctx.lineWidth = 3;
	ctx.strokeStyle = '#8a5a24';
	ctx.stroke();

	const ink = PROMOTED.includes(role) ? '#c01c28' : '#2b1a0a';
	ctx.fillStyle = ink;
	ctx.strokeStyle = ink;
	if (kanji) {
		ctx.font = '700 52px "KaiTi", "Kaiti SC", "Noto Serif CJK JP", "Hiragino Mincho ProN", serif';
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		ctx.fillText(SHOGI_KANJI[role] ?? '?', 0, 9);
	} else {
		drawMoves(ctx, role);
	}
	ctx.restore();
}

function drawMoves(ctx: CanvasRenderingContext2D, role: string): void {
	const move = SHOGI_MOVES[role];
	if (!move) return;
	const cy = 10;
	const gap = 19;
	const dot = (x: number, y: number, r: number) => {
		ctx.beginPath();
		ctx.arc(x, y, r, 0, Math.PI * 2);
		ctx.fill();
	};
	const knight = role === 'knight';
	const middle = knight ? cy + 16 : cy;

	ctx.lineCap = 'round';
	ctx.lineWidth = 6;
	for (const [dx, dy] of move.slides) {
		const len = Math.hypot(dx, dy);
		const ux = dx / len;
		const uy = dy / len;
		const reach = dx && dy ? 35 : 31;
		const tx = ux * reach;
		const ty = cy + uy * reach;
		ctx.beginPath();
		ctx.moveTo(0, cy);
		ctx.lineTo(tx - ux * 7, ty - uy * 7);
		ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(tx, ty);
		ctx.lineTo(tx - ux * 11 - uy * 7, ty - uy * 11 + ux * 7);
		ctx.lineTo(tx - ux * 11 + uy * 7, ty - uy * 11 - ux * 7);
		ctx.closePath();
		ctx.fill();
	}
	for (const [dx, dy] of move.steps) dot(dx * gap, middle + dy * (knight ? 21 : gap), 7);

	// The piece itself: a ring, filled gold for the generals that lead.
	ctx.beginPath();
	ctx.arc(0, middle, role === 'king' ? 10 : 7.5, 0, Math.PI * 2);
	ctx.fillStyle = role === 'king' || role === 'gold' ? '#f59e0b' : '#fff8e6';
	ctx.fill();
	ctx.lineWidth = 3.5;
	ctx.stroke();
}

/** A square canvas holding one piece. */
export function shogiPieceCanvas(px: number, role: string, kanji: boolean): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = px;
	canvas.height = px;
	const ctx = canvas.getContext('2d');
	if (ctx) drawShogiPiece(ctx, px, role, kanji);
	return canvas;
}
