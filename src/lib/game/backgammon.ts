import type { GameType } from '#lib/types.js';
import type { GameAdapter, GameStatus, MoveOption, PieceView, PlayedMove, Side } from './types.js';

export const BACKGAMMON_PASS = 'pass';

export interface BackgammonSetup {
	seed: number;
}

export function isBackgammonSetup(v: unknown): v is BackgammonSetup {
	return (
		typeof v === 'object' &&
		v !== null &&
		typeof (v as BackgammonSetup).seed === 'number' &&
		Number.isFinite((v as BackgammonSetup).seed)
	);
}

export function randomBackgammonSeed(): number {
	return Math.floor(Math.random() * 0xffffffff) >>> 0 || 1;
}

/** Deterministic PRNG (SplitMix32) for reproducible dice rolls from (seed, turnIndex). */
function rollFromSeed(seed: number, turnIndex: number): [number, number] {
	let h = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(turnIndex + 1, 0xc2b2ae35)) >>> 0;
	const next = () => {
		h = (h + 0x9e3779b9) >>> 0;
		let t = h;
		t = Math.imul(t ^ (t >>> 16), 0x85ebca6b) >>> 0;
		t = Math.imul(t ^ (t >>> 13), 0xc2b2ae35) >>> 0;
		return ((t ^ (t >>> 16)) >>> 0) / 0x100000000;
	};
	const d1 = 1 + Math.floor(next() * 6);
	let d2 = 1 + Math.floor(next() * 6);
	// Opening roll cannot be doubles in standard Backgammon.
	if (turnIndex === 0) {
		while (d2 === d1) d2 = 1 + Math.floor(next() * 6);
	}
	return [d1, d2];
}

export function diceListFor(roll: [number, number]): number[] {
	return roll[0] === roll[1] ? [roll[0], roll[0], roll[0], roll[0]] : [roll[0], roll[1]];
}

export interface BackgammonBoardState {
	/**
	 * Points 1..24 (index 0 unused). Positive = White (`w`) checkers, negative = Black (`b`).
	 * White moves 24 → 1 and bears off to 0; Black moves 1 → 24 and bears off to 25.
	 */
	points: number[];
	bar: Record<Side, number>;
	off: Record<Side, number>;
	turn: Side;
	turnIndex: number;
	roll: [number, number];
	remaining: number[];
}

export function initialPoints(): number[] {
	const p = new Array<number>(25).fill(0);
	// White (`w`, positive): moves 24 -> 1
	p[24] = 2;
	p[13] = 5;
	p[8] = 3;
	p[6] = 5;
	// Black (`b`, negative): moves 1 -> 24
	p[1] = -2;
	p[12] = -5;
	p[17] = -3;
	p[19] = -5;
	return p;
}

export function cloneBoard(s: BackgammonBoardState): BackgammonBoardState {
	return {
		points: [...s.points],
		bar: { w: s.bar.w, b: s.bar.b },
		off: { w: s.off.w, b: s.off.b },
		turn: s.turn,
		turnIndex: s.turnIndex,
		roll: [s.roll[0], s.roll[1]],
		remaining: [...s.remaining]
	};
}

export function pointName(pt: number): string {
	return 'p' + pt;
}

export function parsePoint(sq: string): number | 'bar' | 'off' | null {
	if (sq === 'bar' || sq === 'off') return sq;
	if (!sq.startsWith('p')) return null;
	const n = Number(sq.slice(1));
	return Number.isInteger(n) && n >= 1 && n <= 24 ? n : null;
}

/** True when every checker of `side` is in their home board (or already borne off). */
export function canBearOff(s: BackgammonBoardState, side: Side): boolean {
	if (s.bar[side] > 0) return false;
	if (side === 'w') {
		for (let i = 7; i <= 24; i++) if (s.points[i] > 0) return false;
		return true;
	}
	for (let i = 1; i <= 18; i++) if (s.points[i] < 0) return false;
	return true;
}

/** Pip count: total distance all remaining checkers must travel to bear off. */
export function pipCount(s: BackgammonBoardState, side: Side): number {
	let pips = s.bar[side] * 25;
	for (let i = 1; i <= 24; i++) {
		const c = s.points[i];
		if (side === 'w' && c > 0) pips += c * i;
		else if (side === 'b' && c < 0) pips += -c * (25 - i);
	}
	return pips;
}

