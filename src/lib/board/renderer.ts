import {
	Application,
	Container,
	Graphics,
	Sprite,
	Text,
	Texture,
	type FederatedPointerEvent
} from 'pixi.js';
import type { GameType } from '#lib/types.js';
import type { PieceView, Side } from '#lib/game/types.js';
import { CHESS_PIECE_SVG } from './pieces.js';

export interface BoardState {
	gameType: GameType;
	files: number;
	ranks: number;
	intersections: boolean;
	pieces: PieceView[];
	selected: string | null;
	targets: { to: string; capture: boolean }[];
	lastMove: { from: string; to: string } | null;
	checkedKing: string | null;
	flipped: boolean;
	/** Optional arrow overlay, e.g. an engine hint. */
	hintArrow?: { from: string; to: string } | null;
	/** Friendly pieces in danger, drawn with an amber warning ring. */
	threats?: string[];
	/** Changes whenever a new move lands, so the renderer can animate it. */
	ply: number;
	over: boolean;
}

export interface BoardCallbacks {
	onTap(square: string): void;
	onDrop(from: string, to: string): void;
}

interface Theme {
	light: string;
	dark: string;
	line: string;
	xqBoard: string;
	xqLine: string;
	xqFrame: string;
	accent: string;
	danger: string;
}

interface Anim {
	square: string;
	fromX: number;
	fromY: number;
	start: number;
}

interface Particle {
	x: number;
	y: number;
	vx: number;
	vy: number;
	life: number;
	max: number;
	color: string;
	size: number;
	gravity: number;
	spin: number;
}

const FILES = 'abcdefghi';
const MOVE_MS = 200;
const CONFETTI = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#f97316'];

export const XIANGQI_GLYPH: Record<Side, Record<string, string>> = {
	w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
	b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' }
};

