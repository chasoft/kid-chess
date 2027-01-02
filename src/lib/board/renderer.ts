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
import { PIECE_KEYS, readPieceStyle, type PieceStyleId } from './pieces.js';
import { PIECE_SET_SVG } from './piece-art.js';
import {
	readXiangqiBoardStyle,
	readXiangqiPieceStyle,
	xiangqiMarkSegments,
	xiangqiPieceSvg,
	XIANGQI_ROLES,
	type XiangqiBoardStyleId,
	type XiangqiPieceStyleId
} from './xiangqi-styles.js';
import { findCapturableSquares } from './capture-targets.js';
import { shogiPieceCanvas } from './shogi-pieces.js';
import { gomokuLabel } from '#lib/game/gomoku.js';
import { goLabel } from '#lib/game/go.js';
import { checkersDarkFirst, checkersRulesOf } from '#lib/game/checkers.js';
import type { DiscStyle } from '#lib/url-config.js';

/** Gomoku and Go draw stones on line intersections. */
const stoneGame = (gameType: string | undefined) => gameType === 'gomoku' || gameType === 'go';
const othelloGame = (gameType: string | undefined) => gameType === 'othello';

/** Checkers square number position (0-based) of a dark square, or null on a light square. */
function checkersPosition(file: number, rank: number, n: number): number | null {
	const col = n === 8 ? file : n - 1 - file;
	const row = n === 8 ? rank : n - 1 - rank;
	const evenRow = row % 2 === 0;
	if (evenRow ? col % 2 === 0 : col % 2 === 1) return null;
	const i = evenRow ? (col - 1) / 2 : col / 2;
	return row * (n / 2) + i;
}

export interface BoardState {
	gameType: GameType;
	files: number;
	ranks: number;
	intersections: boolean;
	pieces: PieceView[];
	selected: string | null;
	targets: { to: string; capture: boolean }[];
	/** Squares a repetition rule forbids now, struck through in red. */
	banned?: string[];
	lastMove: { from: string; to: string } | null;
	/** Reversi: the person's side against the computer, so the two movers are marked apart. */
	playerSide?: Side;
	checkedKing: string | null;
	flipped: boolean;
	/** Reflect the view left to right; the same side stays at the bottom. */
	mirrored?: boolean;
	/** Optional arrow overlay, e.g. an engine hint. */
	hintArrow?: { from: string; to: string } | null;
	/** Live engine thinking arrow while searching (cyan/indigo, distinct from hintArrow). */
	thinkingArrow?: { from: string; to: string } | null;
	/** Friendly pieces in danger, drawn with an amber warning ring. */
	threats?: string[];
	/** Changes whenever a new move lands, so the renderer can animate it. */
	ply: number;
	over: boolean;
	/** Gomoku: the winning row of stones to highlight. */
	winLine?: string[];
	/** Go: groups with one liberty, highlighted as atari. */
	atari?: string[];
	/** Go: territory and dead stones after scoring. */
	territory?: { square: string; owner: 'w' | 'b'; dead: boolean }[];
	/** Shogi: pieces show their kanji instead of how they move. */
	kanji?: boolean;
	/** Checkers: board size, '8' or '10'; International draws the first player light. */
	setup?: unknown;
	/** Checkers: pieces of the side to move that must make a capture. */
	mustCapture?: string[];
	/** Checkers: opponent pieces the selected piece can jump over. */
	victims?: string[];
	/** Show a small coordinate label beside each empty intersection. */
	showCoords?: boolean;
	/** Draw the board surface; false leaves a transparent grid. Defaults to true. */
	boardBackground?: boolean;
	/** Reversi disc style: flat 2D or shaded 3D. */
	othelloDiscStyle?: DiscStyle;
	/** Checkers piece style: flat 2D or shaded 3D. */
	checkersPieceStyle?: DiscStyle;
	/** Go stone style: flat 2D or shaded 3D. */
	goStoneStyle?: DiscStyle;
	/** Live Gomoku play; read-only boards leave this unset. */
	liveStones?: { preview: Side | null };
}

export interface BoardCallbacks {
	onTap(square: string): void;
	onDrop(from: string, to: string): void;
	onResize?(size: { width: number; height: number }): void;
}

interface Theme {
	id: string;
	light: string;
	dark: string;
	line: string;
	xqBoard: string;
	xqBoard2: string;
	xqGrain: string;
	xqLine: string;
	xqFrame: string;
	xqRim: string;
	pageBg: string;
	xqRed: string;
	xqBlack: string;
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

const FILES = 'abcdefghijklmno';
const MOVE_MS = 200;
const GOMOKU_LABEL_MIN_CELL = 34;
const GOMOKU_POP_MS = 260;
const GOMOKU_RING_MS = 1500;
const OTHELLO_PULSE_MS = 900;
/** Reversi against the computer: the colour of each mover's marks. */
const MOVER_COLOR = { player: '#38bdf8', engine: '#fb923c' };
const CONFETTI = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#f97316'];
const KAI_FONT =
	'"KaiTi", "STKaiti", "Kaiti SC", "DFKai-SB", "Noto Serif TC", "Noto Serif SC", "Songti SC", Georgia, serif';
const RED_FILES = ['九', '八', '七', '六', '五', '四', '三', '二', '一'];
const BLACK_FILES = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
export const XIANGQI_GLYPH: Record<Side, Record<string, string>> = {
	w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
	b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' }
};

function isDarkColor(color: string): boolean {
	const hex = color.trim().replace('#', '');
	if (!/^[0-9a-f]{6}$/i.test(hex)) return false;
	const n = parseInt(hex, 16);
	return 0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) < 140;
}