interface RawStep {
	from: string;
	to: string;
	die: number;
	hit: boolean;
}

function isBlocked(s: BackgammonBoardState, pt: number, side: Side): boolean {
	return side === 'w' ? s.points[pt] <= -2 : s.points[pt] >= 2;
}

function isBlot(s: BackgammonBoardState, pt: number, side: Side): boolean {
	return side === 'w' ? s.points[pt] === -1 : s.points[pt] === 1;
}

function hasFurtherHomeChecker(s: BackgammonBoardState, pt: number, side: Side): boolean {
	if (side === 'w') {
		for (let i = pt + 1; i <= 6; i++) if (s.points[i] > 0) return true;
		return false;
	}
	for (let i = 19; i < pt; i++) if (s.points[i] < 0) return true;
	return false;
}

/** Single checker steps allowed for one specific die value, ignoring the multi-die max rule. */
function singleDieSteps(s: BackgammonBoardState, die: number): RawStep[] {
	const side = s.turn;
	const out: RawStep[] = [];
	if (s.bar[side] > 0) {
		const target = side === 'w' ? 25 - die : die;
		if (!isBlocked(s, target, side)) {
			out.push({ from: 'bar', to: pointName(target), die, hit: isBlot(s, target, side) });
		}
		return out;
	}
	const bear = canBearOff(s, side);
	for (let pt = 1; pt <= 24; pt++) {
		const hasMine = side === 'w' ? s.points[pt] > 0 : s.points[pt] < 0;
		if (!hasMine) continue;
		const target = side === 'w' ? pt - die : pt + die;
		if (target >= 1 && target <= 24) {
			if (!isBlocked(s, target, side)) {
				out.push({
					from: pointName(pt),
					to: pointName(target),
					die,
					hit: isBlot(s, target, side)
				});
			}
		} else if (bear) {
			const exact = side === 'w' ? target === 0 : target === 25;
			if (exact || !hasFurtherHomeChecker(s, pt, side)) {
				out.push({ from: pointName(pt), to: 'off', die, hit: false });
			}
		}
	}
	return out;
}

/** Apply a single checker step to a cloned board (does not advance turnIndex). */
export function applyStep(s: BackgammonBoardState, step: RawStep): BackgammonBoardState {
	const next = cloneBoard(s);
	const side = next.turn;
	const opp: Side = side === 'w' ? 'b' : 'w';
	const sign = side === 'w' ? 1 : -1;

	if (step.from === 'bar') {
		next.bar[side]--;
	} else {
		const fromPt = parsePoint(step.from) as number;
		next.points[fromPt] -= sign;
	}

	if (step.to === 'off') {
		next.off[side]++;
	} else {
		const toPt = parsePoint(step.to) as number;
		if (isBlot(next, toPt, side)) {
			next.points[toPt] = 0;
			next.bar[opp]++;
		}
		next.points[toPt] += sign;
	}

	const idx = next.remaining.indexOf(step.die);
	if (idx >= 0) next.remaining.splice(idx, 1);
	return next;
}

/** Maximum number of dice playable from this state (for enforcing the duty to play both/max dice). */
function maxPlayableDice(s: BackgammonBoardState): number {
	if (s.remaining.length === 0 || s.off[s.turn] === 15) return 0;
	const unique = [...new Set(s.remaining)];
	let best = 0;
	for (const die of unique) {
		const steps = singleDieSteps(s, die);
		for (const step of steps) {
			const after = applyStep(s, step);
			const total = 1 + maxPlayableDice(after);
			if (total > best) best = total;
			if (best === s.remaining.length) return best;
		}
	}
	return best;
}

export interface LegalStep extends MoveOption {
	die: number;
}

/**
 * Legal next single checker steps from `s`, enforcing:
 * - Bar entry priority
 * - Maximum number of dice must be used
 * - When only 1 of 2 distinct dice can be used, the larger die must be played
 * - When 0 dice can be used, returns a single `pass` option
 */
