import { describe, expect, it } from 'vitest';
import { parseCatalog } from './catalog.js';
import { listCbl, openCbl } from './cbl.js';
import { BookError } from './model.js';
import { listBook, readBookGame } from './parse.js';
import { playRecorded } from './position.js';
import { moveRows, nextPath, nodeAt, parsePath, positionAt } from './tree.js';

const u16 = (s: string, len: number) => {
	const b = new Uint8Array(len);
	for (let i = 0; i < s.length && i * 2 + 1 < len; i++) {
		const c = s.charCodeAt(i);
		b[i * 2] = c & 0xff;
		b[i * 2 + 1] = c >> 8;
	}
	return b;
};
const sq = (n: string) => 'abcdefghi'.indexOf(n[0]) + (9 - Number(n[1])) * 9;
function step(move: string, flags: number, comment?: string): Uint8Array {
	const c = comment ? u16(comment, comment.length * 2) : null;
	const b = new Uint8Array(4 + (c ? 4 + c.length : 0));
	b.set([flags, 0, sq(move.slice(0, 2)), sq(move.slice(2, 4))]);
	if (c) {
		new DataView(b.buffer).setInt32(4, c.length, true);
		b.set(c, 8);
	}
	return b;
}
const cat = (...parts: Uint8Array[]) => {
	const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
	let o = 0;
	for (const p of parts) {
		out.set(p, o);
		o += p.length;
	}
	return out;
};
function record(
	meta: { red?: string; black?: string; round?: string },
	stream: Uint8Array,
	slots = 1
) {
	const r = new Uint8Array(4096 * slots);
	r.set(new TextEncoder().encode('CCBridge Record\0'));
	r.set(u16(meta.red ?? '', 64), 1076);
	r.set(u16(meta.black ?? '', 64), 1300);
	r.set(u16(meta.round ?? '', 64), 756);
	r[2116] = 1;
	const rows = [
		'rnbakabnr',
		'',
		'1c5c1',
		'p1p1p1p1p',
		'',
		'',
		'P1P1P1P1P',
		'1C5C1',
		'',
		'RNBAKABNR'
	];
	const code: Record<string, number> = { R: 17, N: 18, B: 19, A: 20, K: 21, C: 22, P: 23 };
	rows.forEach((row, y) => {
		let x = 0;
		for (const ch of row) {
			if (/\d/.test(ch)) x += Number(ch);
			else {
				r[2120 + y * 9 + x] = code[ch.toUpperCase()] + (ch === ch.toUpperCase() ? 0 : 16);
				x++;
			}
		}
	});
	r.set(stream, 2214);
	return r;
}
function book(records: Uint8Array[], version = 3) {
	const h = new Uint8Array(101952);
	h.set(new TextEncoder().encode('CCBridgeLibrary\0'));
	new DataView(h.buffer).setInt32(16, version, true);
	new DataView(h.buffer).setInt32(60, 128, true);
	h.set(u16('Tiny', 512), 64);
	return cat(h, ...records);
}
const noRoot = new Uint8Array(4);

describe('catalog', () => {
	it('keeps valid books only', () => {
		const books = parseCatalog({
			books: [
				{ id: 'a', game: 'chess', shelf: 'opening', title: 'A', file: 'a.pgn' },
				{ id: 'b', game: 'xiangqi', shelf: 'selected', title: 'B', file: 'b.cbl' },
				{ id: 'c', game: 'chess', shelf: 'opening', title: 'C', file: 'c.cbl' },
				{ id: 'd', game: 'chess', shelf: 'nope', title: 'D', file: 'd.pgn' },
				{ id: '../x', game: 'chess', shelf: 'middle', title: 'X', file: 'x.pgn' },
				{ id: 'a', game: 'chess', shelf: 'middle', title: 'dup', file: 'e.pgn' }
			]
		});
		expect(books.map((b) => b.id)).toEqual(['a', 'b']);
		expect(parseCatalog(null)).toEqual([]);
	});
});

