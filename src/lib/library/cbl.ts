import { BookError, emptyMove, type GameInfo, type LibGame, type LibMove } from './model.js';

// CCBridge 3.x library (.cbl): a header, then one record per game in 4096-byte slots.
// A record's move stream may spill into the following slots, so a record runs
// from its own offset to the start of the next record (or the end of the file).

const MAGIC = 'CCBridgeLibrary\0';
const RECORD_MAGIC = 'CCBridge Record\0';
const SLOT = 4096;
const RECORD_HEADER = 2214;
const FILES = 'abcdefghi';

const REC = {
	title: [180, 128],
	opening: [308, 384],
	event: [692, 64],
	round: [756, 64],
	date: [884, 64],
	site: [948, 64],
	red: [1076, 64],
	black: [1300, 64],
	result: 2076,
	side: 2116,
	board: 2120
} as const;

const RESULTS: Record<number, string> = { 0: '*', 1: '1-0', 2: '0-1', 3: '1/2-1/2', 4: '1/2-1/2' };

const PIECES: Record<number, string> = {
	17: 'R',
	18: 'N',
	19: 'B',
	20: 'A',
	21: 'K',
	22: 'C',
	23: 'P',
	33: 'r',
	34: 'n',
	35: 'b',
	36: 'a',
	37: 'k',
	38: 'c',
	39: 'p'
};

const utf16 = new TextDecoder('utf-16le');

function ascii(data: Uint8Array, offset: number, text: string): boolean {
	if (offset + text.length > data.length) return false;
	for (let i = 0; i < text.length; i++) if (data[offset + i] !== text.charCodeAt(i)) return false;
	return true;
}

function str(data: Uint8Array, offset: number, len: number): string {
	const end = Math.min(offset + len, data.length);
	let stop = offset;
	while (stop + 1 < end && !(data[stop] === 0 && data[stop + 1] === 0)) stop += 2;
	return utf16.decode(data.subarray(offset, stop)).trim();
}

function dataOffset(capacity: number): number {
	if (capacity <= 128) return 101952;
	if (capacity <= 256) return 137280;
	if (capacity <= 384) return 151080;
	if (capacity <= 512) return 207936;
	return 349248;
}

export interface CblLibrary {
	name: string;
	source: string;
	creator: string;
	/** Start offset of each game record. */
	records: number[];
}

export function openCbl(data: Uint8Array): CblLibrary {
	if (!ascii(data, 0, MAGIC)) throw new BookError('unsupported');
	if (data.length < 576) throw new BookError('broken');
	const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
	if (view.getInt32(16, true) < 3) throw new BookError('unsupported');
	const capacity = view.getInt32(60, true);
	const records: number[] = [];
	let at = dataOffset(capacity);
	while (at < data.length && !ascii(data, at, RECORD_MAGIC)) at++;
	for (; at + RECORD_MAGIC.length <= data.length; at += SLOT) {
		if (ascii(data, at, RECORD_MAGIC)) records.push(at);
	}
	return {
		name: str(data, 64, 512),
		source: str(data, 578, 250),
		creator: str(data, 832, 120),
		records
	};
}

function recordEnd(lib: CblLibrary, data: Uint8Array, index: number): number {
	const start = lib.records[index];
	for (let i = index + 1; i < lib.records.length; i++) {
		if (lib.records[i] > start) return lib.records[i];
	}
	return data.length;
}

function info(data: Uint8Array, at: number, index: number): GameInfo {
	const f = (k: 'title' | 'event' | 'red' | 'black') => str(data, at + REC[k][0], REC[k][1]);
	return {
		index,
		title: f('title'),
		red: f('red'),
		black: f('black'),
		result: RESULTS[data[at + REC.result]] ?? '*',
		event: f('event')
	};
}

export function listCbl(data: Uint8Array): { library: CblLibrary; games: GameInfo[] } {
	const library = openCbl(data);
	return { library, games: library.records.map((at, i) => info(data, at, i)) };
}

const square = (i: number) =>
	i >= 0 && i < 90 ? FILES[i % 9] + String(9 - Math.floor(i / 9)) : '';

interface RawNode {
	from: string;
	to: string;
	comment: string;
	next: RawNode | null;
	alts: RawNode[];
}

class Reader {
	p: number;
	constructor(
		readonly d: Uint8Array,
		start: number,
		readonly end: number
	) {
		this.p = start;
	}
	get left() {
		return this.end - this.p;
	}
	u8() {
		return this.p < this.end ? this.d[this.p++] : 0;
	}
	i32() {
		if (this.p + 4 > this.end) {
			this.p = this.end;
			return 0;
		}
		const v = new DataView(this.d.buffer, this.d.byteOffset + this.p, 4).getInt32(0, true);
		this.p += 4;
		return v;
	}
	text(len: number) {
		const n = Math.max(0, Math.min(len, this.left));
		const s = utf16
			.decode(this.d.subarray(this.p, this.p + n))
			.replace(/\0+$/, '')
			.trim();
		this.p += n;
		return s;
	}
}