export function legalStepsFor(s: BackgammonBoardState): LegalStep[] {
	if (s.off.w === 15 || s.off.b === 15) return [];
	const maxDice = maxPlayableDice(s);
	if (maxDice === 0) {
		return [{ uci: BACKGAMMON_PASS, from: 'pass', to: 'pass', capture: false, die: 0 }];
	}

	const unique = [...new Set(s.remaining)].sort((a, b) => b - a);
	const valid: RawStep[] = [];
	for (const die of unique) {
		for (const step of singleDieSteps(s, die)) {
			const after = applyStep(s, step);
			if (1 + maxPlayableDice(after) === maxDice) {
				valid.push(step);
			}
		}
	}

	// Standard rule: if only 1 die of 2 distinct dice can be played, must play the larger die.
	let filtered = valid;
	if (maxDice === 1 && unique.length === 2) {
		const larger = unique[0];
		const withLarger = valid.filter((st) => st.die === larger);
		if (withLarger.length > 0) filtered = withLarger;
	}

	// Deduplicate identical (from, to) moves (e.g. if two dice produce the same bear-off, keep smaller die first? No, keep the die that matches exact or larger).
	const byUci = new Map<string, LegalStep>();
	for (const st of filtered) {
		const uci = `${st.from}-${st.to}`;
		if (!byUci.has(uci)) {
			byUci.set(uci, { uci, from: st.from, to: st.to, capture: st.hit, die: st.die });
		}
	}
	return [...byUci.values()];
}

function stepLabel(step: LegalStep): string {
	if (step.uci === BACKGAMMON_PASS) return 'pass';
	const from = step.from.startsWith('p') ? step.from.slice(1) : step.from;
	const to = step.to.startsWith('p') ? step.to.slice(1) : step.to;
	return `${from}/${to}${step.capture ? '*' : ''}`;
}

interface Snapshot {
	board: BackgammonBoardState;
	move: PlayedMove | null;
}

/**
 * Standard Backgammon (single game, no doubling cube).
 * White (`w`) moves 24 → 1 and bears off; Black (`b`) moves 1 → 24 and bears off.
 */
export class BackgammonGame implements GameAdapter {
	readonly gameType: GameType = 'backgammon';
	readonly files = 12;
	readonly ranks = 2;
	readonly intersections = false;
	readonly setup: BackgammonSetup;
	private states: Snapshot[];
	private cache: { options: LegalStep[]; status: GameStatus } | null = null;

	constructor(setup?: BackgammonSetup, initial?: BackgammonBoardState) {
		this.setup = { seed: setup?.seed ?? randomBackgammonSeed() };
		const board = initial ? cloneBoard(initial) : this.makeInitial();
		this.states = [{ board, move: null }];
	}

	private makeInitial(): BackgammonBoardState {
		const roll = rollFromSeed(this.setup.seed, 0);
		return {
			points: initialPoints(),
			bar: { w: 0, b: 0 },
			off: { w: 0, b: 0 },
			turn: 'w',
			turnIndex: 0,
			roll,
			remaining: diceListFor(roll)
		};
	}

	private get current(): BackgammonBoardState {
		return this.states[this.states.length - 1].board;
	}

	/** Full board state for BackgammonBoard.svelte and the AI engine. */
	boardState(): BackgammonBoardState {
		return cloneBoard(this.current);
	}

	turn(): Side {
		return this.current.turn;
	}

	/** Current dice roll `[d1, d2]` and remaining unused die values. */
	dice(): { roll: [number, number]; remaining: number[]; turnIndex: number } {
		const c = this.current;
		return { roll: [c.roll[0], c.roll[1]], remaining: [...c.remaining], turnIndex: c.turnIndex };
	}

	/** True when the last move was made in the current turn (undo allowed without peeking at future rolls). */
	canUndoTurn(): boolean {
		if (this.states.length <= 1) return false;
		const prev = this.states[this.states.length - 2].board;
		return prev.turnIndex === this.current.turnIndex;
	}

	pips(): Record<Side, number> {
		return { w: pipCount(this.current, 'w'), b: pipCount(this.current, 'b') };
	}

	pieces(): PieceView[] {
		const c = this.current;
		const out: PieceView[] = [];
		for (let pt = 1; pt <= 24; pt++) {
			if (c.points[pt] > 0) out.push({ square: pointName(pt), side: 'w', role: 'checker' });
			else if (c.points[pt] < 0) out.push({ square: pointName(pt), side: 'b', role: 'checker' });
		}
		return out;
	}