function readTheme(): Theme {
	const s = getComputedStyle(document.documentElement);
	const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
	return {
		light: v('--board-light', '#f0d9b5'),
		dark: v('--board-dark', '#b58863'),
		line: v('--board-line', '#5a3a22'),
		xqBoard: v('--xq-board', '#ecc98e'),
		xqLine: v('--xq-line', '#4a2e16'),
		xqFrame: v('--xq-frame', '#b6854d'),
		accent: v('--accent', '#8b5a2b'),
		danger: v('--danger', '#dc2626')
	};
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

const pieceImages = new Map<string, HTMLImageElement>();
let pieceImagesPromise: Promise<void> | null = null;

function preloadPieceImages(): Promise<void> {
	if (pieceImagesPromise) return pieceImagesPromise;
	pieceImagesPromise = Promise.all(
		Object.entries(CHESS_PIECE_SVG).map(
			([key, svg]) =>
				new Promise<void>((resolve) => {
					const img = new Image();
					img.onload = () => {
						pieceImages.set(key, img);
						resolve();
					};
					img.onerror = () => resolve();
					img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
				})
		)
	).then(() => {});
	return pieceImagesPromise;
}

export class BoardRenderer {
	private app = new Application();
	private host: HTMLElement;
	private cb: BoardCallbacks;
	private state: BoardState | null = null;
	private theme = readTheme();

	private boardLayer = new Container();
	private markLayer = new Container();
	private pieceLayer = new Container();
	private fxLayer = new Container();
	private boardG = new Graphics();
	private markG = new Graphics();
	private fxG = new Graphics();
	private sprites = new Map<string, Container>();
	private textureCache = new Map<string, Texture>();

	private cell = 40;
	private pad = 0;
	private width = 0;
	private height = 0;
	private anim: Anim | null = null;
	private particles: Particle[] = [];
	private celebrated = false;
	private time = 0;

	private press: { square: string; x: number; y: number; id: number; dragging: boolean } | null =
		null;
	private dragGhost: Container | null = null;

	private resizeObs: ResizeObserver;
	private themeObs: MutationObserver;
	private destroyed = false;

	constructor(host: HTMLElement, cb: BoardCallbacks) {
		this.host = host;
		this.cb = cb;
		this.resizeObs = new ResizeObserver(() => this.layout());
		this.themeObs = new MutationObserver(() => {
			this.theme = readTheme();
			this.redrawAll();
		});
	}

	async init(): Promise<void> {
		const opts = {
			antialias: true,
			resolution: Math.min(window.devicePixelRatio || 1, 2),
			autoDensity: true,
			backgroundAlpha: 0,
			preference: 'webgpu' as const
		};
		await preloadPieceImages();
		try {
			await this.app.init(opts);
		} catch {
			this.app = new Application();
			await this.app.init({ ...opts, preference: 'webgl' });
		}
		if (this.destroyed) {
			this.app.destroy(true, { children: true });
			return;
		}
		const canvas = this.app.canvas;
		canvas.style.display = 'block';
		canvas.style.touchAction = 'none';
		canvas.setAttribute('data-testid', 'board-canvas');
		this.host.appendChild(canvas);

		this.boardLayer.addChild(this.boardG);
		this.markLayer.addChild(this.markG);
		this.fxLayer.addChild(this.fxG);
		this.app.stage.addChild(this.boardLayer, this.markLayer, this.pieceLayer, this.fxLayer);
		this.app.stage.eventMode = 'static';
		this.app.stage.on('pointerdown', (e: FederatedPointerEvent) => this.down(e));
		this.app.stage.on('pointermove', (e: FederatedPointerEvent) => this.move(e));
		this.app.stage.on('pointerup', (e: FederatedPointerEvent) => this.up(e));
		this.app.stage.on('pointerupoutside', (e: FederatedPointerEvent) => this.up(e));
		this.app.stage.on('pointercancel', () => this.cancelPress());

		this.resizeObs.observe(this.host);
		this.themeObs.observe(document.documentElement, {
			attributes: true,
			attributeFilter: ['data-theme']
		});
		this.app.ticker.add((t) => this.tick(t.deltaMS));
		this.layout();
	}

	destroy(): void {
		this.destroyed = true;
		this.resizeObs.disconnect();
		this.themeObs.disconnect();
		for (const tex of this.textureCache.values()) tex.destroy(true);
		this.textureCache.clear();
		if (this.app.renderer) this.app.destroy(true, { children: true });
	}

	setState(next: BoardState): void {
		const prev = this.state;
		this.state = next;
		if (!this.app.renderer) return;
		const switched = !prev || prev.gameType !== next.gameType;
		if (switched) this.layout();
		else this.redrawAll();

		if (prev && !switched && next.ply > prev.ply && next.lastMove) {
			const from = this.center(next.lastMove.from);
			const moved = next.pieces.find((p) => p.square === next.lastMove!.to);
			if (from && moved) {
				this.anim = { square: moved.square, fromX: from.x, fromY: from.y, start: this.time };
			}
			const capturedHere = prev.pieces.some(
				(p) => p.square === next.lastMove!.to && p.side !== moved?.side
			);
			const capturedElsewhere = next.pieces.length < prev.pieces.length && !capturedHere;
			if (capturedHere || capturedElsewhere) {
				const at = capturedHere
					? next.lastMove.to
					: (prev.pieces.find(
							(p) =>
								!next.pieces.some((q) => q.square === p.square) && p.square !== next.lastMove!.from
						)?.square ?? next.lastMove.to);
				this.burst(at, false);
			}
		}
		if (prev && !prev.over && next.over && next.checkedKing && !this.celebrated) {
			this.celebrated = true;
			this.confetti();
		}
		if (!next.over) this.celebrated = false;
		this.placePieces();
	}

	// ---------- geometry ----------

	private layout(): void {
		const s = this.state;
		if (!s || !this.app.renderer) return;
		const w = this.host.clientWidth;
		const h = this.host.clientHeight;
		if (w < 10 || h < 10) return;
		if (s.intersections) {
			this.cell = Math.min(w / (s.files - 1 + 1.35), h / (s.ranks - 1 + 1.35));
			this.pad = this.cell * 0.675;
			this.width = this.cell * (s.files - 1) + this.pad * 2;
			this.height = this.cell * (s.ranks - 1) + this.pad * 2;
		} else {
			this.cell = Math.min(w / s.files, h / s.ranks);
			this.pad = 0;
			this.width = this.cell * s.files;
			this.height = this.cell * s.ranks;
		}
		this.app.renderer.resize(this.width, this.height);
		this.app.stage.hitArea = this.app.screen;
		const c = this.app.canvas;
		c.dataset.cell = String(this.cell);
		c.dataset.pad = String(this.pad);
		c.dataset.files = String(s.files);
		c.dataset.ranks = String(s.ranks);
		c.dataset.flipped = String(s.flipped);
		c.dataset.game = s.gameType;
		this.redrawAll();
	}

	private coords(square: string): { file: number; rank: number } | null {
		const s = this.state;
		if (!s) return null;
		const file = FILES.indexOf(square[0]);
		const n = Number(square.slice(1));
		if (file < 0 || file >= s.files || !Number.isInteger(n)) return null;
		const rank = s.intersections ? n : n - 1;
		if (rank < 0 || rank >= s.ranks) return null;
		return { file, rank };
	}

	private name(file: number, rank: number): string {
		const s = this.state!;
		return FILES[file] + String(s.intersections ? rank : rank + 1);
	}

	private center(square: string): { x: number; y: number } | null {
		const s = this.state;
		const c = this.coords(square);
		if (!s || !c) return null;
		const f = s.flipped ? s.files - 1 - c.file : c.file;
		const r = s.flipped ? c.rank : s.ranks - 1 - c.rank;
		if (s.intersections) return { x: this.pad + f * this.cell, y: this.pad + r * this.cell };
		return { x: (f + 0.5) * this.cell, y: (r + 0.5) * this.cell };
	}

	private squareAtPoint(x: number, y: number): string | null {
		const s = this.state;
		if (!s) return null;
		let f: number;
		let r: number;
		if (s.intersections) {
			f = Math.round((x - this.pad) / this.cell);
			r = Math.round((y - this.pad) / this.cell);
			const cx = this.pad + f * this.cell;
			const cy = this.pad + r * this.cell;
			if (Math.hypot(x - cx, y - cy) > this.cell * 0.6) return null;
		} else {
			f = Math.floor(x / this.cell);
			r = Math.floor(y / this.cell);
		}
		if (f < 0 || r < 0 || f >= s.files || r >= s.ranks) return null;
		const file = s.flipped ? s.files - 1 - f : f;
		const rank = s.flipped ? r : s.ranks - 1 - r;
		return this.name(file, rank);
	}

	// ---------- drawing ----------

	private redrawAll(): void {
		if (!this.state || !this.app.renderer) return;
		const c = this.app.canvas;
		c.dataset.hint = this.state.hintArrow
			? this.state.hintArrow.from + this.state.hintArrow.to
			: '';
		c.dataset.threats = String(this.state.threats?.length ?? 0);
		c.dataset.flipped = String(this.state.flipped);
		this.drawBoard();
		this.drawMarks();
		this.rebuildPieces();
	}

	private drawBoard(): void {
		const s = this.state!;
		const g = this.boardG;
		const { light, dark, xqBoard, xqLine, xqFrame } = this.theme;
		g.clear();
		this.boardLayer.removeChildren().forEach((c) => c !== g && c.destroy());
		this.boardLayer.addChild(g);

		if (!s.intersections) {
			for (let r = 0; r < 8; r++) {
				for (let f = 0; f < 8; f++) {
					const file = s.flipped ? 7 - f : f;
					const rank = s.flipped ? r : 7 - r;
					g.rect(f * this.cell, r * this.cell, this.cell, this.cell).fill(
						(file + rank) % 2 === 0 ? dark : light
					);
				}
			}
			const label = Math.max(10, Math.round(this.cell * 0.175));
			const bottomRank = s.flipped ? 7 : 0;
			const leftFile = s.flipped ? 7 : 0;
			for (let i = 0; i < 8; i++) {
				const file = s.flipped ? 7 - i : i;
				const rank = s.flipped ? i : 7 - i;
				const fileDark = (file + bottomRank) % 2 === 0;
				const fl = new Text({
					text: FILES[file],
					style: {
						fontFamily: 'system-ui, -apple-system, sans-serif',
						fontSize: label,
						fontWeight: '700',
						fill: fileDark ? light : dark
					}
				});
				fl.anchor.set(1, 1);
				fl.position.set((i + 1) * this.cell - Math.max(3, this.cell * 0.06), this.height - 2);

				const rankDark = (leftFile + rank) % 2 === 0;
				const rl = new Text({
					text: String(rank + 1),
					style: {
						fontFamily: 'system-ui, -apple-system, sans-serif',
						fontSize: label,
						fontWeight: '700',
						fill: rankDark ? light : dark
					}
				});
				rl.position.set(Math.max(3, this.cell * 0.06), i * this.cell + 2);
				this.boardLayer.addChild(fl, rl);
			}
			return;
		}

		// Xiangqi: warm wooden board with double frame, palaces, star-point crosshairs, and river calligraphy.
		g.roundRect(0, 0, this.width, this.height, Math.max(8, this.cell * 0.22)).fill(xqBoard);
		// Subtle warm outer bevel frame
		g.roundRect(1, 1, this.width - 2, this.height - 2, Math.max(7, this.cell * 0.2)).stroke({
			color: xqFrame,
			width: Math.max(3, this.cell * 0.08),
			alpha: 0.65
		});

		const lw = Math.max(1.3, this.cell * 0.032);
		const X = (f: number) => this.pad + f * this.cell;
		const Y = (r: number) => this.pad + r * this.cell;

		// Double outer border around the 9x10 grid
		const gap = Math.max(3.5, this.cell * 0.085);
		g.rect(X(0) - gap, Y(0) - gap, 8 * this.cell + gap * 2, 9 * this.cell + gap * 2).stroke({
			color: xqLine,
			width: lw * 1.85,
			alpha: 0.85
		});

		// Main grid lines
		for (let r = 0; r < 10; r++) g.moveTo(X(0), Y(r)).lineTo(X(8), Y(r));
		for (let f = 0; f < 9; f++) {
			if (f === 0 || f === 8) {
				g.moveTo(X(f), Y(0)).lineTo(X(f), Y(9));
			} else {
				g.moveTo(X(f), Y(0)).lineTo(X(f), Y(4));
				g.moveTo(X(f), Y(5)).lineTo(X(f), Y(9));
			}
		}

		// Palaces (both 3x3 diagonals)
		g.moveTo(X(3), Y(0)).lineTo(X(5), Y(2));
		g.moveTo(X(5), Y(0)).lineTo(X(3), Y(2));
		g.moveTo(X(3), Y(7)).lineTo(X(5), Y(9));
		g.moveTo(X(5), Y(7)).lineTo(X(3), Y(9));

		// Star-point crosshairs (L-shaped corner ticks at cannon & soldier intersections)
		const starPoints: [number, number][] = [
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
		const d = Math.max(3, this.cell * 0.08);
		const arm = Math.max(5, this.cell * 0.14);
		for (const [f, r] of starPoints) {
			const cx = X(f);
			const cy = Y(r);
			const left = f > 0;
			const right = f < 8;
			if (left) {
				g.moveTo(cx - d - arm, cy - d)
					.lineTo(cx - d, cy - d)
					.lineTo(cx - d, cy - d - arm);
				g.moveTo(cx - d - arm, cy + d)
					.lineTo(cx - d, cy + d)
					.lineTo(cx - d, cy + d + arm);
			}
			if (right) {
				g.moveTo(cx + d + arm, cy - d)
					.lineTo(cx + d, cy - d)
					.lineTo(cx + d, cy - d - arm);
				g.moveTo(cx + d + arm, cy + d)
					.lineTo(cx + d, cy + d)
					.lineTo(cx + d, cy + d + arm);
			}
		}

		g.stroke({ color: xqLine, width: lw, alpha: 0.85 });

		// River calligraphy
		const riverY = (Y(4) + Y(5)) / 2;
		const riverStyle = {
			fontFamily: '"KaiTi", "STKaiti", "Noto Serif SC", "Songti SC", Georgia, serif',
			fontSize: Math.max(15, this.cell * 0.44),
			fontWeight: '700' as const,
			fill: xqLine
		};
		const leftRiver = new Text({ text: s.flipped ? '漢 界' : '楚 河', style: riverStyle });
		leftRiver.anchor.set(0.5);
		leftRiver.alpha = 0.68;
		leftRiver.position.set((X(1) + X(3)) / 2, riverY);

		const rightRiver = new Text({ text: s.flipped ? '楚 河' : '漢 界', style: riverStyle });
		rightRiver.anchor.set(0.5);
		rightRiver.alpha = 0.68;
		rightRiver.position.set((X(5) + X(7)) / 2, riverY);

		this.boardLayer.addChild(leftRiver, rightRiver);
	}

	private drawMarks(): void {
		const s = this.state!;
		const g = this.markG;
		g.clear();

		const highlight = (sq: string, color: string, alpha: number) => {
			const c = this.center(sq);
			if (!c) return;
			if (s.intersections) {
				g.circle(c.x, c.y, this.cell * 0.46).fill({ color, alpha });
			} else {
				g.rect(c.x - this.cell / 2, c.y - this.cell / 2, this.cell, this.cell).fill({
					color,
					alpha
				});
			}
		};

		if (s.lastMove) {
			highlight(s.lastMove.from, '#f6ce56', s.intersections ? 0.36 : 0.46);
			highlight(s.lastMove.to, '#f6ce56', s.intersections ? 0.46 : 0.56);
		}
		if (s.selected) highlight(s.selected, '#fde047', s.intersections ? 0.45 : 0.55);

		if (s.checkedKing) {
			const c = this.center(s.checkedKing);
			if (c) {
				g.circle(c.x, c.y, this.cell * 0.48).fill({ color: '#ef4444', alpha: 0.32 });
				g.circle(c.x, c.y, this.cell * 0.38).fill({ color: '#dc2626', alpha: 0.45 });
			}
		}

		for (const sq of s.threats ?? []) {
			const c = this.center(sq);
			if (!c) continue;
			g.circle(c.x, c.y, this.cell * 0.45).stroke({
				color: '#f59e0b',
				width: Math.max(2.5, this.cell * 0.065),
				alpha: 0.9
			});
		}

		for (const t of s.targets) {
			const c = this.center(t.to);
			if (!c) continue;
			if (t.capture) {
				g.circle(c.x, c.y, this.cell * 0.43).stroke({
					color: '#0f172a',
					width: Math.max(3, this.cell * 0.085),
					alpha: 0.24
				});
			} else {
				g.circle(c.x, c.y, this.cell * 0.145).fill({ color: '#0f172a', alpha: 0.22 });
			}
		}

		if (s.hintArrow) {
			const a = this.center(s.hintArrow.from);
			const b = this.center(s.hintArrow.to);
			if (a && b) {
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const len = Math.hypot(dx, dy);
				if (len > 4) {
					const ux = dx / len;
					const uy = dy / len;
					const head = this.cell * 0.34;
					const shaftW = Math.max(5, this.cell * 0.14);
					const startX = a.x + ux * this.cell * 0.16;
					const startY = a.y + uy * this.cell * 0.16;
					const tipX = b.x - ux * this.cell * 0.08;
					const tipY = b.y - uy * this.cell * 0.08;
					const endX = tipX - ux * head * 0.72;
					const endY = tipY - uy * head * 0.72;
					g.moveTo(startX, startY).lineTo(endX, endY).stroke({
						color: '#16a34a',
						width: shaftW,
						alpha: 0.86,
						cap: 'round'
					});
					const px = -uy * head * 0.56;
					const py = ux * head * 0.56;
					g.poly([tipX, tipY, endX + px, endY + py, endX - px, endY - py]).fill({
						color: '#16a34a',
						alpha: 0.92
					});
				}
			}
		}
	}

	private rebuildPieces(): void {
		const s = this.state!;
		for (const c of this.sprites.values()) c.destroy({ children: true });
		this.sprites.clear();
		this.pieceLayer.removeChildren();
		for (const piece of s.pieces) {
			const node = s.intersections ? this.xiangqiPiece(piece) : this.chessPiece(piece);
			this.sprites.set(piece.square, node);
			this.pieceLayer.addChild(node);
		}
		this.placePieces();
	}

	private placePieces(): void {
		const s = this.state;
		if (!s) return;
		for (const [sq, node] of this.sprites) {
			const c = this.center(sq);
			if (!c) continue;
			node.position.set(c.x, c.y);
			node.alpha = this.press?.dragging && this.press.square === sq ? 0.35 : 1;
		}
	}

	private getPieceTexture(key: string): Texture | null {
		const img = pieceImages.get(key);
		if (!img) return null;
		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		const px = Math.max(48, Math.round((this.cell * dpr) / 8) * 8);
		const cacheKey = key + '@' + px;
		const cached = this.textureCache.get(cacheKey);
		if (cached) return cached;

		const canvas = document.createElement('canvas');
		canvas.width = px;
		canvas.height = px;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;

		const pad = px * 0.06;
		ctx.save();
		ctx.shadowColor = 'rgba(15, 23, 42, 0.34)';
		ctx.shadowBlur = px * 0.065;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = px * 0.04;
		ctx.drawImage(img, pad, pad * 0.8, px - pad * 2, px - pad * 2);
		ctx.restore();

		const tex = Texture.from(canvas);
		this.textureCache.set(cacheKey, tex);
		return tex;
	}

	private chessPiece(piece: PieceView): Container {
		const c = new Container();
		const roleMap: Record<string, string> = {
			king: 'K',
			queen: 'Q',
			rook: 'R',
			bishop: 'B',
			knight: 'N',
			pawn: 'P',
			k: 'K',
			q: 'Q',
			r: 'R',
			b: 'B',
			n: 'N',
			p: 'P'
		};
		const key =
			(piece.side === 'w' ? 'w' : 'b') +
			(roleMap[piece.role.toLowerCase()] ?? piece.role.toUpperCase());
		const tex = this.getPieceTexture(key);
		if (tex) {
			const sp = new Sprite(tex);
			sp.anchor.set(0.5);
			const size = this.cell * 0.94;
			sp.width = size;
			sp.height = size;
			c.addChild(sp);
			return c;
		}
		// Fallback if SVG not ready yet
		const t = new Text({
			text: piece.role.toUpperCase(),
			style: {
				fontSize: this.cell * 0.5,
				fontWeight: '700',
				fill: piece.side === 'w' ? '#fff' : '#111'
			}
		});
		t.anchor.set(0.5);
		c.addChild(t);
		return c;
	}

	private xiangqiPiece(piece: PieceView): Container {
		const c = new Container();
		const r = this.cell * 0.44;
		const ink = piece.side === 'w' ? '#b91c1c' : '#1e293b';
		const g = new Graphics();

		// Soft contact shadow underneath
		g.circle(0, r * 0.13, r * 1.01).fill({ color: '#1c1208', alpha: 0.28 });
		// 3D wooden disc lower bevel
		g.circle(0, r * 0.06, r).fill('#b88952');
		// Warm ivory/wood top face
		g.circle(0, 0, r)
			.fill('#fdf6e3')
			.stroke({ color: '#c89d66', width: Math.max(1.4, r * 0.07) });
		// Subtle top specular highlight arc
		g.circle(0, -r * 0.04, r * 0.88).stroke({
			color: '#ffffff',
			width: Math.max(1, r * 0.04),
			alpha: 0.55
		});
		// Recessed inner colored ring
		g.circle(0, 0, r * 0.78).stroke({
			color: ink,
			width: Math.max(1.4, r * 0.075),
			alpha: 0.88
		});
		c.addChild(g);

		const glyph = XIANGQI_GLYPH[piece.side][piece.role] ?? '?';
		const label = new Text({
			text: glyph,
			style: {
				fontFamily: '"KaiTi", "STKaiti", "Noto Serif SC", "Songti SC", Georgia, serif',
				fontSize: r * 1.15,
				fontWeight: '700',
				fill: ink
			}
		});
		label.anchor.set(0.5, 0.52);
		c.addChild(label);
		return c;
	}

	// ---------- animation & effects ----------

	private burst(square: string, big: boolean): void {
		const c = this.center(square);
		if (!c) return;
		const n = big ? 18 : 10;
		for (let i = 0; i < n; i++) {
			const ang = (Math.PI * 2 * i) / n + Math.random() * 0.4;
			const spd = (big ? 140 : 95) * (0.5 + Math.random() * 0.8);
			this.particles.push({
				x: c.x,
				y: c.y,
				vx: Math.cos(ang) * spd,
				vy: Math.sin(ang) * spd - 20,
				life: 0,
				max: 420 + Math.random() * 200,
				color: CONFETTI[i % CONFETTI.length],
				size: Math.max(3, this.cell * 0.09),
				gravity: 240,
				spin: 0
			});
		}
	}

	private confetti(): void {
		for (let i = 0; i < 48; i++) {
			this.particles.push({
				x: Math.random() * this.width,
				y: -10 - Math.random() * 40,
				vx: (Math.random() - 0.5) * 90,
				vy: 70 + Math.random() * 140,
				life: 0,
				max: 1500 + Math.random() * 700,
				color: CONFETTI[i % CONFETTI.length],
				size: Math.max(4, this.cell * 0.12),
				gravity: 160,
				spin: (Math.random() - 0.5) * 6
			});
		}
	}

	private tick(dtMs: number): void {
		this.time += dtMs;
		if (this.anim) {
			const node = this.sprites.get(this.anim.square);
			const dst = this.center(this.anim.square);
			const t = Math.min(1, (this.time - this.anim.start) / MOVE_MS);
			if (node && dst) {
				const k = easeOut(t);
				node.position.set(
					this.anim.fromX + (dst.x - this.anim.fromX) * k,
					this.anim.fromY + (dst.y - this.anim.fromY) * k
				);
			}
			if (t >= 1) this.anim = null;
		}
		if (this.particles.length > 0) {
			const g = this.fxG;
			g.clear();
			const dt = dtMs / 1000;
			this.particles = this.particles.filter((q) => q.life + dtMs < q.max);
			for (const q of this.particles) {
				q.life += dtMs;
				q.vy += q.gravity * dt;
				q.x += q.vx * dt;
				q.y += q.vy * dt;
				const alpha = 1 - q.life / q.max;
				g.rect(q.x, q.y, q.size, q.size * 1.4).fill({ color: q.color, alpha });
			}
		} else if (this.fxG.bounds.width > 0) {
			this.fxG.clear();
		}
	}

	// ---------- pointer ----------

	private local(e: FederatedPointerEvent): { x: number; y: number } {
		return { x: e.global.x, y: e.global.y };
	}

	private down(e: FederatedPointerEvent): void {
		const { x, y } = this.local(e);
		const square = this.squareAtPoint(x, y);
		if (!square) return;
		this.press = { square, x, y, id: e.pointerId, dragging: false };
	}

	private move(e: FederatedPointerEvent): void {
		const pr = this.press;
		if (!pr || e.pointerId !== pr.id) return;
		const { x, y } = this.local(e);
		if (!pr.dragging && Math.hypot(x - pr.x, y - pr.y) > 6) {
			const piece = this.state?.pieces.find((p) => p.square === pr.square);
			if (!piece) return;
			pr.dragging = true;
			this.cb.onTap(pr.square);
			{
				const ghost = new Container();
				const art = this.state!.intersections ? this.xiangqiPiece(piece) : this.chessPiece(piece);
				ghost.addChild(art);
				ghost.scale.set(1.14);
				ghost.eventMode = 'none';
				this.fxLayer.addChild(ghost);
				this.dragGhost = ghost;
			}
			this.placePieces();
		}
		if (pr.dragging && this.dragGhost) this.dragGhost.position.set(x, y - this.cell * 0.35);
	}

	private up(e: FederatedPointerEvent): void {
		const pr = this.press;
		if (!pr || e.pointerId !== pr.id) return;
		const { x, y } = this.local(e);
		const target = this.squareAtPoint(x, y);
		this.clearGhost();
		this.press = null;
		if (pr.dragging) {
			if (target && target !== pr.square) this.cb.onDrop(pr.square, target);
			else this.placePieces();
		} else {
			this.cb.onTap(pr.square);
		}
		this.placePieces();
	}

	private cancelPress(): void {
		this.press = null;
		this.clearGhost();
		this.placePieces();
	}

	private clearGhost(): void {
		if (this.dragGhost) {
			this.dragGhost.destroy({ children: true });
			this.dragGhost = null;
		}
	}
}
