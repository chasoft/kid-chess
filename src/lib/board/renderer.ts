import { Application, Container, Graphics, Text, type FederatedPointerEvent } from 'pixi.js';
import type { GameType } from '#lib/types.js';
import type { PieceView, Side } from '#lib/game/types.js';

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
	/** Optional arrow overlay, e.g. an engine hint (PR 3). */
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
const MOVE_MS = 220;
const CONFETTI = ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93', '#ff924c'];

export const XIANGQI_GLYPH: Record<Side, Record<string, string>> = {
	w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
	b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' }
};

function readTheme(): Theme {
	const s = getComputedStyle(document.documentElement);
	const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
	return {
		light: v('--board-light', '#f0d9b5'),
		dark: v('--board-dark', '#a9714b'),
		line: v('--board-line', '#5a3a22'),
		accent: v('--accent', '#2f7a24'),
		danger: v('--danger', '#c62828')
	};
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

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
		if (next.over && next.checkedKing && !this.celebrated) {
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
			this.cell = Math.min(w / (s.files - 1 + 1.3), h / (s.ranks - 1 + 1.3));
			this.pad = this.cell * 0.65;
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
		this.drawBoard();
		this.drawMarks();
		this.rebuildPieces();
	}

	private drawBoard(): void {
		const s = this.state!;
		const g = this.boardG;
		const { light, dark, line } = this.theme;
		g.clear();
		if (!s.intersections) {
			for (let r = 0; r < 8; r++) {
				for (let f = 0; f < 8; f++) {
					// r, f here are screen rows/cols; a1 is dark when (file+rank) even.
					const file = s.flipped ? 7 - f : f;
					const rank = s.flipped ? r : 7 - r;
					g.rect(f * this.cell, r * this.cell, this.cell, this.cell).fill(
						(file + rank) % 2 === 0 ? dark : light
					);
				}
			}
			const label = Math.max(9, this.cell * 0.2);
			this.boardLayer.removeChildren().forEach((c) => c !== g && c.destroy());
			this.boardLayer.addChild(g);
			for (let i = 0; i < 8; i++) {
				const file = s.flipped ? 7 - i : i;
				const rank = s.flipped ? i : 7 - i;
				const darkSq = (file + 0) % 2 === 0;
				const fl = new Text({
					text: FILES[file],
					style: { fontSize: label, fontWeight: '700', fill: darkSq ? light : dark }
				});
				fl.anchor.set(1, 1);
				fl.position.set((i + 1) * this.cell - 3, this.height - 2);
				const rl = new Text({
					text: String(rank + 1),
					style: {
						fontSize: label,
						fontWeight: '700',
						fill: (0 + rank) % 2 === 0 ? light : dark
					}
				});
				rl.position.set(3, i * this.cell + 2);
				this.boardLayer.addChild(fl, rl);
			}
			return;
		}

		// Xiangqi: wooden board with grid lines on intersections.
		g.roundRect(0, 0, this.width, this.height, this.cell * 0.25).fill(light);
		const lw = Math.max(1.5, this.cell * 0.035);
		const X = (f: number) => this.pad + f * this.cell;
		const Y = (r: number) => this.pad + r * this.cell; // screen row from top
		for (let r = 0; r < 10; r++) g.moveTo(X(0), Y(r)).lineTo(X(8), Y(r));
		for (let f = 0; f < 9; f++) {
			if (f === 0 || f === 8) g.moveTo(X(f), Y(0)).lineTo(X(f), Y(9));
			else {
				g.moveTo(X(f), Y(0)).lineTo(X(f), Y(4));
				g.moveTo(X(f), Y(5)).lineTo(X(f), Y(9));
			}
		}
		// Palaces.
		g.moveTo(X(3), Y(0)).lineTo(X(5), Y(2)).moveTo(X(5), Y(0)).lineTo(X(3), Y(2));
		g.moveTo(X(3), Y(7)).lineTo(X(5), Y(9)).moveTo(X(5), Y(7)).lineTo(X(3), Y(9));
		// Outer border.
		const b = this.cell * 0.12;
		g.rect(X(0) - b, Y(0) - b, this.cell * 8 + 2 * b, this.cell * 9 + 2 * b);
		g.stroke({ width: lw, color: line });
		g.rect(X(0) - b, Y(0) - b, this.cell * 8 + 2 * b, this.cell * 9 + 2 * b).stroke({
			width: lw * 1.6,
			color: line
		});

		this.boardLayer.removeChildren().forEach((c) => c !== g && c.destroy());
		this.boardLayer.addChild(g);
		const size = this.cell * 0.55;
		const riverY = (Y(4) + Y(5)) / 2;
		const mk = (text: string, x: number) => {
			const t = new Text({
				text,
				style: {
					fontSize: size,
					fontWeight: '700',
					fill: line,
					fontFamily: '"Kaiti SC","KaiTi","Noto Serif CJK SC","Noto Serif CJK TC",serif'
				}
			});
			t.anchor.set(0.5);
			t.position.set(x, riverY);
			t.alpha = 0.85;
			this.boardLayer.addChild(t);
		};
		// 楚河 on the left, 漢界 on the right from Red's view; swap when flipped.
		mk('楚河', X(s.flipped ? 6 : 2));
		mk('漢界', X(s.flipped ? 2 : 6));
	}

	private drawMarks(): void {
		const s = this.state!;
		const g = this.markG;
		const c = this.cell;
		g.clear();
		const half = s.intersections ? c * 0.46 : c * 0.5;
		const box = (sq: string, color: string, alpha: number) => {
			const p = this.center(sq);
			if (!p) return;
			if (s.intersections) g.circle(p.x, p.y, half * 1.08).fill({ color, alpha });
			else g.rect(p.x - half, p.y - half, half * 2, half * 2).fill({ color, alpha });
		};
		if (s.lastMove) {
			box(s.lastMove.from, '#ffd54a', 0.45);
			box(s.lastMove.to, '#ffd54a', 0.55);
		}
		if (s.selected) box(s.selected, this.theme.accent, 0.55);
		for (const t of s.targets) {
			const p = this.center(t.to);
			if (!p) continue;
			if (t.capture) {
				g.circle(p.x, p.y, c * 0.44).stroke({
					width: c * 0.08,
					color: this.theme.accent,
					alpha: 0.9
				});
			} else {
				g.circle(p.x, p.y, c * 0.16).fill({ color: this.theme.accent, alpha: 0.75 });
			}
		}
		for (const sq of s.threats ?? []) {
			const p = this.center(sq);
			if (!p) continue;
			g.circle(p.x, p.y, c * 0.46).stroke({ width: c * 0.09, color: '#ff8a00', alpha: 0.95 });
		}
		if (s.hintArrow) this.arrow(g, s.hintArrow.from, s.hintArrow.to);
	}

	private arrow(g: Graphics, from: string, to: string): void {
		const a = this.center(from);
		const b = this.center(to);
		if (!a || !b) return;
		const c = this.cell;
		const ang = Math.atan2(b.y - a.y, b.x - a.x);
		const head = c * 0.38;
		const ex = b.x - Math.cos(ang) * head * 0.6;
		const ey = b.y - Math.sin(ang) * head * 0.6;
		g.moveTo(a.x, a.y)
			.lineTo(ex, ey)
			.stroke({ width: c * 0.16, color: '#2f9bff', alpha: 0.8, cap: 'round' });
		g.poly([
			b.x,
			b.y,
			ex - Math.sin(ang) * head * 0.55,
			ey + Math.cos(ang) * head * 0.55,
			ex + Math.sin(ang) * head * 0.55,
			ey - Math.cos(ang) * head * 0.55
		]).fill({ color: '#2f9bff', alpha: 0.85 });
	}

	private rebuildPieces(): void {
		for (const sp of this.sprites.values()) sp.destroy({ children: true });
		this.sprites.clear();
		this.pieceLayer.removeChildren();
		const s = this.state!;
		for (const p of s.pieces) {
			const sp = s.intersections ? this.xiangqiPiece(p) : this.chessPiece(p);
			sp.eventMode = 'none';
			this.sprites.set(p.square, sp);
			this.pieceLayer.addChild(sp);
		}
		this.placePieces();
	}

	private placePieces(): void {
		const s = this.state;
		if (!s) return;
		for (const p of s.pieces) {
			const sp = this.sprites.get(p.square);
			const at = this.center(p.square);
			if (!sp || !at) continue;
			if (this.anim && this.anim.square === p.square) {
				const t = Math.min(1, (this.time - this.anim.start) / MOVE_MS);
				const k = easeOut(t);
				sp.position.set(
					this.anim.fromX + (at.x - this.anim.fromX) * k,
					this.anim.fromY + (at.y - this.anim.fromY) * k
				);
				if (t >= 1) this.anim = null;
			} else {
				sp.position.set(at.x, at.y);
			}
			const hidden = this.press?.dragging && this.press.square === p.square;
			sp.alpha = hidden ? 0.35 : 1;
		}
	}

	private chessPiece(p: PieceView): Container {
		const c = this.cell;
		const u = c / 100; // piece art is drawn in a 100×100 box
		const white = p.side === 'w';
		const fill = white ? '#ffffff' : '#1b1f2a';
		const stroke = white ? '#1a1d24' : '#f0f4ff';
		const detail = white ? '#1a1d24' : '#ffffff';
		const g = new Graphics();
		const lw = 5;
		const outline = () => g.stroke({ width: lw, color: stroke, join: 'round' });

		// Drop shadow.
		g.ellipse(52, 90, 32, 6).fill({ color: '#000000', alpha: 0.22 });
		// Base shared by every piece.
		const base = () => {
			g.roundRect(20, 76, 60, 12, 4).fill(fill);
			outline();
		};

		switch (p.role) {
			case 'pawn':
				g.circle(50, 32, 15).fill(fill);
				outline();
				g.poly([36, 74, 42, 48, 58, 48, 64, 74]).fill(fill);
				outline();
				base();
				break;
			case 'rook':
				g.poly([
					26, 76, 30, 40, 24, 40, 24, 20, 36, 20, 36, 28, 44, 28, 44, 20, 56, 20, 56, 28, 64, 28,
					64, 20, 76, 20, 76, 40, 70, 40, 74, 76
				]).fill(fill);
				outline();
				g.moveTo(30, 46).lineTo(70, 46).stroke({ width: 3, color: detail });
				base();
				break;
			case 'knight':
				g.poly([
					28, 76, 32, 60, 30, 46, 38, 30, 36, 16, 46, 24, 52, 14, 58, 24, 70, 34, 74, 48, 66, 52,
					58, 46, 62, 60, 72, 76
				]).fill(fill);
				outline();
				g.circle(52, 36, 3.2).fill(detail);
				base();
				break;
			case 'bishop':
				g.circle(50, 14, 5).fill(fill);
				outline();
				g.ellipse(50, 38, 17, 22).fill(fill);
				outline();
				g.moveTo(50, 24)
					.lineTo(50, 42)
					.moveTo(43, 33)
					.lineTo(57, 33)
					.stroke({ width: 3.5, color: detail });
				g.poly([34, 74, 40, 58, 60, 58, 66, 74]).fill(fill);
				outline();
				base();
				break;
			case 'queen':
				for (const [x, y] of [
					[24, 26],
					[37, 18],
					[50, 14],
					[63, 18],
					[76, 26]
				]) {
					g.circle(x, y, 5).fill(fill);
					outline();
				}
				g.poly([26, 74, 24, 30, 38, 52, 50, 20, 62, 52, 76, 30, 74, 74]).fill(fill);
				outline();
				g.moveTo(30, 64).lineTo(70, 64).stroke({ width: 3, color: detail });
				base();
				break;
			case 'king':
				g.rect(46, 6, 8, 22).fill(fill);
				outline();
				g.rect(39, 12, 22, 7).fill(fill);
				outline();
				g.poly([28, 76, 26, 44, 36, 32, 50, 40, 64, 32, 74, 44, 72, 76]).fill(fill);
				outline();
				g.moveTo(30, 64).lineTo(70, 64).stroke({ width: 3, color: detail });
				base();
				break;
		}
		g.scale.set(u);
		g.position.set(-50 * u, -50 * u);
		const wrap = new Container();
		wrap.addChild(g);
		return wrap;
	}

	private xiangqiPiece(p: PieceView): Container {
		const c = this.cell;
		const red = p.side === 'w';
		const ink = red ? '#c81e1e' : '#141821';
		const r = c * 0.43;
		const g = new Graphics();
		g.circle(c * 0.03, c * 0.05, r).fill({ color: '#000000', alpha: 0.25 });
		g.circle(0, 0, r).fill('#fff8e7');
		g.circle(0, 0, r * 0.8).fill('#f7ecd2');
		g.circle(0, 0, r).stroke({ width: c * 0.06, color: ink });
		g.circle(0, 0, r * 0.8).stroke({ width: c * 0.025, color: ink, alpha: 0.8 });
		const t = new Text({
			text: XIANGQI_GLYPH[p.side][p.role] ?? '?',
			style: {
				fontSize: c * 0.5,
				fontWeight: '800',
				fill: ink,
				fontFamily: '"Kaiti SC","KaiTi","Noto Serif CJK SC","Noto Serif CJK TC",serif'
			}
		});
		t.anchor.set(0.5);
		const wrap = new Container();
		wrap.addChild(g, t);
		return wrap;
	}

	// ---------- effects ----------

	private burst(square: string, big: boolean): void {
		const p = this.center(square);
		if (!p) return;
		const n = big ? 30 : 14;
		for (let i = 0; i < n; i++) {
			const a = (Math.PI * 2 * i) / n + Math.random() * 0.4;
			const speed = this.cell * (1.5 + Math.random() * 2.5);
			this.particles.push({
				x: p.x,
				y: p.y,
				vx: Math.cos(a) * speed,
				vy: Math.sin(a) * speed,
				life: 0,
				max: 450 + Math.random() * 250,
				color: CONFETTI[i % CONFETTI.length],
				size: this.cell * (0.05 + Math.random() * 0.06),
				gravity: this.cell * 2,
				spin: 0
			});
		}
	}

	private confetti(): void {
		for (let i = 0; i < 90; i++) {
			this.particles.push({
				x: Math.random() * this.width,
				y: -Math.random() * this.height * 0.3,
				vx: (Math.random() - 0.5) * this.cell * 2,
				vy: this.cell * (1 + Math.random() * 2),
				life: 0,
				max: 2200 + Math.random() * 800,
				color: CONFETTI[i % CONFETTI.length],
				size: this.cell * (0.08 + Math.random() * 0.08),
				gravity: this.cell * 0.6,
				spin: Math.random() * 6
			});
		}
	}

	private tick(dt: number): void {
		this.time += dt;
		if (this.anim) this.placePieces();
		const g = this.fxG;
		g.clear();
		const s = this.state;
		if (s?.checkedKing) {
			const p = this.center(s.checkedKing);
			if (p) {
				const pulse = 0.5 + 0.5 * Math.sin(this.time / 180);
				g.circle(p.x, p.y, this.cell * (0.42 + pulse * 0.08)).stroke({
					width: this.cell * 0.08,
					color: this.theme.danger,
					alpha: 0.55 + pulse * 0.45
				});
			}
		}
		if (this.particles.length) {
			const sec = dt / 1000;
			this.particles = this.particles.filter((q) => (q.life += dt) < q.max);
			for (const q of this.particles) {
				q.vy += q.gravity * sec;
				q.x += q.vx * sec;
				q.y += q.vy * sec;
				const alpha = 1 - q.life / q.max;
				g.rect(q.x, q.y, q.size, q.size * 1.4).fill({ color: q.color, alpha });
			}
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
				// Re-create art for the ghost so the original can stay dimmed in place.
				const art = this.state!.intersections ? this.xiangqiPiece(piece) : this.chessPiece(piece);
				ghost.addChild(art);
				ghost.scale.set(1.15);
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