	pieceAt(square: string): PieceView | null {
		const pt = parsePoint(square);
		if (typeof pt !== 'number') return null;
		const count = this.current.points[pt];
		if (count > 0) return { square, side: 'w', role: 'checker' };
		if (count < 0) return { square, side: 'b', role: 'checker' };
		return null;
	}

	coords(square: string): { file: number; rank: number } | null {
		const pt = parsePoint(square);
		if (typeof pt !== 'number') return null;
		return pt <= 12 ? { file: 12 - pt, rank: 0 } : { file: pt - 13, rank: 1 };
	}

	squareAt(file: number, rank: number): string {
		return rank === 0 ? pointName(12 - file) : pointName(13 + file);
	}

	private compute(): { options: LegalStep[]; status: GameStatus } {
		if (!this.cache) {
			const c = this.current;
			if (c.off.w === 15 || c.off.b === 15) {
				const winner: Side = c.off.w === 15 ? 'w' : 'b';
				this.cache = {
					options: [],
					status: { over: true, winner, reason: 'bear-off', check: false }
				};
			} else {
				this.cache = {
					options: legalStepsFor(c),
					status: { over: false, winner: null, reason: null, check: false }
				};
			}
		}
		return this.cache;
	}

	legalMoves(): MoveOption[] {
		return this.compute().options.map(({ uci, from, to, capture }) => ({ uci, from, to, capture }));
	}

	legalMovesFrom(square: string): MoveOption[] {
		return this.compute()
			.options.filter((m) => m.from === square)
			.map(({ uci, from, to, capture }) => ({ uci, from, to, capture }));
	}

	needsPromotion(): boolean {
		return false;
	}

	play(uci: string): PlayedMove | null {
		const option = this.compute().options.find((m) => m.uci === uci);
		if (!option) return null;
		const before = this.current;
		const side = before.turn;
		let next: BackgammonBoardState;

		if (uci === BACKGAMMON_PASS) {
			next = cloneBoard(before);
			next.remaining = [];
		} else {
			next = applyStep(before, {
				from: option.from,
				to: option.to,
				die: option.die,
				hit: option.capture
			});
		}

		// Advance to the next player's roll if this turn's dice are all spent (and game isn't over).
		if (next.remaining.length === 0 && next.off.w < 15 && next.off.b < 15) {
			next.turn = side === 'w' ? 'b' : 'w';
			next.turnIndex = before.turnIndex + 1;
			next.roll = rollFromSeed(this.setup.seed, next.turnIndex);
			next.remaining = diceListFor(next.roll);
		}

		const move: PlayedMove = {
			uci: option.uci,
			from: option.from,
			to: option.to,
			label: stepLabel(option),
			side,
			captured: option.capture
				? { square: option.to, side: side === 'w' ? 'b' : 'w', role: 'checker' }
				: null,
			castle: false,
			check: false
		};
		this.states.push({ board: next, move });
		this.cache = null;
		return move;
	}

	undo(): PlayedMove | null {
		if (this.states.length <= 1) return null;
		this.cache = null;
		return this.states.pop()!.move;
	}

	history(): PlayedMove[] {
		return this.states.slice(1).map((s) => s.move!);
	}

	lastMove(): { from: string; to: string } | null {
		const m = this.states[this.states.length - 1].move;
		return m && m.uci !== BACKGAMMON_PASS ? { from: m.from, to: m.to } : null;
	}

	fen(): string {
		const moves = this.history()
			.map((m) => m.uci)
			.join(' ');
		return `backgammon|${this.setup.seed}|${moves}`;
	}

	status(): GameStatus {
		return this.compute().status;
	}

	checkedKing(): string | null {
		return null;
	}

	captured(): Record<Side, string[]> {
		return { w: [], b: [] };
	}
}

export function backgammonFromFen(fen?: string, setup?: unknown): BackgammonGame {
	const parts = fen?.startsWith('backgammon|') ? fen.split('|') : null;
	const seed = parts ? Number(parts[1]) : isBackgammonSetup(setup) ? setup.seed : undefined;
	const g = new BackgammonGame(seed !== undefined && Number.isFinite(seed) ? { seed } : undefined);
	const moves = (parts?.[2] ?? '').split(/\s+/).filter(Boolean);
	for (const m of moves) g.play(m);
	return g;
}