function readRootComment(r: Reader): string {
	if (r.i32() === 0) return '';
	return r.text(r.i32());
}

/** Flags: 0x01 end of line, 0x02 a variation follows, 0x04 a comment follows. */
function readSteps(r: Reader, depth = 0): RawNode | null {
	if (r.left < 4 || depth > 5000) return null;
	const mark = r.u8();
	r.u8();
	const from = r.u8();
	const to = r.u8();
	if (mark === 0 && from === 0 && to === 0) return null;
	const comment = mark & 4 ? r.text(r.i32()) : '';
	const node: RawNode = { from: square(from), to: square(to), comment, next: null, alts: [] };
	if (!(mark & 1)) node.next = readSteps(r, depth + 1);
	if (mark & 2) {
		const alt = readSteps(r, depth + 1);
		if (alt) node.alts.push(alt);
	}
	return node.from && node.to ? node : node.next;
}

function boardFen(data: Uint8Array, at: number): { fen: string; empty: boolean } {
	const rows: string[] = [];
	let empty = true;
	for (let y = 0; y < 10; y++) {
		let row = '';
		let gap = 0;
		for (let x = 0; x < 9; x++) {
			const piece = PIECES[data[at + REC.board + y * 9 + x]];
			if (piece) {
				empty = false;
				if (gap) row += gap;
				gap = 0;
				row += piece;
			} else gap++;
		}
		if (gap) row += gap;
		rows.push(row);
	}
	return { fen: rows.join('/'), empty };
}

export function readCbl(data: Uint8Array, index: number, label: MoveLabeler): LibGame {
	const lib = openCbl(data);
	const at = lib.records[index];
	if (at === undefined) throw new BookError('broken');
	const end = recordEnd(lib, data, index);
	if (at + RECORD_HEADER > end) throw new BookError('broken');

	const r = new Reader(data, at + RECORD_HEADER, end);
	const comment = readRootComment(r);
	const root = readSteps(r);

	const { fen, empty } = boardFen(data, at);
	let side = data[at + REC.side] === 1 ? 'w' : 'b';
	if (root && !empty) {
		const c = root.from.charCodeAt(0) - 97;
		const k = Number(root.from[1]);
		const piece = PIECES[data[at + REC.board + (9 - k) * 9 + c]];
		if (piece) side = piece === piece.toUpperCase() ? 'w' : 'b';
	}
	const startFen = empty ? null : fen + ' ' + side + ' - - 0 1';

	const headers: Record<string, string> = {};
	const put = (key: string, v: string) => {
		if (v) headers[key] = v;
	};
	put('Title', str(data, at + REC.title[0], REC.title[1]));
	put('Opening', str(data, at + REC.opening[0], REC.opening[1]));
	put('Event', str(data, at + REC.event[0], REC.event[1]));
	put('Round', str(data, at + REC.round[0], REC.round[1]));
	put('Date', str(data, at + REC.date[0], REC.date[1]));
	put('Site', str(data, at + REC.site[0], REC.site[1]));
	put('Red', str(data, at + REC.red[0], REC.red[1]));
	put('Black', str(data, at + REC.black[0], REC.black[1]));
	headers.Result = RESULTS[data[at + REC.result]] ?? '*';

	return {
		headers,
		startFen,
		comment,
		arrows: [],
		squares: [],
		moves: root ? convertLine(root, label(startFen)) : []
	};
}

/** Plays moves on a rules board to get kid-friendly labels; returns the label or null if illegal. */
export type MoveLabeler = (startFen: string | null) => {
	play(uci: string): string | null;
	clone(): ReturnType<MoveLabeler>;
};

/** A node and its alternatives are sibling moves from the same position. */
function convertLine(first: RawNode, board: ReturnType<MoveLabeler>): LibMove[] {
	const out: LibMove[] = [];
	const siblings: RawNode[] = [];
	const collect = (n: RawNode | null) => {
		if (!n) return;
		siblings.push(n);
		for (const a of n.alts) collect(a);
	};
	collect(first);
	for (const raw of siblings) {
		const uci = raw.from + raw.to;
		// A "move" from a square to itself is a placeholder, not a move.
		if (raw.from === raw.to) {
			if (raw.next) out.push(...convertLine(raw.next, board));
			continue;
		}
		const copy = board.clone();
		// Keep recorded moves the rules reject (e.g. a book's preface) so their comments stay.
		const text = copy.play(uci) ?? uci;
		const move = emptyMove(uci, text);
		move.comment = raw.comment;
		if (raw.next) move.children = convertLine(raw.next, copy);
		out.push(move);
	}
	return out;
}
