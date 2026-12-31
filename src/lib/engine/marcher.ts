import { CheckersGame } from '#lib/game/checkers.js';
import { createGame } from '#lib/game/index.js';
import { MARCHER_HOST_SOURCE } from './marcher-host.js';

/** Marcher strength per kid level: search depth and seconds per hop. */
export const MARCHER_LEVELS: Record<number, { depth: number; time: number }> = {
	1: { depth: 1, time: 0.1 },
	2: { depth: 2, time: 0.2 },
	3: { depth: 4, time: 0.4 },
	4: { depth: 6, time: 0.7 },
	5: { depth: 8, time: 1 },
	6: { depth: 30, time: 2 }
};

interface HopReply {
	id: number;
	from: number;
	to: number;
	eval: number;
	depth: number;
	error?: string;
}

function simdSupported(): boolean {
	try {
		return WebAssembly.validate(
			new Uint8Array([
				0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00, 0x01, 0x04, 0x01, 0x60, 0x00, 0x00, 0x03,
				0x02, 0x01, 0x00, 0x0a, 0x09, 0x01, 0x07, 0x00, 0x41, 0x00, 0xfd, 0x0f, 0x1a, 0x0b
			])
		);
	} catch {
		return false;
	}
}

interface Piece {
	side: 'w' | 'b';
	king: boolean;
}

/** Board as 64 Marcher squares (row 0 at the top). */
function squares(g: CheckersGame): (Piece | null)[] {
	const out: (Piece | null)[] = Array.from({ length: 64 }, () => null);
	for (const p of g.pieces())
		out[g.toMarcher(p.square)] = { side: p.side, king: p.role === 'king' };
	return out;
}

function bits(board: (Piece | null)[]) {
	let p1 = 0n;
	let p2 = 0n;
	let p1k = 0n;
	let p2k = 0n;
	board.forEach((p, i) => {
		if (!p) return;
		const bit = 1n << BigInt(i);
		if (p.side === 'w') {
			if (p.king) p1k |= bit;
			else p1 |= bit;
		} else if (p.king) {
			p2k |= bit;
		} else {
			p2 |= bit;
		}
	});
	return { p1, p2, p1k, p2k };
}

const row = (i: number) => Math.floor(i / 8);
const col = (i: number) => i % 8;

/** Can the piece on `at` jump again? English men jump forward only; kings both ways. */
function canJumpAgain(board: (Piece | null)[], at: number): boolean {
	const p = board[at];
	if (!p) return false;
	const forward = p.side === 'w' ? -1 : 1;
	const dirs: number[][] = p.king
		? [
				[-1, -1],
				[1, -1],
				[-1, 1],
				[1, 1]
			]
		: [
				[-1, forward],
				[1, forward]
			];
	for (const [dx, dy] of dirs) {
		const mx = col(at) + dx;
		const my = row(at) + dy;
		const lx = col(at) + 2 * dx;
		const ly = row(at) + 2 * dy;
		if (lx < 0 || ly < 0 || lx > 7 || ly > 7) continue;
		const mid = board[my * 8 + mx];
		if (mid && mid.side !== p.side && !board[ly * 8 + lx]) return true;
	}
	return false;
}

/** Marcher in its own worker, for 8×8 English checkers. */
export class MarcherClient {
	private worker: Worker | null = null;
	private seq = 0;
	private hostUrl: string | null = null;
	private pending = new Map<
		number,
		{ resolve: (r: HopReply) => void; reject: (e: Error) => void }
	>();

	private start(): Worker {
		if (!this.worker) {
			this.hostUrl ??= URL.createObjectURL(
				new Blob([MARCHER_HOST_SOURCE], { type: 'text/javascript' })
			);
			this.worker = new Worker(this.hostUrl);
			this.worker.onmessage = (event: MessageEvent<HopReply>) => {
				const p = this.pending.get(event.data.id);
				if (!p) return;
				this.pending.delete(event.data.id);
				if (event.data.error) p.reject(new Error(event.data.error));
				else p.resolve(event.data);
			};
		}
		return this.worker;
	}

	private hop(
		board: (Piece | null)[],
		player: number,
		forced: number,
		time: number,
		depth: number
	): Promise<HopReply> {
		const w = this.start();
		const id = ++this.seq;
		const b = bits(board);
		return new Promise((resolve, reject) => {
			this.pending.set(id, { resolve, reject });
			w.postMessage({
				id,
				base: new URL('/engines/checkers/', location.href).href,
				simd: simdSupported(),
				p1: b.p1.toString(),
				p2: b.p2.toString(),
				p1k: b.p1k.toString(),
				p2k: b.p2k.toString(),
				player,
				forced,
				time,
				depth
			});
		});
	}

	/** Best full move (multi-jumps joined) as our uci, plus Marcher's eval for the side to move. */
	async bestMove(
		fen: string,
		depth: number,
		time: number
	): Promise<{ move: string | null; score: number }> {
		const g = createGame('checkers', fen) as CheckersGame;
		const legal = g.legalMoves();
		if (!legal.length) return { move: null, score: 0 };
		const board = squares(g);
		const player = g.turn() === 'w' ? 1 : 2;
		let forced = -1;
		let origin = -1;
		let at = -1;
		let score = 0;
		for (let guard = 0; guard < 12; guard++) {
			const r = await this.hop(board, player, forced, time, depth);
			if (guard === 0) score = r.eval;
			if (origin < 0) origin = r.from;
			const piece = board[r.from];
			if (!piece) break;
			const jump = Math.abs(row(r.to) - row(r.from)) === 2;
			board[r.to] = piece;
			board[r.from] = null;
			if (jump) board[((row(r.to) + row(r.from)) / 2) * 8 + (col(r.to) + col(r.from)) / 2] = null;
			const crowned = !piece.king && row(r.to) === (piece.side === 'w' ? 0 : 7);
			if (crowned) board[r.to] = { side: piece.side, king: true };
			at = r.to;
			if (!jump || crowned || !canJumpAgain(board, at)) break;
			forced = at;
		}
		const from = CheckersGame.fromMarcher(origin);
		const to = CheckersGame.fromMarcher(at);
		const match = legal
			.filter((m) => m.from === from && m.to === to)
			.sort((a, b) => Number(b.capture) - Number(a.capture))[0];
		return { move: (match ?? legal[0]).uci, score };
	}

	terminate(): void {
		this.worker?.terminate();
		this.worker = null;
		if (this.hostUrl) URL.revokeObjectURL(this.hostUrl);
		this.hostUrl = null;
		for (const p of this.pending.values()) p.reject(new Error('Engine stopped'));
		this.pending.clear();
	}
}