function readTheme(): Theme {
	const root = document.documentElement;
	const s = getComputedStyle(root);
	const v = (name: string, fallback: string) => s.getPropertyValue(name).trim() || fallback;
	return {
		id: root.getAttribute('data-theme') || 'classic-wood',
		light: v('--board-light', '#f0d9b5'),
		dark: v('--board-dark', '#b58863'),
		line: v('--board-line', '#5a3a22'),
		xqBoard: v('--xq-board', '#f2dcb2'),
		xqBoard2: v('--xq-board-2', '#e3be82'),
		xqGrain: v('--xq-grain', '#b37d40'),
		xqLine: v('--xq-line', '#3e2513'),
		xqFrame: v('--xq-frame', '#8f5c2d'),
		xqRim: v('--xq-rim', '#7d5027'),
		pageBg: v('--bg', '#f5f2ec'),
		xqRed: v('--xq-red', '#b51d1d'),
		xqBlack: v('--xq-black', '#18232c'),
		accent: v('--accent', '#8b5a2b'),
		danger: v('--danger', '#dc2626')
	};
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

const XQ_INK = { red: '#b51d1d', black: '#18232c', rim: '#7d5027' };

const pieceImages = new Map<string, HTMLImageElement>();

const pieceLoads = new Map<string, Promise<void>>();

/** Decode only the piece images the chosen styles draw; other styles load when picked. */
function loadStyleImages(chess: PieceStyleId, xq: XiangqiPieceStyleId): Promise<void> {
	const jobs: Promise<void>[] = [];
	const want = (key: string, svg: () => string) => {
		let job = pieceLoads.get(key);
		if (!job) {
			job = loadPieceImage(key, svg());
			pieceLoads.set(key, job);
		}
		jobs.push(job);
	};
	for (const key of PIECE_KEYS) {
		const svg = PIECE_SET_SVG[chess][key];
		if (svg) want(`${chess}:${key}`, () => svg);
	}
	// classic-wood xiangqi pieces are drawn with canvas paths, no image needed.
	if (xq !== 'classic-wood') {
		for (const side of ['w', 'b'] as const) {
			for (const role of XIANGQI_ROLES) {
				want(`xq:${xq}:${side}:${role}:${XQ_INK.red}|${XQ_INK.black}|${XQ_INK.rim}`, () =>
					xiangqiPieceSvg(xq, side, role, XQ_INK)
				);
			}
		}
	}
	return Promise.all(jobs).then(() => {});
}

function loadPieceImage(key: string, svg: string): Promise<void> {
	return new Promise<void>((resolve) => {
		const img = new Image();
		img.onload = () => {
			pieceImages.set(key, img);
			resolve();
		};
		img.onerror = () => resolve();
		img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
	});
}

function isLightColor(color: string): boolean {
	const hex = color.trim().replace('#', '');
	if (!/^[0-9a-f]{6}$/i.test(hex)) return true;
	const n = parseInt(hex, 16);
	const r = (n >> 16) & 255;
	const g = (n >> 8) & 255;
	const b = n & 255;
	return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140;
}

export class BoardRenderer {
	private app = new Application();
	private host: HTMLElement;
	private cb: BoardCallbacks;
	private state: BoardState | null = null;
	private theme = readTheme();
	private pieceStyle: PieceStyleId = readPieceStyle();
	private xqPieceStyle: XiangqiPieceStyleId = readXiangqiPieceStyle();
	private xqBoardStyle: XiangqiBoardStyleId = readXiangqiBoardStyle();

	private boardLayer = new Container();
	private markLayer = new Container();
	private pieceLayer = new Container();
	private fxLayer = new Container();
	private captureLayer = new Container();
	private arrowLayer = new Container();
	private arrowG = new Graphics();
	private captureG = new Graphics();
	private boardG = new Graphics();
	private markG = new Graphics();
	private checkPulseG = new Graphics();
	private fxG = new Graphics();
	private sprites = new Map<string, Container>();
	private stoneGhost = new Graphics();
	private stoneGhostKey = '';
	private ghostTarget: { x: number; y: number } | null = null;
	private ghostAlphaTarget = 0;
	private ghostMotion = false;
	private hoverPoint: { x: number; y: number } | null = null;
	private stoneLabels: Sprite | null = null;
	private stoneLabelsKey = '';
	private stoneLabelsHoverKey = '';
	private stoneLabelMask = new Graphics();
	private stoneMark = new Graphics();
	private stoneRing = new Graphics();
	private stoneAnim: { square: string; ply: number; start: number } | null = null;
	private spritesKey = '';
	private textureCache = new Map<string, Texture>();
	private xqBoardTexKey = '';
	private boardKey = '';
	private xqBoardTex: Texture | null = null;

	private cell = 40;
	private pad = 0;
	private width = 0;
	private height = 0;
	private anim: Anim | null = null;
	/** Cờ Úp: squares whose piece just turned face up. */
	private flips: { square: string; start: number }[] = [];
	/** Reversi: rings on the discs the last move placed and flipped. */
	private pulse: { squares: string[]; color: string; ply: number; start: number } | null = null;
	private pulseG = new Graphics();
	private particles: Particle[] = [];
	private time = 0;

	private press: { square: string; x: number; y: number; id: number; dragging: boolean } | null =
		null;
	private dragGhost: Container | null = null;

	private resizeObs: ResizeObserver;
	private themeObs: MutationObserver;
	private destroyed = false;
	private paused = false;

	constructor(host: HTMLElement, cb: BoardCallbacks) {
		this.host = host;
		this.cb = cb;
		this.resizeObs = new ResizeObserver(() => this.layout());
		this.themeObs = new MutationObserver(() => this.syncStyles());
	}

	private syncStyles(): void {
		this.theme = readTheme();
		this.pieceStyle = readPieceStyle();
		this.xqPieceStyle = readXiangqiPieceStyle();
		this.xqBoardStyle = readXiangqiBoardStyle();
		void loadStyleImages(this.pieceStyle, this.xqPieceStyle).then(() => {
			if (this.destroyed) return;
			// Pieces drawn while the images were loading are stand-ins, under an unchanged key.
			this.spritesKey = '';
			this.redrawAll();
		});
	}

	async init(): Promise<void> {
		const opts = {
			antialias: true,
			resolution: Math.min(window.devicePixelRatio || 1, 2),
			autoDensity: true,
			backgroundAlpha: 0,
			preference: 'webgpu' as const,
			// Draw only when something changes; the ticker runs only while animating.
			autoStart: false
		};
		await loadStyleImages(readPieceStyle(), readXiangqiPieceStyle());
		try {
			await this.app.init(opts);
		} catch {
			this.app = new Application();
			await this.app.init({ ...opts, preference: 'webgl' });
		}
		if (this.destroyed) {
			this.app.destroy(
				{ removeView: true },
				{ children: true, texture: false, textureSource: false }
			);
			return;
		}
		const canvas = this.app.canvas;
		canvas.style.display = 'block';
		canvas.style.touchAction = 'none';
		canvas.setAttribute('data-testid', 'board-canvas');
		canvas.addEventListener('webglcontextlost', this.onContextLost);
		canvas.addEventListener('webglcontextrestored', this.onContextRestored);
		this.host.appendChild(canvas);

		this.boardLayer.addChild(this.boardG);
		this.markLayer.addChild(this.markG, this.checkPulseG);
		this.stoneLabelMask.eventMode = 'none';
		this.markLayer.addChild(this.stoneLabelMask);
		this.stoneGhost.visible = false;
		this.stoneRing.visible = false;
		this.stoneGhost.eventMode = 'none';
		this.stoneMark.eventMode = 'none';
		this.stoneRing.eventMode = 'none';
		this.fxLayer.addChild(this.stoneMark, this.stoneRing, this.stoneGhost, this.pulseG, this.fxG);
		this.captureLayer.addChild(this.captureG);
		canvas.addEventListener('pointermove', this.onStoneHover);
		canvas.addEventListener('pointerenter', this.onStoneHover);
		canvas.addEventListener('pointerleave', this.onStoneLeave);
		canvas.addEventListener('pointerdown', this.onStoneHover);
		this.arrowLayer.addChild(this.arrowG);
		this.app.stage.addChild(
			this.boardLayer,
			this.markLayer,
			this.pieceLayer,
			this.captureLayer,
			this.arrowLayer,
			this.fxLayer
		);
		this.app.stage.eventMode = 'static';
		this.app.stage.on('pointerdown', (e: FederatedPointerEvent) => this.down(e));
		this.app.stage.on('pointermove', (e: FederatedPointerEvent) => this.move(e));
		this.app.stage.on('pointerup', (e: FederatedPointerEvent) => this.up(e));
		this.app.stage.on('pointerupoutside', (e: FederatedPointerEvent) => this.up(e));
		this.app.stage.on('pointercancel', () => this.cancelPress());

		this.resizeObs.observe(this.host);
		this.themeObs.observe(document.documentElement, {
			attributes: true,
			attributeFilter: [
				'data-theme',
				'data-resolved-mode',
				'data-piece-style',
				'data-xiangqi-piece-style',
				'data-xiangqi-board-style'
			]
		});
		// A style can change while the renderer is starting, before the observer is watching.
		this.syncStyles();
		this.app.ticker.add((t) => this.tick(t.deltaMS));
		(this.app.renderer as unknown as { on(event: 'postrender', cb: () => void): void }).on(
			'postrender',
			() => {
				const c = this.app.canvas;
				c.dataset.renders = String(+(c.dataset.renders ?? 0) + 1);
			}
		);
		this.layout();
	}

	private onContextLost = (event: Event) => {
		event.preventDefault();
		const canvas = event.target as HTMLCanvasElement | null;
		const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
		const ext = gl?.getExtension('WEBGL_lose_context');
		setTimeout(() => ext?.restoreContext(), 0);
	};

	private onContextRestored = () => {
		if (this.destroyed || !this.app.renderer) return;
		this.stoneLabelsKey = '';
		this.textureCache.clear();
		this.spritesKey = '';
		this.xqBoardTex = null;
		this.xqBoardTexKey = '';
		this.boardKey = '';
		this.layout();
		this.redrawAll();
	};

	destroy(): void {
		this.destroyed = true;
		const canvas = this.app.canvas;
		canvas?.removeEventListener('webglcontextlost', this.onContextLost);
		canvas?.removeEventListener('webglcontextrestored', this.onContextRestored);
		canvas?.removeEventListener('pointermove', this.onStoneHover);
		canvas?.removeEventListener('pointerenter', this.onStoneHover);
		canvas?.removeEventListener('pointerleave', this.onStoneLeave);
		canvas?.removeEventListener('pointerdown', this.onStoneHover);
		this.clearStoneLabels();
		this.resizeObs.disconnect();
		this.themeObs.disconnect();
		this.xqBoardTex = null;
		this.xqBoardTexKey = '';
		this.textureCache.clear();
		if (this.app.renderer)
			this.app.destroy(
				{ removeView: true },
				{ children: true, texture: false, textureSource: false }
			);
	}

	setState(next: BoardState): void {
		const prev = this.state;
		this.state = next;
		if (!this.app.renderer) return;
		const switched = !prev || prev.gameType !== next.gameType;
		if (
			this.stoneAnim &&
			(switched ||
				!next.liveStones ||
				next.ply !== this.stoneAnim.ply ||
				next.lastMove?.to !== this.stoneAnim.square)
		) {
			this.stoneAnim = null;
		}
		if (this.pulse && (switched || next.ply !== this.pulse.ply)) {
			this.pulse = null;
			this.pulseG.clear();
		}
		if (
			prev &&
			!switched &&
			stoneGame(next.gameType) &&
			next.liveStones &&
			next.ply === prev.ply + 1 &&
			next.lastMove &&
			!matchMedia('(prefers-reduced-motion: reduce)').matches
		) {
			this.stoneAnim = { square: next.lastMove.to, ply: next.ply, start: performance.now() };
		}
		if (switched) this.layout();
		else this.redrawAll();

		if (prev && !switched && next.ply > prev.ply && next.lastMove) {
			const from = this.center(next.lastMove.from);
			const moved = next.pieces.find((p) => p.square === next.lastMove!.to);
			if (from && moved) {
				if (!stoneGame(next.gameType) && !matchMedia('(prefers-reduced-motion: reduce)').matches)
					this.anim = { square: moved.square, fromX: from.x, fromY: from.y, start: this.time };
			}
			if (next.gameType === 'jieqi' && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
				const wasDown = prev.pieces.some((p) => p.square === next.lastMove!.from && p.faceDown);
				const nowUp = next.pieces.some((p) => p.square === next.lastMove!.to && !p.faceDown);
				if (wasDown && nowUp) this.flips.push({ square: next.lastMove.to, start: this.time });
			}
			if (othelloGame(next.gameType) && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
				for (const p of next.pieces) {
					const was = prev.pieces.find((q) => q.square === p.square);
					if (was && was.side !== p.side) this.flips.push({ square: p.square, start: this.time });
				}
				const mover = this.moverOf(next);
				if (mover && moved && !prev.pieces.some((p) => p.square === moved.square)) {
					const changed = next.pieces.filter(
						(p) => prev.pieces.find((q) => q.square === p.square)?.side !== p.side
					);
					this.pulse = {
						squares: changed.map((p) => p.square),
						color: MOVER_COLOR[mover],
						ply: next.ply,
						start: this.time
					};
				}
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
				if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.burst(at, false);
			}
		}
		this.placePieces();
		this.syncTicker();
	}

	/** Reversi against the computer: who placed the last disc. */
	private moverOf(s: BoardState): 'player' | 'engine' | null {
		if (!othelloGame(s.gameType) || !s.playerSide || !s.lastMove) return null;
		const disc = s.pieces.find((p) => p.square === s.lastMove!.to);
		return disc ? (disc.side === s.playerSide ? 'player' : 'engine') : null;
	}

	// ---------- geometry ----------

	/** Hidden board: no frames, and resizes to 0 are ignored. */
	setPaused(paused: boolean): void {
		if (paused === this.paused) return;
		this.paused = paused;
		if (!this.app.renderer || this.destroyed) return;
		if (paused) {
			this.hoverPoint = null;
			this.updateStoneGhost();
			this.stoneAnim = null;
			this.placePieces();
			this.applyStoneAnimation();
			this.app.ticker.stop();
		} else {
			this.layout();
			this.redrawAll();
			this.syncTicker();
		}
	}

	private layout(): void {
		const s = this.state;
		if (!s || !this.app.renderer || this.paused) return;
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
		c.dataset.mirrored = String(!!s.mirrored);
		c.dataset.game = s.gameType;
		this.cb.onResize?.({ width: Math.round(this.width), height: Math.round(this.height) });
		this.redrawAll();
	}

	private coords(square: string): { file: number; rank: number } | null {
		const s = this.state;
		if (!s) return null;
		const file = FILES.indexOf(square[0]);
		const n = Number(square.slice(1));
		if (square.length < 2 || square.slice(1).trim() === '') return null;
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
		const f = s.flipped !== !!s.mirrored ? s.files - 1 - c.file : c.file;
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
		const file = s.flipped !== !!s.mirrored ? s.files - 1 - f : f;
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
		const thinkingVal = this.state.thinkingArrow
			? this.state.thinkingArrow.from + this.state.thinkingArrow.to
			: '';
		c.dataset.thinking = thinkingVal;
		c.dataset.thinkingArrow = thinkingVal;
		c.dataset.threats = String(this.state.threats?.length ?? 0);
		c.dataset.flipped = String(this.state.flipped);
		c.dataset.mirrored = String(!!this.state.mirrored);
		c.dataset.selected = this.state.selected ?? '';
		c.dataset.boardBackground = stoneGame(this.state.gameType)
			? String(this.state.boardBackground !== false)
			: 'true';
		c.dataset.pieceStyle = this.pieceStyle;
		c.dataset.xiangqiPieceStyle = this.xqPieceStyle;
		c.dataset.xiangqiBoardStyle = this.xqBoardStyle;
		this.drawBoard();
		this.drawStoneLabels();
		this.drawMarks();
		this.rebuildPieces();
		this.drawCaptures();
		this.drawArrows();
		this.updateStoneGhost();
		this.applyStoneAnimation();
		c.dataset.pieces = String(this.state.pieces.length);
		c.dataset.boardReady = this.state.pieces.length > 0 && this.width > 10 ? 'true' : 'false';
		this.syncTicker();
	}

	private getXiangqiBoardTexture(flipped: boolean, mirrored: boolean): Texture | null {
		const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
		const pw = Math.max(1, Math.round(this.width * dpr));
		const ph = Math.max(1, Math.round(this.height * dpr));
		const reverseFiles = flipped !== mirrored;
		const key = [
			pw,
			ph,
			flipped ? '1' : '0',
			mirrored ? '1' : '0',
			this.theme.id,
			this.theme.xqBoard,
			this.theme.xqBoard2,
			this.theme.xqLine,
			this.theme.pageBg,
			this.xqBoardStyle
		].join('|');

		if (this.xqBoardTex && this.xqBoardTexKey === key) return this.xqBoardTex;

		const canvas = document.createElement('canvas');
		canvas.width = pw;
		canvas.height = ph;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;

		ctx.scale(dpr, dpr);

		const w = this.width;
		const h = this.height;
		const cell = this.cell;
		const pad = this.pad;
		const { xqBoard, xqBoard2, xqGrain, xqLine } = this.theme;
		// Light pages: the open table is the page itself, so the surface stays clear.
		// Dark pages: keep the light wooden surface so the dark grid lines stay readable.
		const openTable = isLightColor(this.theme.pageBg);

		// Frameless open-table surface: no clip, no outer frame; edges fade out below
		ctx.save();

		// 1. Satin warm wood base gradient (top-left lit)
		if (!openTable) {
			const baseGrad = ctx.createLinearGradient(0, 0, w * 0.85, h);
			baseGrad.addColorStop(0, xqBoard);
			baseGrad.addColorStop(0.55, xqBoard);
			baseGrad.addColorStop(1, xqBoard2);
			ctx.fillStyle = baseGrad;
			ctx.fillRect(0, 0, w, h);

			// 2. Subtle procedural horizontal wood-grain fibers
			ctx.save();
			const bands = Math.max(44, Math.round(h / 7));
			for (let i = 0; i < bands; i++) {
				const y0 = (i / bands) * h;
				const seed = Math.sin(i * 12.9898 + 4.1414) * 43758.5453;
				const frac = seed - Math.floor(seed);
				const alpha = 0.025 + frac * 0.045;
				const amp = 1.2 + frac * 2.8;
				const freq = (0.008 + (i % 7) * 0.0018) * (400 / Math.max(w, 200));
				const phase = frac * Math.PI * 2;
				ctx.beginPath();
				ctx.moveTo(0, y0);
				const step = Math.max(12, w / 28);
				for (let x = step; x <= w + step; x += step) {
					const yy = y0 + Math.sin(x * freq + phase) * amp;
					ctx.lineTo(x, yy);
				}
				ctx.strokeStyle = xqGrain;
				ctx.globalAlpha = alpha;
				ctx.lineWidth = 0.9 + frac * 1.9;
				ctx.stroke();
			}
			ctx.restore();

			// 3. Gentle warm radial vignette for tactile depth
			const vig = ctx.createRadialGradient(
				w * 0.45,
				h * 0.42,
				Math.min(w, h) * 0.22,
				w * 0.5,
				h * 0.5,
				Math.max(w, h) * 0.72
			);
			vig.addColorStop(0, 'rgba(255, 252, 240, 0.14)');
			vig.addColorStop(0.7, 'rgba(0, 0, 0, 0)');
			vig.addColorStop(1, 'rgba(42, 22, 6, 0.14)');
			ctx.fillStyle = vig;
			ctx.fillRect(0, 0, w, h);
		}

		const X = (f: number) => pad + f * cell;
		const Y = (r: number) => pad + r * cell;
		const lw = Math.max(1.25, cell * 0.028);

		// 5. Subtle river band tint
		ctx.fillStyle = xqGrain;
		ctx.globalAlpha = 0.075;
		ctx.fillRect(X(0), Y(4), 8 * cell, cell);
		ctx.globalAlpha = 1;

		// 6. Classic Frame: crisp thick outer border around the 9x10 grid (double rectangle).
		// Clean Minimal: no outer border, the grid edge is the single thin rectangle.
		const gap = Math.max(3.8, cell * 0.09);
		if (this.xqBoardStyle === 'double-frame') {
			ctx.strokeStyle = xqLine;
			ctx.globalAlpha = 0.9;
			ctx.lineWidth = lw * 1.9;
			ctx.strokeRect(X(0) - gap, Y(0) - gap, 8 * cell + gap * 2, 9 * cell + gap * 2);
		}

		// 7. Main 9x10 grid lines
		ctx.beginPath();
		for (let r = 0; r < 10; r++) {
			ctx.moveTo(X(0), Y(r));
			ctx.lineTo(X(8), Y(r));
		}
		for (let f = 0; f < 9; f++) {
			if (f === 0 || f === 8) {
				ctx.moveTo(X(f), Y(0));
				ctx.lineTo(X(f), Y(9));
			} else {
				ctx.moveTo(X(f), Y(0));
				ctx.lineTo(X(f), Y(4));
				ctx.moveTo(X(f), Y(5));
				ctx.lineTo(X(f), Y(9));
			}
		}

		// 8. Palace diagonals
		ctx.moveTo(X(3), Y(0));
		ctx.lineTo(X(5), Y(2));
		ctx.moveTo(X(5), Y(0));
		ctx.lineTo(X(3), Y(2));
		ctx.moveTo(X(3), Y(7));
		ctx.lineTo(X(5), Y(9));
		ctx.moveTo(X(5), Y(7));
		ctx.lineTo(X(3), Y(9));

		ctx.lineWidth = lw;
		ctx.globalAlpha = 0.86;
		ctx.lineCap = 'square';
		ctx.stroke();

		// 9. All 14 standard starting-position markers (L-shaped corner ticks), both board styles
		ctx.beginPath();
		for (const m of xiangqiMarkSegments(cell, X, Y)) {
			ctx.moveTo(m.x1, m.y1);
			ctx.lineTo(m.x2, m.y2);
		}
		ctx.lineWidth = lw;
		ctx.lineCap = 'butt';
		ctx.globalAlpha = 0.86;
		ctx.stroke();

		// 10. Traditional river calligraphy (inlaid-ink style)
		const riverY = (Y(4) + Y(5)) / 2;
		const riverSize = Math.max(15, cell * 0.48);
		ctx.font = `700 ${riverSize}px ${KAI_FONT}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';
		const leftText = reverseFiles ? '漢 界' : '楚 河';
		const rightText = reverseFiles ? '楚 河' : '漢 界';
		const lx = (X(1) + X(3)) / 2;
		const rx = (X(5) + X(7)) / 2;

		// Subtle carved wood highlight beneath ink
		ctx.fillStyle = 'rgba(255, 250, 236, 0.5)';
		ctx.globalAlpha = 1;
		ctx.fillText(leftText, lx, riverY + 1);
		ctx.fillText(rightText, rx, riverY + 1);

		ctx.fillStyle = xqLine;
		ctx.globalAlpha = 0.72;
		ctx.fillText(leftText, lx, riverY);
		ctx.fillText(rightText, rx, riverY);

		// 11. Subtle traditional file coordinates along top & bottom margins when board has room
		if (cell >= 42) {
			const coordSize = Math.max(9, Math.round(cell * 0.175));
			ctx.font = `600 ${coordSize}px ${KAI_FONT}`;
			ctx.textAlign = 'center';
			ctx.textBaseline = 'middle';
			ctx.fillStyle = xqLine;
			ctx.globalAlpha = 0.42;
			const topY = Math.max(coordSize * 0.58, (Y(0) - gap) * 0.42);
			const botY = Math.min(h - coordSize * 0.58, h - (Y(0) - gap) * 0.42);
			for (let f = 0; f < 9; f++) {
				const file = reverseFiles ? 8 - f : f;
				const topLabel = flipped ? RED_FILES[file] : BLACK_FILES[file];
				const botLabel = flipped ? BLACK_FILES[file] : RED_FILES[file];
				ctx.fillText(topLabel, X(f), topY);
				ctx.fillText(botLabel, X(f), botY);
			}
		}

		// 13. Dissolve the wooden surface into the page background toward every edge
		const fx = Math.max(4, pad * 0.62);
		const fy = Math.max(4, pad * 0.62);
		ctx.globalCompositeOperation = 'destination-out';
		const edge = (
			x0: number,
			y0: number,
			x1: number,
			y1: number,
			rx: number,
			ry: number,
			rw: number,
			rh: number
		) => {
			const grad = ctx.createLinearGradient(x0, y0, x1, y1);
			grad.addColorStop(0, 'rgba(0, 0, 0, 1)');
			grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.55)');
			grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
			ctx.fillStyle = grad;
			ctx.fillRect(rx, ry, rw, rh);
		};
		edge(0, 0, fx, 0, 0, 0, fx, h);
		edge(w, 0, w - fx, 0, w - fx, 0, fx, h);
		edge(0, 0, 0, fy, 0, 0, w, fy);
		edge(0, h, 0, h - fy, 0, h - fy, w, fy);
		ctx.globalCompositeOperation = 'source-over';

		ctx.restore();

		if (this.xqBoardTex) this.xqBoardTex.destroy(true);
		this.xqBoardTex = Texture.from(canvas);
		this.xqBoardTexKey = key;
		return this.xqBoardTex;
	}

	private drawBoard(): void {
		const s = this.state!;
		const key = [
			s.gameType,
			s.boardBackground !== false,
			s.flipped,
			!!s.mirrored,
			this.cell,
			this.width,
			this.height,
			window.devicePixelRatio,
			this.theme.id,
			this.theme.pageBg,
			this.xqBoardStyle
		].join('|');
		if (key === this.boardKey) return;
		this.boardKey = key;
		const g = this.boardG;
		const { light, dark } = this.theme;
		g.clear();
		this.boardLayer.removeChildren().forEach((c) => c !== g && c.destroy());
		this.boardLayer.addChild(g);

		if (s.gameType === 'shogi') {
			this.drawShogiBoard();
			return;
		}

		if (!s.intersections) {
			const n = s.files;
			for (let r = 0; r < n; r++) {
				for (let f = 0; f < n; f++) {
					const file = s.flipped !== !!s.mirrored ? n - 1 - f : f;
					const rank = s.flipped ? r : n - 1 - r;
					const darkSquare =
						s.gameType === 'checkers' ? (file + rank) % 2 === 1 : (file + rank) % 2 === 0;
					const felt = othelloGame(s.gameType);
					g.rect(f * this.cell, r * this.cell, this.cell, this.cell).fill(
						felt ? (darkSquare ? '#2b7f45' : '#31904f') : darkSquare ? dark : light
					);
					if (felt)
						g.rect(f * this.cell, r * this.cell, this.cell, this.cell).stroke({
							color: '#144d28',
							width: 1,
							alpha: 0.8
						});
				}
			}
			if (othelloGame(s.gameType) && s.showCoords) {
				const label = Math.max(9, Math.round(this.cell * 0.16));
				const style = {
					fontFamily: 'system-ui, -apple-system, sans-serif',
					fontSize: label,
					fontWeight: '700' as const,
					fill: '#e6f6ea'
				};
				for (let i = 0; i < n; i++) {
					const file = s.flipped !== !!s.mirrored ? n - 1 - i : i;
					const rank = s.flipped ? i : n - 1 - i;
					const fl = new Text({ text: FILES[file], style });
					fl.anchor.set(1, 1);
					fl.position.set((i + 1) * this.cell - 3, n * this.cell - 2);
					const rl = new Text({ text: String(rank + 1), style });
					rl.position.set(3, i * this.cell + 2);
					this.boardLayer.addChild(fl, rl);
				}
			}
			if (s.gameType === 'checkers') {
				const numLabel = Math.max(8, Math.round(this.cell * 0.15));
				for (let r = 0; r < n; r++) {
					for (let f = 0; f < n; f++) {
						const file = s.flipped !== !!s.mirrored ? n - 1 - f : f;
						const rank = s.flipped ? r : n - 1 - r;
						const pos = checkersPosition(file, rank, n);
						if (pos === null) continue;
						const t = new Text({
							text: String(pos + 1),
							style: {
								fontFamily: 'system-ui, -apple-system, sans-serif',
								fontSize: numLabel,
								fontWeight: '600',
								fill: light
							}
						});
						t.alpha = 0.55;
						t.position.set(
							f * this.cell + Math.max(2, this.cell * 0.06),
							r * this.cell + Math.max(1, this.cell * 0.04)
						);
						this.boardLayer.addChild(t);
					}
				}
			} else {
				const label = Math.max(10, Math.round(this.cell * 0.175));
				const bottomRank = s.flipped ? n - 1 : 0;
				const leftFile = s.flipped !== !!s.mirrored ? n - 1 : 0;
				for (let i = 0; i < n; i++) {
					const file = s.flipped !== !!s.mirrored ? n - 1 - i : i;
					const rank = s.flipped ? i : n - 1 - i;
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
			}
			return;
		}

		if (stoneGame(s.gameType)) {
			this.drawGomokuBoard();
			return;
		}

		// Xiangqi: high-DPI cached wood-grain board sprite
		const tex = this.getXiangqiBoardTexture(s.flipped, !!s.mirrored);
		if (tex) {
			const sp = new Sprite(tex);
			sp.width = this.width;
			sp.height = this.height;
			this.boardLayer.addChild(sp);
		}
	}

	/** Plain wood with ruled squares and the four points that mark the camps. */
	private drawShogiBoard(): void {
		const s = this.state!;
		const g = this.boardG;
		g.rect(0, 0, this.width, this.height).fill('#e9c583');
		const line = { color: '#6f4e22', width: Math.max(1, this.cell * 0.025), alpha: 0.85 };
		for (let i = 0; i <= s.files; i++) {
			const at = Math.min(this.width - 0.5, Math.max(0.5, i * this.cell));
			g.moveTo(at, 0).lineTo(at, this.height).stroke(line);
			g.moveTo(0, at).lineTo(this.width, at).stroke(line);
		}
		for (const x of [3, 6])
			for (const y of [3, 6])
				g.circle(x * this.cell, y * this.cell, Math.max(2, this.cell * 0.07)).fill('#6f4e22');
	}

	private shogiPiece(piece: PieceView): Container {
		const c = new Container();
		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		const px = Math.max(48, Math.round((this.cell * dpr) / 8) * 8);
		const kanji = !!this.state?.kanji;
		const cacheKey = `shogi:${piece.role}:${kanji}@${px}`;
		let tex = this.textureCache.get(cacheKey);
		if (!tex) {
			tex = Texture.from(shogiPieceCanvas(px, piece.role, kanji));
			this.textureCache.set(cacheKey, tex);
		}
		const sp = new Sprite(tex);
		sp.anchor.set(0.5);
		sp.width = this.cell * 0.96;
		sp.height = this.cell * 0.96;
		// The side at the top of the board points down.
		if ((piece.side === 'w') === !!this.state?.flipped) sp.rotation = Math.PI;
		c.addChild(sp);
		return c;
	}

	/** Intersection grid with star points, on wood or on the app background. */
	private drawGomokuBoard(): void {
		const s = this.state!;
		const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
		const canvas = document.createElement('canvas');
		canvas.width = Math.max(1, Math.round(this.width * dpr));
		canvas.height = Math.max(1, Math.round(this.height * dpr));
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.scale(dpr, dpr);
		const w = this.width;
		const h = this.height;
		const background = s.boardBackground !== false;
		if (background) {
			const wood = ctx.createLinearGradient(0, 0, w * 0.8, h);
			wood.addColorStop(0, '#f3d7a1');
			wood.addColorStop(1, '#e2b877');
			ctx.fillStyle = wood;
			ctx.fillRect(0, 0, w, h);
		}
		const ink = background ? '#5a3a1e' : isDarkColor(this.theme.pageBg) ? '#a1a8b3' : '#737984';
		const X = (f: number) => this.pad + f * this.cell;
		const Y = (r: number) => this.pad + r * this.cell;
		const last = s.files - 1;
		ctx.strokeStyle = ink;
		ctx.lineWidth = Math.max(1, this.cell * 0.035);
		ctx.strokeRect(X(0), Y(0), last * this.cell, (s.ranks - 1) * this.cell);
		ctx.beginPath();
		for (let i = 1; i < last; i++) {
			ctx.moveTo(X(i), Y(0));
			ctx.lineTo(X(i), Y(s.ranks - 1));
		}
		for (let i = 1; i < s.ranks - 1; i++) {
			ctx.moveTo(X(0), Y(i));
			ctx.lineTo(X(last), Y(i));
		}
		ctx.lineWidth = Math.max(0.8, this.cell * 0.022);
		ctx.stroke();
		ctx.fillStyle = ink;
		const mid = Math.floor(last / 2);
		// Go star points: 3-3 corners on 9×9, 4-4 corners on 13×13, plus the centre.
		const edge = s.gameType === 'go' ? (s.files === 9 ? 2 : 3) : 3;
		const stars =
			s.gameType === 'go' && s.files === 9
				? [
						[edge, edge],
						[last - edge, edge],
						[mid, mid],
						[edge, last - edge],
						[last - edge, last - edge]
					]
				: [
						[edge, edge],
						[last - edge, edge],
						[mid, mid],
						[edge, s.ranks - 1 - edge],
						[last - edge, s.ranks - 1 - edge],
						...(s.gameType === 'go'
							? [
									[mid, edge],
									[mid, s.ranks - 1 - edge],
									[edge, mid],
									[last - edge, mid]
								]
							: [])
					];
		for (const [f, r] of stars) {
			ctx.beginPath();
			ctx.arc(X(f), Y(r), Math.max(2, this.cell * 0.09), 0, Math.PI * 2);
			ctx.fill();
		}
		const tex = Texture.from(canvas);
		const sp = new Sprite(tex);
		sp.width = w;
		sp.height = h;
		this.boardLayer.addChild(sp);
	}

	private dragArt(piece: PieceView): Container {
		if (othelloGame(this.state?.gameType)) return this.othelloPiece(piece);
		if (this.state?.gameType === 'checkers') return this.checkersPiece(piece);
		if (this.state?.gameType === 'shogi') return this.shogiPiece(piece);
		return this.state!.intersections ? this.xiangqiPiece(piece) : this.chessPiece(piece);
	}

	/** Reversi disc: black for the first player (side 'w'), white for the other. */
	private othelloPiece(piece: PieceView): Container {
		const darkSide = piece.side === 'w';
		if (this.state?.othelloDiscStyle === '3d') {
			const tex = this.getOthelloDiscTexture(darkSide);
			if (tex) {
				const c = new Container();
				const sp = new Sprite(tex);
				sp.anchor.set(0.5);
				const size = this.cell * 0.96;
				sp.width = size;
				sp.height = size;
				c.addChild(sp);
				return c;
			}
		}
		const c = new Container();
		const g = new Graphics();
		const r = this.cell * 0.39;
		const face = darkSide ? '#1f2428' : '#f8f6f0';
		const edge = darkSide ? '#0b0d10' : '#b5afa2';
		const ring = darkSide ? '#3e464f' : '#ded8cb';
		g.circle(r * 0.04, r * 0.09, r).fill({ color: '#000000', alpha: 0.22 });
		g.circle(0, 0, r).fill(face);
		g.circle(0, 0, r).stroke({ color: edge, width: Math.max(1, this.cell * 0.025) });
		g.circle(0, 0, r * 0.72).stroke({ color: ring, width: Math.max(1, this.cell * 0.028) });
		c.addChild(g);
		return c;
	}

	private getOthelloDiscTexture(darkSide: boolean): Texture | null {
		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		const logicalSize = this.cell * 0.96;
		const px = Math.max(48, Math.round((logicalSize * dpr) / 8) * 8);
		const cacheKey = `othello:3d:${darkSide ? 'b' : 'w'}@${px}`;
		const cached = this.textureCache.get(cacheKey);
		if (cached) return cached;

		const canvas = document.createElement('canvas');
		canvas.width = px;
		canvas.height = px;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;

		const cx = px / 2;
		const cy = px * 0.475;
		const r = px * 0.405;
		const depth = r * 0.14;

		// 1. Soft cast shadow on the felt
		ctx.save();
		ctx.shadowColor = 'rgba(4, 18, 10, 0.45)';
		ctx.shadowBlur = r * 0.22;
		ctx.shadowOffsetX = r * 0.04;
		ctx.shadowOffsetY = r * 0.14;
		ctx.beginPath();
		ctx.arc(cx, cy + depth * 0.7, r * 0.98, 0, Math.PI * 2);
		ctx.fillStyle = '#090d0b';
		ctx.fill();
		ctx.restore();

		// 2. Opposite-face underside lip (signature two-sided Reversi disc)
		const lipGrad = ctx.createLinearGradient(cx - r, cy, cx + r, cy + r);
		if (darkSide) {
			lipGrad.addColorStop(0, '#e5e0d4');
			lipGrad.addColorStop(0.55, '#c7c1b3');
			lipGrad.addColorStop(1, '#928c7e');
		} else {
			lipGrad.addColorStop(0, '#454c54');
			lipGrad.addColorStop(0.55, '#23282e');
			lipGrad.addColorStop(1, '#0d1013');
		}
		ctx.beginPath();
		ctx.arc(cx, cy + depth, r, 0, Math.PI * 2);
		ctx.fillStyle = lipGrad;
		ctx.fill();

		// 3. Upper half of cylinder edge (current face colour)
		const rimGrad = ctx.createLinearGradient(cx - r, cy - r * 0.2, cx + r, cy + r);
		if (darkSide) {
			rimGrad.addColorStop(0, '#3e454e');
			rimGrad.addColorStop(0.5, '#1d2227');
			rimGrad.addColorStop(1, '#0a0c0f');
		} else {
			rimGrad.addColorStop(0, '#ffffff');
			rimGrad.addColorStop(0.5, '#ded8cb');
			rimGrad.addColorStop(1, '#aba496');
		}
		ctx.beginPath();
		ctx.arc(cx, cy + depth * 0.45, r, 0, Math.PI * 2);
		ctx.fillStyle = rimGrad;
		ctx.fill();

		// 4. Sculpted top face with top-left key light
		const faceGrad = ctx.createRadialGradient(
			cx - r * 0.3,
			cy - r * 0.34,
			r * 0.06,
			cx,
			cy,
			r * 1.05
		);
		if (darkSide) {
			faceGrad.addColorStop(0, '#5a636e');
			faceGrad.addColorStop(0.32, '#2d333a');
			faceGrad.addColorStop(0.75, '#171b1f');
			faceGrad.addColorStop(1, '#0b0e11');
		} else {
			faceGrad.addColorStop(0, '#ffffff');
			faceGrad.addColorStop(0.45, '#f6f3ec');
			faceGrad.addColorStop(0.82, '#ded8cb');
			faceGrad.addColorStop(1, '#bbb4a6');
		}
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fillStyle = faceGrad;
		ctx.fill();

		// 5. Subtle recessed inner dish
		const dishR = r * 0.72;
		const dishGrad = ctx.createRadialGradient(
			cx + r * 0.16,
			cy + r * 0.18,
			r * 0.05,
			cx,
			cy,
			dishR
		);
		if (darkSide) {
			dishGrad.addColorStop(0, '#2c3239');
			dishGrad.addColorStop(0.7, '#1b2025');
			dishGrad.addColorStop(1, '#101317');
		} else {
			dishGrad.addColorStop(0, '#fcfaf5');
			dishGrad.addColorStop(0.7, '#ebe6dc');
			dishGrad.addColorStop(1, '#d3ccbe');
		}
		ctx.beginPath();
		ctx.arc(cx, cy, dishR, 0, Math.PI * 2);
		ctx.fillStyle = dishGrad;
		ctx.fill();
		ctx.strokeStyle = darkSide ? 'rgba(255, 255, 255, 0.14)' : 'rgba(90, 82, 68, 0.24)';
		ctx.lineWidth = Math.max(1, r * 0.035);
		ctx.stroke();

		// 6. Specular highlight arc along upper-left bevel
		ctx.beginPath();
		ctx.arc(cx, cy, r * 0.9, Math.PI * 1.1, Math.PI * 1.72);
		ctx.strokeStyle = darkSide ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.85)';
		ctx.lineWidth = Math.max(1.2, r * 0.045);
		ctx.lineCap = 'round';
		ctx.stroke();

		const tex = Texture.from(canvas);
		this.textureCache.set(cacheKey, tex);
		return tex;
	}

	/** Checkers disc: dark for the first player, light for the other; kings wear a crown. */
	private checkersPiece(piece: PieceView): Container {
		const darkSide = checkersDarkFirst(checkersRulesOf(this.state?.setup))
			? piece.side === 'w'
			: piece.side === 'b';
		if (this.state?.checkersPieceStyle === '3d') {
			const tex = this.getCheckersPieceTexture(darkSide, piece.role === 'king');
			if (tex) {
				const c = new Container();
				const sp = new Sprite(tex);
				sp.anchor.set(0.5);
				const size = this.cell * 0.96;
				sp.width = size;
				sp.height = size;
				c.addChild(sp);
				return c;
			}
		}
		const c = new Container();
		const g = new Graphics();
		const r = this.cell * 0.38;
		const face = darkSide ? '#3b2a22' : '#f6efe2';
		const edge = darkSide ? '#1c120d' : '#b9a98f';
		const ring = darkSide ? '#6b4c3b' : '#d8cbb4';
		g.circle(r * 0.05, r * 0.12, r).fill({ color: '#000000', alpha: 0.25 });
		g.circle(0, r * 0.06, r).fill(edge);
		g.circle(0, 0, r).fill(face);
		g.circle(0, 0, r).stroke({ color: edge, width: Math.max(1, this.cell * 0.025) });
		g.circle(0, 0, r * 0.7).stroke({ color: ring, width: Math.max(1, this.cell * 0.03) });
		if (piece.role === 'king') {
			const k = r * 0.42;
			g.poly([
				-k,
				k * 0.55,
				-k,
				-k * 0.35,
				-k * 0.5,
				k * 0.05,
				0,
				-k * 0.6,
				k * 0.5,
				k * 0.05,
				k,
				-k * 0.35,
				k,
				k * 0.55
			]).fill('#f2b632');
			g.poly([
				-k,
				k * 0.55,
				-k,
				-k * 0.35,
				-k * 0.5,
				k * 0.05,
				0,
				-k * 0.6,
				k * 0.5,
				k * 0.05,
				k,
				-k * 0.35,
				k,
				k * 0.55
			]).stroke({ color: '#9a6a0a', width: Math.max(1, this.cell * 0.02) });
		}
		c.addChild(g);
		return c;
	}

	private getCheckersPieceTexture(darkSide: boolean, isKing: boolean): Texture | null {
		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		const logicalSize = this.cell * 0.96;
		const px = Math.max(48, Math.round((logicalSize * dpr) / 8) * 8);
		const cacheKey = `checkers:3d:${darkSide ? 'd' : 'l'}:${isKing ? 'k' : 'm'}@${px}`;
		const cached = this.textureCache.get(cacheKey);
		if (cached) return cached;

		const canvas = document.createElement('canvas');
		canvas.width = px;
		canvas.height = px;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;

		const cx = px / 2;
		const cy = px * (isKing ? 0.455 : 0.475);
		const r = px * 0.4;
		const depth = r * (isKing ? 0.19 : 0.13);

		// 1. Soft drop shadow
		ctx.save();
		ctx.shadowColor = 'rgba(18, 9, 3, 0.42)';
		ctx.shadowBlur = r * 0.22;
		ctx.shadowOffsetX = r * 0.05;
		ctx.shadowOffsetY = r * 0.14;
		ctx.beginPath();
		ctx.arc(cx, cy + depth * 0.8, r * 0.98, 0, Math.PI * 2);
		ctx.fillStyle = darkSide ? '#120a06' : '#6c5a43';
		ctx.fill();
		ctx.restore();

		// 2. Extruded 3D wooden side wall
		const wallGrad = ctx.createLinearGradient(cx - r, cy, cx + r, cy + r);
		if (darkSide) {
			wallGrad.addColorStop(0, '#5a3f30');
			wallGrad.addColorStop(0.5, '#2b1c14');
			wallGrad.addColorStop(1, '#120b07');
		} else {
			wallGrad.addColorStop(0, '#e8dbc2');
			wallGrad.addColorStop(0.5, '#bda784');
			wallGrad.addColorStop(1, '#856e4d');
		}
		ctx.beginPath();
		ctx.arc(cx, cy + depth, r, 0, Math.PI * 2);
		ctx.fillStyle = wallGrad;
		ctx.fill();

		// King stacked mid-seam
		if (isKing) {
			ctx.beginPath();
			ctx.arc(cx, cy + depth * 0.52, r * 0.99, Math.PI * 0.08, Math.PI * 0.92);
			ctx.strokeStyle = darkSide ? 'rgba(0, 0, 0, 0.45)' : 'rgba(98, 78, 48, 0.4)';
			ctx.lineWidth = Math.max(1.2, r * 0.04);
			ctx.stroke();
		}

		// 3. Top beveled rim & dome
		const topGrad = ctx.createRadialGradient(
			cx - r * 0.3,
			cy - r * 0.32,
			r * 0.08,
			cx,
			cy,
			r * 1.05
		);
		if (darkSide) {
			topGrad.addColorStop(0, '#785846');
			topGrad.addColorStop(0.42, '#432e23');
			topGrad.addColorStop(0.82, '#241711');
			topGrad.addColorStop(1, '#140c08');
		} else {
			topGrad.addColorStop(0, '#ffffff');
			topGrad.addColorStop(0.48, '#f5ead6');
			topGrad.addColorStop(0.84, '#d9c4a3');
			topGrad.addColorStop(1, '#b39973');
		}
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fillStyle = topGrad;
		ctx.fill();

		// 4. Turned-wood concentric dish & rings
		const dishR = r * 0.72;
		const dishGrad = ctx.createRadialGradient(
			cx + r * 0.16,
			cy + r * 0.18,
			r * 0.06,
			cx,
			cy,
			dishR
		);
		if (darkSide) {
			dishGrad.addColorStop(0, '#4d3629');
			dishGrad.addColorStop(0.7, '#2d1e16');
			dishGrad.addColorStop(1, '#1a100b');
		} else {
			dishGrad.addColorStop(0, '#fbf6eb');
			dishGrad.addColorStop(0.7, '#e7d6b8');
			dishGrad.addColorStop(1, '#cbb48e');
		}
		ctx.beginPath();
		ctx.arc(cx, cy, dishR, 0, Math.PI * 2);
		ctx.fillStyle = dishGrad;
		ctx.fill();
		ctx.strokeStyle = darkSide ? 'rgba(255, 224, 194, 0.18)' : 'rgba(120, 94, 58, 0.34)';
		ctx.lineWidth = Math.max(1.2, r * 0.042);
		ctx.stroke();

		ctx.beginPath();
		ctx.arc(cx, cy, r * 0.5, 0, Math.PI * 2);
		ctx.strokeStyle = darkSide ? 'rgba(255, 224, 194, 0.12)' : 'rgba(120, 94, 58, 0.22)';
		ctx.lineWidth = Math.max(1, r * 0.03);
		ctx.stroke();

		// 5. Upper-left rim highlight
		ctx.beginPath();
		ctx.arc(cx, cy, r * 0.9, Math.PI * 1.1, Math.PI * 1.75);
		ctx.strokeStyle = darkSide ? 'rgba(255, 232, 208, 0.24)' : 'rgba(255, 255, 255, 0.8)';
		ctx.lineWidth = Math.max(1.2, r * 0.045);
		ctx.lineCap = 'round';
		ctx.stroke();

		// 6. Embossed metallic gold crown for kings
		if (isKing) {
			const k = r * 0.44;
			const drawCrownPath = () => {
				ctx.beginPath();
				ctx.moveTo(cx - k, cy + k * 0.54);
				ctx.lineTo(cx - k, cy - k * 0.34);
				ctx.lineTo(cx - k * 0.48, cy + k * 0.04);
				ctx.lineTo(cx, cy - k * 0.58);
				ctx.lineTo(cx + k * 0.48, cy + k * 0.04);
				ctx.lineTo(cx + k, cy - k * 0.34);
				ctx.lineTo(cx + k, cy + k * 0.54);
				ctx.closePath();
			};
			ctx.save();
			ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
			ctx.shadowBlur = r * 0.1;
			ctx.shadowOffsetY = r * 0.06;
			const goldGrad = ctx.createLinearGradient(cx - k, cy - k * 0.6, cx + k, cy + k * 0.6);
			goldGrad.addColorStop(0, '#fff2ad');
			goldGrad.addColorStop(0.45, '#f4ba36');
			goldGrad.addColorStop(1, '#b87408');
			drawCrownPath();
			ctx.fillStyle = goldGrad;
			ctx.fill();
			ctx.restore();

			drawCrownPath();
			ctx.strokeStyle = '#7c4c06';
			ctx.lineWidth = Math.max(1, r * 0.045);
			ctx.lineJoin = 'round';
			ctx.stroke();
		}

		const tex = Texture.from(canvas);
		this.textureCache.set(cacheKey, tex);
		return tex;
	}

	private clearStoneLabels(): void {
		const old = this.stoneLabels;
		if (!old) return;
		const texture = old.texture;
		old.mask = null;
		old.destroy();
		texture.destroy(true);
		this.stoneLabels = null;
		this.stoneLabelsKey = '';
		this.stoneLabelsHoverKey = '';
	}

	private drawStoneLabels(): void {
		const s = this.state!;
		const show = stoneGame(s.gameType) && !!s.showCoords && this.cell >= GOMOKU_LABEL_MIN_CELL;
		this.app.canvas.dataset.stoneLabels = show ? 'true' : 'false';
		if (!show) {
			this.clearStoneLabels();
			return;
		}
		const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
		const dark = s.boardBackground === false && isDarkColor(this.theme.pageBg);
		const occupied = s.pieces.map((p) => p.square).sort();
		const geometry = [this.cell, this.width, this.height, s.flipped, !!s.mirrored, dpr, dark].join(
			'|'
		);
		const key = geometry + '#' + occupied.join(',');
		if (this.stoneLabels && key === this.stoneLabelsKey) return;
		const reuse = this.stoneLabels !== null && this.stoneLabelsKey.split('#')[0] === geometry;
		const canvas = reuse
			? (this.stoneLabels!.texture.source.resource as HTMLCanvasElement)
			: document.createElement('canvas');
		if (!reuse) {
			canvas.width = Math.max(1, Math.round(this.width * dpr));
			canvas.height = Math.max(1, Math.round(this.height * dpr));
		}
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		ctx.setTransform(1, 0, 0, 1, 0, 0);
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.scale(dpr, dpr);
		const size = Math.min(9, Math.max(7, this.cell * 0.19));
		ctx.font = '500 ' + size + 'px system-ui, -apple-system, sans-serif';
		ctx.textAlign = 'left';
		ctx.textBaseline = 'alphabetic';
		ctx.fillStyle = dark ? '#bdbdbd' : '#000000';
		const gap = Math.max(2.5, this.cell * 0.075);
		const hidden = new Set(occupied);
		for (let rank = 0; rank < s.ranks; rank++) {
			for (let file = 0; file < s.files; file++) {
				const square = this.name(file, rank);
				if (hidden.has(square)) continue;
				const c = this.center(square)!;
				const label = s.gameType === 'go' ? goLabel(square, s.files) : gomokuLabel(square);
				const m = ctx.measureText(label);
				// Just below and left of the intersection, clear of both grid lines.
				const x = c.x - gap - m.actualBoundingBoxRight;
				const y = c.y + gap + m.actualBoundingBoxAscent;
				ctx.fillText(label, x, y);
			}
		}
		if (reuse) {
			this.stoneLabels!.texture.source.update();
		} else {
			this.clearStoneLabels();
			this.stoneLabels = new Sprite(Texture.from(canvas));
			this.stoneLabels.width = this.width;
			this.stoneLabels.height = this.height;
			this.stoneLabels.eventMode = 'none';
			this.markLayer.addChildAt(this.stoneLabels, 0);
		}
		this.stoneLabelsKey = key;
		this.updateStoneLabelMask();
	}

	/** Hide the label at the hovered intersection without repainting the label texture. */
	private updateStoneLabelMask(): void {
		const labels = this.stoneLabels;
		if (!labels) return;
		const ghost = this.stoneGhost.visible ? (this.app.canvas.dataset.stoneGhost ?? '') : '';
		const square = ghost.split(':')[0];
		const key = square + ':' + this.cell;
		if (key === this.stoneLabelsHoverKey) return;
		this.stoneLabelsHoverKey = key;
		this.stoneLabelMask.clear();
		const c = square ? this.center(square) : null;
		if (!c) {
			labels.mask = null;
			return;
		}
		this.stoneLabelMask
			.rect(c.x - this.cell * 0.675, c.y + 1, this.cell * 0.675 - 1, this.cell * 0.675 - 1)
			.fill(0xffffff);
		labels.setMask({ mask: this.stoneLabelMask, inverse: true });
	}

	private onStoneHover = (e: PointerEvent): void => {
		if (this.destroyed || !this.app.renderer) return;
		if (!stoneGame(this.state?.gameType)) return;
		// The event itself identifies the pointer, including a mouse attached to a tablet.
		if (e.pointerType !== 'mouse') {
			this.onStoneLeave();
			return;
		}
		this.hoverPoint = { x: e.clientX, y: e.clientY };
		if (this.updateStoneGhost() && !this.paused) this.app.render();
	};

	private onStoneLeave = (): void => {
		this.hoverPoint = null;
		if (this.updateStoneGhost() && !this.paused && this.app.renderer && !this.destroyed)
			this.app.render();
	};

	/** Move the single preview graphic; hovering never updates the Svelte board state. */
	private updateStoneGhost(): boolean {
		const changed = this.positionStoneGhost();
		this.updateStoneLabelMask();
		return changed;
	}

	private reducedMotion(): boolean {
		return matchMedia('(prefers-reduced-motion: reduce)').matches;
	}

	private hideStoneGhost(immediate: boolean): boolean {
		const before = this.app.canvas.dataset.stoneGhost ?? '';
		this.app.canvas.dataset.stoneGhost = '';
		this.ghostTarget = null;
		if (immediate || this.reducedMotion() || !this.stoneGhost.visible) {
			this.ghostMotion = false;
			this.ghostAlphaTarget = 0;
			this.stoneGhost.alpha = 1;
			this.stoneGhost.visible = false;
			this.syncTicker();
			return before !== '' || this.stoneGhost.visible;
		}
		this.ghostAlphaTarget = 0;
		this.ghostMotion = true;
		this.syncTicker();
		return before !== '';
	}

	private positionStoneGhost(): boolean {
		const s = this.state;
		const side =
			(stoneGame(s?.gameType) || othelloGame(s?.gameType)) && !this.paused
				? s.liveStones?.preview
				: null;
		let square: string | null = null;
		let occupied = false;
		if (side && this.hoverPoint && s) {
			const r = this.app.canvas.getBoundingClientRect();
			const { x, y } = this.hoverPoint;
			if (r.width > 0 && r.height > 0 && x >= r.left && x < r.right && y >= r.top && y < r.bottom) {
				square = this.squareAtPoint(
					((x - r.left) * this.width) / r.width,
					((y - r.top) * this.height) / r.height
				);
				if (square && s.pieces.some((p) => p.square === square)) {
					square = null;
					occupied = true;
				}
				if (square && othelloGame(s.gameType) && !s.targets.some((t) => t.to === square))
					square = null;
			}
		}
		const before = this.app.canvas.dataset.stoneGhost ?? '';
		const after = square && side ? square + ':' + side : '';
		if (!square || !side) {
			return this.hideStoneGhost(occupied || this.paused);
		}
		const plainDark = this.state?.boardBackground === false && isDarkColor(this.theme.pageBg);
		const key = side + ':' + this.cell + ':' + plainDark;
		let changed = before !== after || !this.stoneGhost.visible;
		if (key !== this.stoneGhostKey) {
			this.stoneGhostKey = key;
			const r = this.cell * 0.44;
			const darkGhost = this.state?.boardBackground === false && isDarkColor(this.theme.pageBg);
			this.stoneGhost
				.clear()
				.circle(0, 0, r)
				.fill({ color: side === 'w' ? '#1f2328' : '#fbfaf7', alpha: 0.42 })
				.circle(0, 0, r)
				.stroke({
					color: side === 'w' ? (darkGhost ? '#cbd0d6' : '#1f2328') : '#6b5335',
					alpha: 0.65,
					width: Math.max(1, this.cell * 0.035)
				});
			changed = true;
		}
		const c = this.center(square)!;
		const appearing = !this.stoneGhost.visible;
		this.ghostTarget = { x: c.x, y: c.y };
		this.ghostAlphaTarget = 1;
		if (this.reducedMotion()) {
			if (this.stoneGhost.x !== c.x || this.stoneGhost.y !== c.y) changed = true;
			this.stoneGhost.position.set(c.x, c.y);
			this.stoneGhost.alpha = 1;
			this.ghostMotion = false;
		} else {
			if (appearing) {
				this.stoneGhost.position.set(c.x, c.y);
				this.stoneGhost.alpha = 0;
			}
			this.ghostMotion = true;
			changed = true;
			this.syncTicker();
		}
		this.stoneGhost.visible = true;
		this.app.canvas.dataset.stoneGhost = after;
		return changed;
	}

	private tickStoneGhost(dtMs: number): void {
		if (!this.ghostMotion) return;
		const dt = Math.min(Math.max(dtMs, 0), 64);
		// tau 28ms reaches ~95% in about 85ms, independent of frame rate.
		const k = 1 - Math.exp(-dt / 28);
		if (this.ghostTarget) {
			const dx = this.ghostTarget.x - this.stoneGhost.x;
			const dy = this.ghostTarget.y - this.stoneGhost.y;
			this.stoneGhost.position.set(this.stoneGhost.x + dx * k, this.stoneGhost.y + dy * k);
		}
		// tau 40ms fades in about 120ms.
		const ka = 1 - Math.exp(-dt / 40);
		this.stoneGhost.alpha += (this.ghostAlphaTarget - this.stoneGhost.alpha) * ka;
		const dist = this.ghostTarget
			? Math.hypot(this.ghostTarget.x - this.stoneGhost.x, this.ghostTarget.y - this.stoneGhost.y)
			: 0;
		if (dist < 0.35 && Math.abs(this.stoneGhost.alpha - this.ghostAlphaTarget) < 0.02) {
			if (this.ghostTarget) this.stoneGhost.position.set(this.ghostTarget.x, this.ghostTarget.y);
			this.stoneGhost.alpha = this.ghostAlphaTarget;
			if (this.ghostAlphaTarget === 0) this.stoneGhost.visible = false;
			this.ghostMotion = false;
		}
	}

	private applyStoneAnimation(): void {
		const a = this.stoneAnim;
		this.stoneMark.visible = true;
		if (!a) {
			this.stoneRing.visible = false;
			this.stoneMark.scale.set(1);
			this.resetStoneMark();
			return;
		}
		const c = this.center(a.square);
		const node = this.sprites.get(a.square);
		const elapsed = performance.now() - a.start;
		if (!c || !node || elapsed >= GOMOKU_RING_MS) {
			this.stoneAnim = null;
			if (c && node) {
				node.position.set(c.x, c.y);
				node.scale.set(1);
			}
			this.stoneRing.visible = false;
			this.stoneMark.scale.set(1);
			this.resetStoneMark();
			return;
		}
		const pop = Math.min(1, elapsed / GOMOKU_POP_MS);
		const scale =
			pop < 0.65
				? 0.55 + (1.12 - 0.55) * easeOut(pop / 0.65)
				: 1.12 - 0.12 * easeOut((pop - 0.65) / 0.35);
		const y = c.y - this.cell * 0.18 * (1 - easeOut(pop));
		node.position.set(c.x, y);
		node.scale.set(scale);
		this.stoneMark.position.set(c.x, y);
		this.stoneMark.scale.set(scale);

		if (!this.stoneRingDrawn) {
			this.stoneRing
				.circle(0, 0, 20)
				.stroke({ color: '#fff7d6', alpha: 0.95, width: 5 })
				.circle(0, 0, 20)
				.stroke({ color: '#1d4ed8', alpha: 1, width: 2.8 });
			this.stoneRingDrawn = true;
		}
		const progress = elapsed / GOMOKU_RING_MS;
		const pulse = (progress * 3) % 1;
		this.stoneRing.position.set(c.x, c.y);
		this.stoneRing.scale.set((this.cell * (0.46 + 0.18 * pulse)) / 20);
		this.stoneRing.alpha = (1 - pulse * 0.45) * (1 - progress * 0.55);
		this.stoneRing.visible = true;
	}

	private stoneRingDrawn = false;

	private resetStoneMark(): void {
		this.stoneMark.scale.set(1);
		const last =
			stoneGame(this.state?.gameType) || othelloGame(this.state?.gameType)
				? this.state.lastMove
				: null;
		const c = last ? this.center(last.to) : null;
		if (c) this.stoneMark.position.set(c.x, c.y);
	}

	private gomokuStone(piece: PieceView): Container {
		const c = new Container();
		const g = new Graphics();
		const r = this.cell * 0.44;
		const black = piece.side === 'w';
		const darkPage = this.state?.boardBackground === false && isDarkColor(this.theme.pageBg);
		g.circle(r * 0.06, r * 0.1, r).fill({ color: '#000000', alpha: 0.22 });
		g.circle(0, 0, r).fill(black ? '#1f2328' : '#fbfaf7');
		g.circle(0, 0, r).stroke({
			color: black ? (darkPage ? '#9ca3af' : '#0b0d10') : '#b8b2a6',
			width: Math.max(1, this.cell * 0.025)
		});
		g.ellipse(-r * 0.32, -r * 0.36, r * 0.3, r * 0.2).fill({
			color: '#ffffff',
			alpha: black ? 0.22 : 0.9
		});
		c.addChild(g);
		return c;
	}

	/** Go stone: flat 2D diagram style or shaded 3D slate & clamshell style. */
	private goStone(piece: PieceView): Container {
		const black = piece.side === 'w';
		const darkPage = this.state?.boardBackground === false && isDarkColor(this.theme.pageBg);
		if (this.state?.goStoneStyle === '3d') {
			const tex = this.getGoStoneTexture(black, darkPage);
			if (tex) {
				const c = new Container();
				const sp = new Sprite(tex);
				sp.anchor.set(0.5);
				const size = this.cell * 1.04;
				sp.width = size;
				sp.height = size;
				c.addChild(sp);
				return c;
			}
		}
		const c = new Container();
		const g = new Graphics();
		const r = this.cell * 0.44;
		g.circle(r * 0.04, r * 0.07, r).fill({ color: '#000000', alpha: 0.16 });
		g.circle(0, 0, r).fill(black ? '#1f2328' : '#fbfaf7');
		g.circle(0, 0, r).stroke({
			color: black ? (darkPage ? '#9ca3af' : '#0b0d10') : '#b8b2a6',
			width: Math.max(1, this.cell * 0.028)
		});
		c.addChild(g);
		return c;
	}

	private getGoStoneTexture(black: boolean, darkPage: boolean): Texture | null {
		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		const logicalSize = this.cell * 1.04;
		const px = Math.max(48, Math.round((logicalSize * dpr) / 8) * 8);
		const cacheKey = `go:3d:${black ? 'b' : 'w'}:${darkPage ? 'd' : 'l'}@${px}`;
		const cached = this.textureCache.get(cacheKey);
		if (cached) return cached;

		const canvas = document.createElement('canvas');
		canvas.width = px;
		canvas.height = px;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;

		const cx = px / 2;
		const cy = px / 2;
		const r = px * 0.425;

		// 1. Soft directional cast shadow on the goban
		ctx.save();
		ctx.shadowColor = 'rgba(20, 12, 4, 0.42)';
		ctx.shadowBlur = r * 0.24;
		ctx.shadowOffsetX = r * 0.08;
		ctx.shadowOffsetY = r * 0.14;
		ctx.beginPath();
		ctx.arc(cx, cy, r * 0.97, 0, Math.PI * 2);
		ctx.fillStyle = '#0e0b08';
		ctx.fill();
		ctx.restore();

		// 2. Convex stone body (Nachi-guro slate vs Hamaguri clamshell)
		const grad = ctx.createRadialGradient(
			cx - r * 0.34,
			cy - r * 0.36,
			r * 0.05,
			cx + r * 0.05,
			cy + r * 0.05,
			r * 1.15
		);
		if (black) {
			grad.addColorStop(0, '#636c77');
			grad.addColorStop(0.24, '#323840');
			grad.addColorStop(0.65, '#16191d');
			grad.addColorStop(1, '#07080a');
		} else {
			grad.addColorStop(0, '#ffffff');
			grad.addColorStop(0.38, '#f8f5ee');
			grad.addColorStop(0.76, '#ddd7ca');
			grad.addColorStop(1, '#ada698');
		}
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fillStyle = grad;
		ctx.fill();

		// 3. Delicate clamshell grain arcs on white stone
		if (!black) {
			ctx.save();
			ctx.beginPath();
			ctx.arc(cx, cy, r * 0.96, 0, Math.PI * 2);
			ctx.clip();
			ctx.strokeStyle = 'rgba(170, 160, 142, 0.18)';
			ctx.lineWidth = Math.max(0.8, r * 0.028);
			for (let i = -3; i <= 3; i++) {
				ctx.beginPath();
				ctx.arc(cx - r * 0.65, cy + r * 0.45, r * (1.1 + i * 0.13), -0.9, 0.6);
				ctx.stroke();
			}
			ctx.restore();
		}

		// 4. Soft specular highlight & rim definition
		const spec = ctx.createRadialGradient(
			cx - r * 0.36,
			cy - r * 0.38,
			0,
			cx - r * 0.36,
			cy - r * 0.38,
			r * 0.38
		);
		spec.addColorStop(0, black ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.92)');
		spec.addColorStop(1, 'rgba(255, 255, 255, 0)');
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fillStyle = spec;
		ctx.fill();

		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.strokeStyle = black
			? darkPage
				? 'rgba(156, 163, 175, 0.6)'
				: 'rgba(0, 0, 0, 0.45)'
			: 'rgba(130, 122, 108, 0.42)';
		ctx.lineWidth = Math.max(0.8, r * 0.03);
		ctx.stroke();

		const tex = Texture.from(canvas);
		this.textureCache.set(cacheKey, tex);
		return tex;
	}

	private drawCornerBrackets(
		g: Graphics,
		cx: number,
		cy: number,
		half: number,
		arm: number,
		color: string,
		width: number,
		alpha: number
	): void {
		// Top-left
		g.moveTo(cx - half, cy - half + arm)
			.lineTo(cx - half, cy - half)
			.lineTo(cx - half + arm, cy - half);
		// Top-right
		g.moveTo(cx + half - arm, cy - half)
			.lineTo(cx + half, cy - half)
			.lineTo(cx + half, cy - half + arm);
		// Bottom-left
		g.moveTo(cx - half, cy + half - arm)
			.lineTo(cx - half, cy + half)
			.lineTo(cx - half + arm, cy + half);
		// Bottom-right
		g.moveTo(cx + half - arm, cy + half)
			.lineTo(cx + half, cy + half)
			.lineTo(cx + half, cy + half - arm);
		g.stroke({ color, width, alpha, cap: 'round', join: 'round' });
	}

	/** Go: atari rings, and after scoring the territory squares and dead stones. */
	private drawGoMarks(): void {
		const s = this.state;
		if (!s || s.gameType !== 'go') return;
		const g = this.markG;
		for (const sq of s.atari ?? []) {
			const c = this.center(sq);
			if (c)
				g.circle(c.x, c.y, this.cell * 0.5).stroke({
					color: '#f97316',
					width: Math.max(2, this.cell * 0.07),
					alpha: 0.95
				});
		}
		for (const m of s.territory ?? []) {
			const c = this.center(m.square);
			if (!c) continue;
			const black = m.owner === 'w';
			if (m.dead) {
				const r = this.cell * 0.26;
				g.moveTo(c.x - r, c.y - r).lineTo(c.x + r, c.y + r);
				g.moveTo(c.x + r, c.y - r).lineTo(c.x - r, c.y + r);
				g.stroke({ color: '#ef4444', width: Math.max(2, this.cell * 0.07) });
			} else {
				const h = this.cell * 0.16;
				g.rect(c.x - h, c.y - h, h * 2, h * 2).fill({
					color: black ? '#1f2328' : '#ffffff',
					alpha: 0.85
				});
				g.rect(c.x - h, c.y - h, h * 2, h * 2).stroke({ color: '#6b7280', width: 1 });
			}
		}
	}

	private drawMarks(): void {
		const s = this.state!;
		const g = this.markG;
		g.clear();
		this.checkPulseG.clear();
		this.drawGoMarks();

		const highlight = (sq: string, color: string, alpha: number) => {
			const c = this.center(sq);
			if (!c) return;
			if (s.intersections) {
				g.circle(c.x, c.y, this.cell * 0.48).fill({ color, alpha });
			} else {
				g.rect(c.x - this.cell / 2, c.y - this.cell / 2, this.cell, this.cell).fill({
					color,
					alpha
				});
			}
		};

		this.stoneMark.clear();
		const mover = this.moverOf(s);
		this.app.canvas.dataset.lastMoveBy = mover ?? '';
		if (s.lastMove && (stoneGame(s.gameType) || othelloGame(s.gameType))) {
			const c = this.center(s.lastMove.to);
			const stone = s.pieces.find((p) => p.square === s.lastMove!.to);
			if (c && stone) {
				this.stoneMark.position.set(c.x, c.y);
				if (mover) {
					// A dot for the player and a diamond for the computer, so colour is not the only cue.
					const r = Math.max(3.5, this.cell * 0.15);
					if (mover === 'player') this.stoneMark.circle(0, 0, r);
					else this.stoneMark.poly([0, -r * 1.35, r * 1.35, 0, 0, r * 1.35, -r * 1.35, 0]);
					this.stoneMark
						.fill(MOVER_COLOR[mover])
						.stroke({ color: '#ffffff', width: Math.max(1, this.cell * 0.025) });
				} else {
					this.stoneMark
						.circle(0, 0, Math.max(2.5, this.cell * 0.12))
						.fill({ color: stone.side === 'w' ? '#fca5a5' : '#dc2626', alpha: 0.9 });
				}
			}
		} else if (s.lastMove) {
			if (s.intersections) {
				const fromC = this.center(s.lastMove.from);
				const toC = this.center(s.lastMove.to);
				const half = this.cell * 0.47;
				const arm = this.cell * 0.16;
				const bw = Math.max(2.2, this.cell * 0.052);
				if (fromC) {
					g.circle(fromC.x, fromC.y, this.cell * 0.18).fill({ color: '#d97706', alpha: 0.34 });
					this.drawCornerBrackets(g, fromC.x, fromC.y, half * 0.88, arm * 0.9, '#b45309', bw, 0.72);
				}
				if (toC) {
					g.circle(toC.x, toC.y, this.cell * 0.49).fill({ color: '#f59e0b', alpha: 0.2 });
					this.drawCornerBrackets(g, toC.x, toC.y, half, arm, '#d97706', bw * 1.1, 0.92);
				}
			} else {
				highlight(s.lastMove.from, '#f6ce56', 0.46);
				highlight(s.lastMove.to, '#f6ce56', 0.56);
			}
		}

		if (s.winLine && s.winLine.length) {
			const pts = s.winLine.map((sq) => this.center(sq)).filter((c) => !!c);
			if (pts.length >= 2) {
				const a = pts[0];
				const b = pts[pts.length - 1];
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const len = Math.hypot(dx, dy) || 1;
				const ext = this.cell * 0.3;
				g.moveTo(a.x - (dx / len) * ext, a.y - (dy / len) * ext)
					.lineTo(b.x + (dx / len) * ext, b.y + (dy / len) * ext)
					.stroke({
						color: '#16a34a',
						width: Math.max(3, this.cell * 0.12),
						alpha: 0.85,
						cap: 'round'
					});
			}
			for (const c of pts) {
				g.circle(c.x, c.y, this.cell * 0.47).stroke({
					color: '#16a34a',
					width: Math.max(2.5, this.cell * 0.07),
					alpha: 0.95
				});
			}
		}

		if (s.selected && s.pieces.some((p) => p.square === s.selected)) {
			if (s.intersections) {
				const c = this.center(s.selected);
				if (c) {
					g.circle(c.x, c.y, this.cell * 0.53).fill({ color: '#f59e0b', alpha: 0.26 });
					g.circle(c.x, c.y, this.cell * 0.49).stroke({
						color: '#f59e0b',
						width: Math.max(2.5, this.cell * 0.065),
						alpha: 0.95
					});
				}
			} else {
				highlight(s.selected, '#fde047', 0.55);
			}
		}

		if (s.checkedKing) {
			const c = this.center(s.checkedKing);
			if (c) {
				if (s.intersections) {
					g.circle(c.x, c.y, this.cell * 0.53).fill({ color: '#dc2626', alpha: 0.28 });
					this.checkPulseG.circle(c.x, c.y, this.cell * 0.5).stroke({
						color: '#ef4444',
						width: Math.max(3, this.cell * 0.08),
						alpha: 0.95
					});
				} else {
					g.circle(c.x, c.y, this.cell * 0.48).fill({ color: '#ef4444', alpha: 0.32 });
					g.circle(c.x, c.y, this.cell * 0.38).fill({ color: '#dc2626', alpha: 0.45 });
				}
			}
		}

		for (const sq of s.threats ?? []) {
			const c = this.center(sq);
			if (!c) continue;
			g.circle(c.x, c.y, this.cell * 0.47).stroke({
				color: '#f59e0b',
				width: Math.max(2.5, this.cell * 0.065),
				alpha: 0.9
			});
		}

		if (!s.intersections) {
			for (const sq of findCapturableSquares(s.gameType, s.pieces, s.selected, s.targets)) {
				highlight(sq, '#e11d48', 0.2);
			}
			for (const sq of s.victims ?? []) highlight(sq, '#e11d48', 0.28);
			this.app.canvas.dataset.checkersVictims = (s.victims ?? []).join(',');
		}

		this.app.canvas.dataset.mustCapture = (s.mustCapture ?? []).join(',');
		for (const sq of s.mustCapture ?? []) {
			const c = this.center(sq);
			if (!c) continue;
			g.circle(c.x, c.y, this.cell * 0.45).stroke({
				color: '#f59e0b',
				width: Math.max(2.5, this.cell * 0.07),
				alpha: 0.95
			});
		}

		for (const t of s.targets) {
			const c = this.center(t.to);
			if (!c) continue;
			if (s.intersections) {
				if (!t.capture) {
					g.circle(c.x, c.y, this.cell * 0.19).fill({ color: '#fef3c7', alpha: 0.8 });
					g.circle(c.x, c.y, this.cell * 0.14).fill({ color: '#15803d', alpha: 0.88 });
				}
			} else if (!t.capture) {
				g.circle(c.x, c.y, this.cell * 0.145).fill({ color: '#0f172a', alpha: 0.22 });
			}
		}
	}

	/** A no-entry sign on each forbidden square, above any piece standing there. */
	private drawBanned(g: Graphics): void {
		const squares = this.state!.banned ?? [];
		this.app.canvas.dataset.banned = squares.join(',');
		const r = this.cell * 0.24;
		const w = Math.max(3, this.cell * 0.07);
		const d = r * Math.SQRT1_2;
		for (const sq of squares) {
			const c = this.center(sq);
			if (!c) continue;
			g.circle(c.x, c.y, r).stroke({ color: '#ffffff', width: w + 3, alpha: 0.95 });
			g.circle(c.x, c.y, r).stroke({ color: '#dc2626', width: w });
			g.moveTo(c.x - d, c.y + d)
				.lineTo(c.x + d, c.y - d)
				.stroke({ color: '#dc2626', width: w });
		}
	}

	/** Arrows (thinking & coach hint), drawn above pieces so they are never occluded. */
	private drawArrows(): void {
		const s = this.state!;
		const g = this.arrowG;
		g.clear();
		const mark = s.hintArrow ?? s.thinkingArrow;
		// Games that place a disc/stone, or a Shogi drop (no origin square), ring the square.
		if (stoneGame(s.gameType) || othelloGame(s.gameType) || (mark && mark.from === mark.to)) {
			const c = mark ? this.center(mark.to) : null;
			if (c) {
				g.circle(c.x, c.y, this.cell * 0.36).stroke({
					color: s.hintArrow ? '#16a34a' : '#0284c7',
					width: Math.max(3, this.cell * 0.09),
					alpha: 0.95
				});
			}
			return;
		}

		if (s.thinkingArrow) {
			const a = this.center(s.thinkingArrow.from);
			const b = this.center(s.thinkingArrow.to);
			if (a && b) {
				const dx = b.x - a.x;
				const dy = b.y - a.y;
				const len = Math.hypot(dx, dy);
				if (len > 4) {
					const ux = dx / len;
					const uy = dy / len;
					const head = this.cell * 0.34;
					const shaftW = Math.max(5, this.cell * 0.13);
					const startX = a.x + ux * this.cell * 0.16;
					const startY = a.y + uy * this.cell * 0.16;
					const tipX = b.x - ux * this.cell * 0.08;
					const tipY = b.y - uy * this.cell * 0.08;
					const endX = tipX - ux * head * 0.72;
					const endY = tipY - uy * head * 0.72;
					g.moveTo(startX, startY)
						.lineTo(endX, endY)
						.stroke({
							color: '#ffffff',
							width: shaftW * 1.9,
							alpha: 0.42,
							cap: 'round'
						});
					const segLen = Math.max(8, this.cell * 0.2);
					const gapLen = Math.max(5, this.cell * 0.11);
					const total = Math.hypot(endX - startX, endY - startY);
					let d = 0;
					while (d < total) {
						const d2 = Math.min(total, d + segLen);
						g.moveTo(startX + ux * d, startY + uy * d)
							.lineTo(startX + ux * d2, startY + uy * d2)
							.stroke({
								color: '#0284c7',
								width: shaftW,
								alpha: 0.88,
								cap: 'round'
							});
						d = d2 + gapLen;
					}
					const px = -uy * head * 0.56;
					const py = ux * head * 0.56;
					g.poly([tipX, tipY, endX + px, endY + py, endX - px, endY - py])
						.fill({ color: '#0284c7', alpha: 0.92 })
						.stroke({ color: '#ffffff', width: 1.5, alpha: 0.8 });
				}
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
					g.poly([tipX, tipY, endX + px, endY + py, endX - px, endY - py])
						.fill({ color: '#16a34a', alpha: 0.92 })
						.stroke({ color: '#ffffff', width: 1.5, alpha: 0.75 });
				}
			}
		}
	}

	/** Capturable enemy pieces, drawn above the pieces so the ring is never hidden. */
	private drawCaptures(): void {
		const s = this.state!;
		const g = this.captureG;
		g.clear();
		this.drawBanned(g);
		const squares = findCapturableSquares(s.gameType, s.pieces, s.selected, s.targets);
		const canvas = this.app.canvas;
		canvas.dataset.captureTargets = squares.join(',');
		canvas.dataset.captureCount = String(squares.length);

		const red = '#e11d48';
		for (const sq of squares) {
			const c = this.center(sq);
			if (!c) continue;
			if (s.intersections) {
				const r = this.cell * 0.5;
				const w = Math.max(3, this.cell * 0.07);
				g.circle(c.x, c.y, r + w * 0.9).stroke({ color: red, width: w * 1.8, alpha: 0.28 });
				g.circle(c.x, c.y, r).stroke({ color: '#ffffff', width: w + 2.5, alpha: 0.95 });
				g.circle(c.x, c.y, r).stroke({ color: red, width: w, alpha: 1 });
			} else {
				const half = this.cell * 0.46;
				const arm = this.cell * 0.2;
				const w = Math.max(3.5, this.cell * 0.075);
				this.drawCornerBrackets(g, c.x, c.y, half, arm, '#ffffff', w + 3, 0.95);
				this.drawCornerBrackets(g, c.x, c.y, half, arm, red, w, 1);
			}
		}

		// En passant: the landing square is empty, so mark it with a capture ring too.
		if (!s.intersections && (squares.length || s.gameType === 'checkers')) {
			for (const t of s.targets) {
				if (!t.capture || s.pieces.some((p) => p.square === t.to)) continue;
				const c = this.center(t.to);
				if (!c) continue;
				const w = Math.max(3, this.cell * 0.06);
				g.circle(c.x, c.y, this.cell * 0.2).stroke({
					color: '#ffffff',
					width: w + 2.5,
					alpha: 0.95
				});
				g.circle(c.x, c.y, this.cell * 0.2).stroke({ color: red, width: w, alpha: 1 });
			}
		}
	}

	private rebuildPieces(): void {
		const s = this.state!;
		// Selection, hints and marks change often; rebuild the piece nodes only when the pieces do.
		const key = [
			s.gameType,
			...s.pieces.map((p) => (p.faceDown ? 'd' : 'u')),
			this.cell,
			this.pieceStyle,
			this.xqPieceStyle,
			this.theme.id,
			s.gameType === 'shogi' ? `${s.flipped}:${!!s.kanji}` : '',
			othelloGame(s.gameType)
				? (s.othelloDiscStyle ?? '2d')
				: s.gameType === 'checkers'
					? (s.checkersPieceStyle ?? '2d')
					: s.gameType === 'go'
						? (s.goStoneStyle ?? '2d')
						: '',
			this.state?.boardBackground === false && isDarkColor(this.theme.pageBg),
			...s.pieces.map((p) => p.square + p.side + p.role)
		].join('|');
		if (key === this.spritesKey && this.sprites.size === s.pieces.length) {
			this.placePieces();
			return;
		}
		this.spritesKey = key;
		for (const c of this.sprites.values()) c.destroy({ children: true });
		this.sprites.clear();
		this.pieceLayer.removeChildren();
		for (const piece of s.pieces) {
			const node = othelloGame(s.gameType)
				? this.othelloPiece(piece)
				: s.gameType === 'checkers'
					? this.checkersPiece(piece)
					: s.gameType === 'shogi'
						? this.shogiPiece(piece)
						: s.gameType === 'go'
							? this.goStone(piece)
							: stoneGame(s.gameType)
								? this.gomokuStone(piece)
								: s.intersections
									? this.xiangqiPiece(piece)
									: this.chessPiece(piece);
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
			const isSelected = s.intersections && s.selected === sq && !this.press?.dragging;
			node.position.set(c.x, isSelected ? c.y - this.cell * 0.04 : c.y);
			node.scale.set(isSelected ? 1.06 : 1);
			node.alpha = this.press?.dragging && this.press.square === sq ? 0.35 : 1;
		}
	}

	private getPieceTexture(key: string): Texture | null {
		const style = pieceImages.has(`${this.pieceStyle}:${key}`) ? this.pieceStyle : 'cburnett';
		const img = pieceImages.get(`${style}:${key}`);
		if (!img) return null;
		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		const px = Math.max(48, Math.round((this.cell * dpr) / 8) * 8);
		const cacheKey = `${style}:${key}@${px}`;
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

	private getXiangqiPieceTexture(side: Side, role: string): Texture | null {
		const dpr = Math.min(window.devicePixelRatio || 1, 3);
		const logicalSize = this.cell * 1.18;
		const px = Math.max(64, Math.round((logicalSize * dpr) / 8) * 8);
		const style = this.xqPieceStyle;
		const cacheKey = `xq:${style}:${side}:${role}@${px}:${this.theme.id}:${this.theme.xqRed}|${this.theme.xqBlack}|${this.theme.xqRim}`;
		const cached = this.textureCache.get(cacheKey);
		if (cached) return cached;

		const canvas = document.createElement('canvas');
		canvas.width = px;
		canvas.height = px;
		const ctx = canvas.getContext('2d');
		if (!ctx) return null;

		if (style !== 'classic-wood') {
			const imgKey = `xq:${style}:${side}:${role.toLowerCase()}:${XQ_INK.red}|${XQ_INK.black}|${XQ_INK.rim}`;
			const img = pieceImages.get(imgKey);
			if (!img) return null;
			ctx.drawImage(img, 0, 0, px, px);
			const svgTex = Texture.from(canvas);
			this.textureCache.set(cacheKey, svgTex);
			return svgTex;
		}

		const cx = px / 2;
		const cy = px * 0.475;
		const r = (px / 1.18) * 0.452;
		const ink = side === 'w' ? this.theme.xqRed : this.theme.xqBlack;
		const rimColor = this.theme.xqRim;

		// 1. Soft realistic drop shadow underneath the 3D disc
		ctx.save();
		ctx.shadowColor = 'rgba(26, 14, 4, 0.38)';
		ctx.shadowBlur = r * 0.22;
		ctx.shadowOffsetX = 0;
		ctx.shadowOffsetY = r * 0.14;
		ctx.beginPath();
		ctx.arc(cx, cy + r * 0.07, r * 0.99, 0, Math.PI * 2);
		ctx.fillStyle = rimColor;
		ctx.fill();
		ctx.restore();

		// 2. 3D extruded wooden bottom rim / thickness
		const rimGrad = ctx.createLinearGradient(cx - r, cy - r * 0.2, cx + r, cy + r * 1.1);
		rimGrad.addColorStop(0, '#c69963');
		rimGrad.addColorStop(0.5, rimColor);
		rimGrad.addColorStop(1, '#4a2e14');
		ctx.beginPath();
		ctx.arc(cx, cy + r * 0.085, r, 0, Math.PI * 2);
		ctx.fillStyle = rimGrad;
		ctx.fill();

		// 3. Outer beveled wooden edge
		const bevelGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
		bevelGrad.addColorStop(0, '#f3dfb9');
		bevelGrad.addColorStop(0.45, '#d5ae78');
		bevelGrad.addColorStop(1, '#8c5d2f');
		ctx.beginPath();
		ctx.arc(cx, cy, r, 0, Math.PI * 2);
		ctx.fillStyle = bevelGrad;
		ctx.fill();

		// 4. Warm top-lit carved wood / ivory face
		const faceR = r * 0.92;
		const faceGrad = ctx.createRadialGradient(cx - r * 0.28, cy - r * 0.3, r * 0.08, cx, cy, faceR);
		faceGrad.addColorStop(0, '#fffdf7');
		faceGrad.addColorStop(0.55, '#faedd4');
		faceGrad.addColorStop(0.88, '#ebd3aa');
		faceGrad.addColorStop(1, '#d8b784');
		ctx.beginPath();
		ctx.arc(cx, cy, faceR, 0, Math.PI * 2);
		ctx.fillStyle = faceGrad;
		ctx.fill();

		// Subtle top specular highlight arc
		ctx.beginPath();
		ctx.arc(cx, cy, faceR * 0.96, Math.PI * 1.12, Math.PI * 1.88);
		ctx.strokeStyle = 'rgba(255, 255, 255, 0.7)';
		ctx.lineWidth = Math.max(1.2, r * 0.04);
		ctx.stroke();

		// 5. Recessed inner decorative colored ring + delicate inner accent
		const ringR = r * 0.79;
		ctx.beginPath();
		ctx.arc(cx, cy + Math.max(1, r * 0.025), ringR, 0, Math.PI * 2);
		ctx.strokeStyle = 'rgba(255, 255, 255, 0.62)';
		ctx.lineWidth = Math.max(1.5, r * 0.072);
		ctx.stroke();

		ctx.beginPath();
		ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
		ctx.strokeStyle = ink;
		ctx.globalAlpha = 0.92;
		ctx.lineWidth = Math.max(1.6, r * 0.074);
		ctx.stroke();

		ctx.beginPath();
		ctx.arc(cx, cy, r * 0.695, 0, Math.PI * 2);
		ctx.strokeStyle = ink;
		ctx.globalAlpha = 0.35;
		ctx.lineWidth = Math.max(0.8, r * 0.026);
		ctx.stroke();
		ctx.globalAlpha = 1;

		// 6. Bold embossed traditional calligraphy character
		const glyph = XIANGQI_GLYPH[side][role] ?? '?';
		const fontSize = r * 1.13;
		ctx.font = `700 ${fontSize}px ${KAI_FONT}`;
		ctx.textAlign = 'center';
		ctx.textBaseline = 'middle';

		// Carved light highlight under stroke
		ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
		ctx.fillText(glyph, cx, cy + r * 0.055 + Math.max(1, r * 0.03));

		// Crisp high-contrast ink character
		ctx.fillStyle = ink;
		ctx.fillText(glyph, cx, cy + r * 0.045);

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

	/** Cờ Úp face-down piece: a plain back, tinted by side. */
	private faceDownPiece(piece: PieceView): Container {
		const c = new Container();
		const r = this.cell * 0.5;
		const red = piece.side === 'w';
		const g = new Graphics();
		g.circle(0, 0, r).fill({ color: red ? 0x9e2b24 : 0x1d262e });
		g.circle(0, 0, r * 0.9).stroke({
			color: 0xfff6e0,
			width: Math.max(1, this.cell * 0.035),
			alpha: 0.8
		});
		g.circle(0, 0, r * 0.66).stroke({
			color: 0xfff6e0,
			width: Math.max(1, this.cell * 0.025),
			alpha: 0.45
		});
		c.addChild(g);
		return c;
	}

	private xiangqiPiece(piece: PieceView): Container {
		if (piece.faceDown) return this.faceDownPiece(piece);
		const c = new Container();
		const tex = this.getXiangqiPieceTexture(piece.side, piece.role);
		if (tex) {
			const sp = new Sprite(tex);
			sp.anchor.set(0.5, 0.475);
			const size = this.cell * 1.18;
			sp.width = size;
			sp.height = size;
			c.addChild(sp);
			return c;
		}
		const glyph = XIANGQI_GLYPH[piece.side][piece.role] ?? '?';
		const label = new Text({
			text: glyph,
			style: {
				fontFamily: KAI_FONT,
				fontSize: this.cell * 0.5,
				fontWeight: '700',
				fill: piece.side === 'w' ? this.theme.xqRed : this.theme.xqBlack
			}
		});
		label.anchor.set(0.5);
		c.addChild(label);
		return c;
	}

	// ---------- animation & effects ----------

	private tickPulse(pulse: NonNullable<BoardRenderer['pulse']>): void {
		const t = (this.time - pulse.start) / OTHELLO_PULSE_MS;
		this.pulseG.clear();
		if (t >= 1) {
			this.pulse = null;
			return;
		}
		for (const sq of pulse.squares) {
			const c = this.center(sq);
			if (!c) continue;
			// The placed disc gets the heavier ring.
			const placed = sq === this.state?.lastMove?.to;
			this.pulseG.circle(c.x, c.y, this.cell * (0.4 + 0.08 * easeOut(t))).stroke({
				color: pulse.color,
				width: Math.max(2, this.cell * (placed ? 0.1 : 0.06)),
				alpha: 1 - t ** 3
			});
		}
	}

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

	private animating(): boolean {
		const pulse = !!this.state?.checkedKing && !!this.state.intersections;
		return (
			!!this.stoneAnim ||
			!!this.anim ||
			this.flips.length > 0 ||
			!!this.pulse ||
			this.particles.length > 0 ||
			this.ghostMotion ||
			pulse
		);
	}

	/** Start or stop the frame loop so an idle board draws no frames. */
	private syncTicker(): void {
		if (!this.app.renderer || this.destroyed) return;
		if (this.paused) this.app.ticker.stop();
		else if (this.animating()) this.app.ticker.start();
		else {
			this.app.ticker.stop();
			this.app.render();
		}
	}

	private tick(dtMs: number): void {
		this.time += dtMs;
		if (this.stoneAnim) this.applyStoneAnimation();
		this.tickStoneGhost(dtMs);
		if (this.state?.checkedKing && this.state.intersections) {
			this.checkPulseG.alpha = 0.55 + 0.45 * Math.sin(this.time * 0.007);
		}
		if (this.flips.length) {
			this.flips = this.flips.filter((f) => {
				const node = this.sprites.get(f.square);
				const t = Math.min(1, (this.time - f.start) / 360);
				if (node) node.scale.x = Math.max(0.04, Math.abs(Math.cos(t * Math.PI)));
				return t < 1 && !!node;
			});
		}
		if (this.pulse) this.tickPulse(this.pulse);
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
		if (!this.animating()) this.syncTicker();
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
			if (stoneGame(this.state?.gameType)) return;
			const piece = this.state?.pieces.find((p) => p.square === pr.square);
			if (!piece) return;
			pr.dragging = true;
			this.cb.onTap(pr.square);
			{
				const ghost = new Container();
				const art = this.dragArt(piece);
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