describe('PGN', () => {
	const pgn = [
		'[Event "Open"]',
		'[White "An"]',
		'[Black "Binh"]',
		'[Result "1-0"]',
		'',
		'{Intro} 1. e4 {King pawn [%cal Ge2e4] [%csl Ye4]} e5 2. Nf3 (2. Bc4 {Italian} Bc5) 2... Nc6 *',
		'',
		'[Event "End"]',
		'[White "Chi"]',
		'[Black "Dung"]',
		'[SetUp "1"]',
		'[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]',
		'',
		'1. e4 Kd7 *'
	].join('\n');
	const bytes = new TextEncoder().encode(pgn);

	it('lists games from headers', () => {
		const list = listBook('chess', bytes);
		expect(list).toHaveLength(2);
		expect(list[0]).toMatchObject({ red: 'An', black: 'Binh', result: '1-0', event: 'Open' });
	});

	it('reads comments, shapes, variations and start FEN', () => {
		const g = readBookGame('chess', bytes, 0);
		expect(g.comment).toBe('Intro');
		expect(g.startFen).toBeNull();
		const e4 = g.moves[0];
		expect(e4.uci).toBe('e2e4');
		expect(e4.comment).toBe('King pawn');
		expect(e4.arrows).toEqual([{ from: 'e2', to: 'e4', color: 'green' }]);
		expect(e4.squares).toEqual([{ square: 'e4', color: 'yellow' }]);
		const second = e4.children[0].children;
		expect(second.map((m) => m.label)).toEqual(['Nf3', 'Bc4']);
		expect(second[1].comment).toBe('Italian');
		const end = readBookGame('chess', bytes, 1);
		expect(end.startFen).toContain('4k3/8/8/8/8/8/4P3/4K3');
		expect(end.moves[0].uci).toBe('e2e4');
	});

	it('rejects HTML served instead of a book', () => {
		expect(() =>
			listBook('chess', new TextEncoder().encode('<!doctype html><html></html>'))
		).toThrow(BookError);
	});
});

describe('CBL', () => {
	const g1 = record(
		{ red: 'An', black: 'Binh', round: 'Vòng 2' },
		cat(
			noRoot,
			step('h2e2', 0x04, 'Pháo đầu.'),
			step('b9c7', 0x02),
			step('b0c2', 0x01),
			step('b9a7', 0x05, 'Biến khác.')
		)
	);
	const g2 = record(
		{ red: 'Chi', black: 'Dung' },
		cat(noRoot, step('b0c2', 0x00), step('b9c7', 0x01))
	);

	it('lists metadata only, with round not read as a player', () => {
		const data = book([g1, g2]);
		expect(openCbl(data).name).toBe('Tiny');
		const list = listCbl(data).games;
		expect(list).toHaveLength(2);
		expect(list[0]).toMatchObject({ red: 'An', black: 'Binh' });
	});

	it('reads moves, comments and variations', () => {
		const g = readBookGame('xiangqi', book([g1, g2]), 0);
		expect(g.headers.Red).toBe('An');
		expect(g.moves[0].uci).toBe('h2e2');
		expect(g.moves[0].comment).toBe('Pháo đầu.');
		const black = g.moves[0].children;
		expect(black.map((m) => m.uci)).toEqual(['b9c7', 'b9a7']);
		expect(black[1].comment).toBe('Biến khác.');
		expect(black[0].children[0].uci).toBe('b0c2');
	});

	it('reads a move stream that spills past its 4096-byte slot', () => {
		const line = ['h2e2', 'b9c7', 'h0g2', 'b7e7', 'i0h0', 'a9b9', 'h0h6'];
		const filler = step('h2e2', 0x04, 'x'.repeat(1100));
		const stream = cat(
			noRoot,
			filler,
			...line.slice(1).map((m, i) => step(m, i === line.length - 2 ? 0x01 : 0x00))
		);
		expect(stream.length).toBeGreaterThan(4096 - 2214);
		const big = record({ red: 'Long' }, stream, 2);
		const data = book([big, g2]);
		expect(listCbl(data).games).toHaveLength(2);
		const g = readBookGame('xiangqi', data, 0);
		let n = 0;
		let m = g.moves[0];
		while (m) {
			n++;
			m = m.children[0];
		}
		expect(n).toBe(line.length);
	});

	it('marks CCBridge 2.x and other files unsupported', () => {
		expect(() => listCbl(book([g1], 2))).toThrow(expect.objectContaining({ code: 'unsupported' }));
		expect(() => listCbl(new TextEncoder().encode('not a book'))).toThrow(
			expect.objectContaining({ code: 'unsupported' })
		);
	});
});

describe('reader tree', () => {
	const pgn = new TextEncoder().encode('1. e4 e5 2. Nf3 (2. Bc4 Bc5) Nc6 *');
	it('walks paths and variations', () => {
		const g = readBookGame('chess', pgn, 0);
		expect(parsePath('0.0.1')).toEqual([0, 0, 1]);
		expect(parsePath('x')).toEqual([]);
		expect(nextPath(g, [])).toEqual([0]);
		const v = nodeAt(g, [0, 0, 1]);
		expect(v.node?.label).toBe('Bc4');
		const pos = positionAt('chess', g, [0, 0, 1]);
		expect(pos.board.pieceAt('c4')?.role).toBe('bishop');
		const rows = moveRows('chess', g, [0, 0, 1]);
		expect(rows[1].w?.label).toBe('Bc4');
		expect(rows[1].vars[0].moves[0].label).toBe('Nf3');
	});

	it('plays recorded moves past the draw rules', () => {
		const step1 = playRecorded('xiangqi', null, 'h2e2');
		expect(step1?.move.label).toBeTruthy();
		expect(playRecorded('xiangqi', null, 'e4e5')).toBeNull();
	});
});
