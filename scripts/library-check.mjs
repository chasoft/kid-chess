#!/usr/bin/env node
// Library: empty shelves, books, reader, comments, variations, reload/back, offline, broken files, Play untouched, speed.
// Usage (after a build): node scripts/library-check.mjs   -> short PASS/FAIL lines, exit 1 on failure.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, stat, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';

const freePort = () =>
	new Promise((res) => {
		const s = createServer();
		s.listen(0, '127.0.0.1', () => {
			const p = s.address().port;
			s.close(() => res(p));
		});
	});

// ---- Temporary test books (served by this test only, never shipped) ----
const PGN = [
	'[Event "Test Open"]',
	'[White "An"]',
	'[Black "Binh"]',
	'[Result "1-0"]',
	'',
	'{A short test game.} 1. e4 {King pawn opening. [%cal Ge2e4] [%csl Ye4]} e5 2. Nf3 (2. Bc4 Bc5 {Italian line.}) 2... Nc6 3. Bb5 a6 *',
	'',
	'[Event "Second"]',
	'[White "Chi"]',
	'[Black "Dung"]',
	'[FEN "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1"]',
	'[SetUp "1"]',
	'[Result "*"]',
	'',
	'1. e4 Kd7 2. e5 *',
	''
].join('\n');

const u16 = (s, len) => {
	const b = Buffer.alloc(len);
	b.write(s, 0, 'utf16le');
	return b;
};
const sq = (name) => 'abcdefghi'.indexOf(name[0]) + (9 - Number(name[1])) * 9;
function step(move, flags, comment) {
	const head = Buffer.from([flags, 0, sq(move.slice(0, 2)), sq(move.slice(2, 4))]);
	if (!comment) return head;
	const c = Buffer.from(comment, 'utf16le');
	const len = Buffer.alloc(4);
	len.writeInt32LE(c.length);
	return Buffer.concat([head, len, c]);
}
function cblRecord(meta, stream) {
	const r = Buffer.alloc(4096);
	r.write('CCBridge Record\0', 0, 'latin1');
	u16(meta.title ?? '', 128).copy(r, 180);
	u16(meta.event ?? '', 64).copy(r, 692);
	u16(meta.round ?? '', 64).copy(r, 756);
	u16(meta.red ?? '', 64).copy(r, 1076);
	u16(meta.black ?? '', 64).copy(r, 1300);
	r[2076] = meta.result ?? 0;
	r[2116] = 1;
	const board = 'rnbakabnr/9/1c5c1/p1p1p1p1p/9/9/P1P1P1P1P/1C5C1/9/RNBAKABNR';
	const code = { R: 17, N: 18, B: 19, A: 20, K: 21, C: 22, P: 23 };
	board.split('/').forEach((row, y) => {
		let x = 0;
		for (const ch of row) {
			if (/\d/.test(ch)) x += Number(ch);
			else {
				const red = ch === ch.toUpperCase();
				r[2120 + y * 9 + x] = code[ch.toUpperCase()] + (red ? 0 : 16);
				x++;
			}
		}
	});
	stream.copy(r, 2214);
	return r;
}
function cblBook() {
	const header = Buffer.alloc(101952);
	header.write('CCBridgeLibrary\0', 0, 'latin1');
	header.writeInt32LE(3, 16);
	header.writeInt32LE(128, 60);
	u16('Test book', 512).copy(header, 64);
	const root = Buffer.alloc(4); // no root comment
	// Game 1: h2e2 (炮二平五) with comment, b9c7, then variation b0c2 at move 2 for red... keep simple:
	// main: h2e2 b9c7 b0c2 ; variation at black's first move: b9a7 (comment)
	const g1 = Buffer.concat([
		root,
		step('h2e2', 0x04, 'Pháo đầu.'),
		step('b9c7', 0x02, ''),
		step('b0c2', 0x01, ''),
		step('b9a7', 0x05, 'Biến khác.')
	]);
	const g2 = Buffer.concat([root, step('b0c2', 0x00, ''), step('b9c7', 0x01, '')]);
	return Buffer.concat([
		header,
		cblRecord({ title: 'Ván 1', red: 'An', black: 'Binh', event: 'Giải thử', result: 1 }, g1),
		cblRecord({ title: 'Ván 2', red: 'Chi', black: 'Dung', result: 3 }, g2)
	]);
}
function manyPgn(n) {
	let out = '';
	for (let i = 0; i < n; i++)
		out +=
			'[Event "Bulk ' +
			i +
			'"]\n[White "W' +
			i +
			'"]\n[Black "B' +
			i +
			'"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 *\n\n';
	return out;
}
const catalog = (books) => JSON.stringify({ books });
const TEST_BOOKS = [
	{
		id: 'test-chess',
		game: 'chess',
		shelf: 'opening',
		title: 'Test Chess Book',
		file: 'test-chess.pgn'
	},
	{
		id: 'test-xq',
		game: 'xiangqi',
		shelf: 'selected',
		title: 'Test Xiangqi Book',
		file: 'test-xq.cbl'
	},
	{ id: 'test-many', game: 'chess', shelf: 'middle', title: 'Many Games', file: 'many.pgn' },
	{ id: 'test-broken', game: 'chess', shelf: 'endgame', title: 'Broken', file: 'broken.pgn' },
	{ id: 'test-old', game: 'xiangqi', shelf: 'opening', title: 'Old', file: 'old.cbl' }
];
const injected = new Map();
let catalogBody = catalog([]);

const types = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript',
	'.css': 'text/css',
	'.json': 'application/json',
	'.webmanifest': 'application/manifest+json',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.txt': 'text/plain',
	'.wasm': 'application/wasm'
};
const port = await freePort();
const server = createServer(async (req, res) => {
	const url = new URL(req.url ?? '/', 'http://localhost');
	const headers = {
		'cross-origin-opener-policy': 'same-origin',
		'cross-origin-embedder-policy': 'require-corp',
		'cross-origin-resource-policy': 'same-origin',
		'cache-control': 'no-cache'
	};
	if (url.pathname === '/books/catalog.json' && catalogBody) {
		res.writeHead(200, { ...headers, 'content-type': 'application/json' }).end(catalogBody);
		return;
	}
	if (injected.has(url.pathname)) {
		const item = injected.get(url.pathname);
		res.writeHead(200, { ...headers, 'content-type': item.type }).end(item.body);
		return;
	}
	let file = join(
		'build',
		normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.([/\\]))+/, '')
	);
	try {
		if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
	} catch {
		if (url.pathname.startsWith('/books/')) {
			// Missing book: Cloudflare SPA fallback returns the HTML shell with 200.
			res
				.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' })
				.end(await readFile('build/index.html'));
			return;
		}
		if (!extname(file)) file = join('build', 'index.html');
	}
	try {
		const body = await readFile(file);
		res
			.writeHead(200, {
				...headers,
				'content-type': types[extname(file)] ?? 'application/octet-stream'
			})
			.end(body);
	} catch {
		res.writeHead(404).end('not found');
	}
});
await new Promise((r) => server.listen(port, '127.0.0.1', r));

const cdp = await freePort();
const profile = await mkdtemp(join(tmpdir(), 'kc-library-'));
const chrome = spawn(
	'google-chrome',
	[
		'--headless=new',
		'--no-sandbox',
		'--use-angle=gl',
		'--enable-gpu',
		'--ignore-gpu-blocklist',
		'--remote-debugging-port=' + cdp,
		'--user-data-dir=' + profile,
		'about:blank'
	],
	{ stdio: 'ignore', detached: true }
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let wsUrl;
for (let i = 0; i < 100 && !wsUrl; i++) {
	try {
		wsUrl = (await (await fetch('http://127.0.0.1:' + cdp + '/json/version')).json())
			.webSocketDebuggerUrl;
	} catch {
		await sleep(100);
	}
}
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pend = new Map();
ws.addEventListener('message', (e) => {
	const m = JSON.parse(e.data);
	if (m.id && pend.has(m.id)) {
		pend.get(m.id)(m.result);
		pend.delete(m.id);
	}
});
const send = (method, params = {}, sessionId) =>
	new Promise((res) => {
		const i = ++id;
		pend.set(i, res);
		ws.send(JSON.stringify({ id: i, method, params, sessionId }));
	});

let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
	console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : ' (' + detail + ')'));
	if (ok) passed++;
	else failed++;
};

try {
	const { targetInfos } = await send('Target.getTargets');
	const { sessionId: s } = await send('Target.attachToTarget', {
		targetId: targetInfos.find((t) => t.type === 'page').targetId,
		flatten: true
	});
	const viewport = (width, height) =>
		send(
			'Emulation.setDeviceMetricsOverride',
			{ width, height, deviceScaleFactor: 1, mobile: width < 900 },
			s
		);
	await viewport(1024, 768);
	const ev = async (x) => {
		const r = await send(
			'Runtime.evaluate',
			{ expression: x, returnByValue: true, awaitPromise: true },
			s
		);
		if (r.exceptionDetails) {
			console.log('EVALERR', x.slice(0, 100), JSON.stringify(r.exceptionDetails).slice(0, 200));
			return 'ERR';
		}
		return r.result?.value;
	};
	const waitFor = async (x, ms = 15000) => {
		const end = Date.now() + ms;
		while (Date.now() < end) {
			if (await ev(x)) return true;
			await sleep(100);
		}
		return false;
	};
	const BASE = 'http://127.0.0.1:' + port;
	const go = async (url) => {
		await send('Page.navigate', { url }, s);
		await waitFor(
			"!!document.querySelector('[data-testid=library-page], [data-testid=board-canvas], [data-testid=game-chooser]')"
		);
		await sleep(500);
	};
	const clickSel = async (sel) => {
		const v = await ev(
			'(() => { const e = document.querySelector(' +
				JSON.stringify(sel) +
				'); if (!e) return "null"; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()'
		);
		if (v === 'null' || typeof v !== 'string') return false;
		const p = JSON.parse(v);
		for (const type of ['mousePressed', 'mouseReleased'])
			await send(
				'Input.dispatchMouseEvent',
				{ type, x: p.x, y: p.y, button: 'left', clickCount: 1 },
				s
			);
		await sleep(350);
		return true;
	};
	const text = (sel) =>
		ev(
			'(document.querySelector(' +
				JSON.stringify(sel) +
				")?.innerText || '').replace(/\\s+/g, ' ').trim()"
		);
	const search = () => ev('location.search');
	const noPageScroll = () =>
		ev(
			'document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1'
		);
	const shotDir = process.env.KC_SHOTS;
	const shot = async (name) => {
		if (!shotDir) return;
		await mkdir(shotDir, { recursive: true });
		const r = await send('Page.captureScreenshot', { format: 'png' }, s);
		await writeFile(join(shotDir, name + '.png'), Buffer.from(r.data, 'base64'));
	};

	// 1. Empty shelves, both games, rail link.
	await go(BASE + '/library?lang=vi');
	check(
		'library link in navigation',
		await ev('!!document.querySelector(\'.rail-item[href^="/library"], .tab[href^="/library"]\')')
	);
	const shelfCount = await ev("document.querySelectorAll('[data-testid^=library-shelf-]').length");
	check('four shelves', shelfCount === 4, String(shelfCount));
	check(
		'shelves show no books',
		(await ev(
			"[...document.querySelectorAll('[data-testid^=library-home-]')].every(e => /Chưa có sách/.test(e.innerText))"
		)) === true
	);
	await clickSel('[data-testid=library-shelf-opening]');
	check('shelf opens via URL', /shelf=opening/.test(await search()), await search());
	check(
		'empty shelf message',
		await ev("!!document.querySelector('[data-testid=library-empty-shelf]')")
	);
	await shot('empty-shelf-1024x768');
	await clickSel('[data-testid=library-game-chess]');
	check(
		'game switch keeps shelf',
		/game=chess/.test(await search()) && /shelf=opening/.test(await search()),
		await search()
	);
	await send('Runtime.evaluate', { expression: 'history.back()' }, s);
	await sleep(500);
	check(
		'back returns to previous game',
		/game=xiangqi/.test(await search()) || !(await search()).includes('game=chess'),
		await search()
	);

	// Books injected at request time, before Play starts, so Play is never reloaded afterwards.
	catalogBody = catalog(TEST_BOOKS);
	const bulk = Array.from({ length: 3000 }, (_, i) => ['Bulk ' + i, 'W' + i, 'B' + i, '*', '']);
	injected.set('/books/counts.json', {
		type: 'application/json',
		body: JSON.stringify({ 'test-chess': 2, 'test-many': 3000 })
	});
	injected.set('/books/index-chess.json', {
		type: 'application/json',
		body: JSON.stringify({
			'test-chess': [
				['Test Open', 'An', 'Binh', '1-0', 'Test Open'],
				['Second', 'Chi', 'Dung', '*', 'Second']
			],
			'test-many': bulk
		})
	});
	injected.set('/books/test-chess.pgn', { type: 'application/x-chess-pgn', body: PGN });
	injected.set('/books/test-xq.cbl', { type: 'application/octet-stream', body: cblBook() });
	injected.set('/books/many.pgn', { type: 'application/x-chess-pgn', body: manyPgn(3000) });
	injected.set('/books/broken.pgn', {
		type: 'text/html; charset=utf-8',
		body: '<!doctype html><html><body>missing</body></html>'
	});
	const old = cblBook();
	old.writeInt32LE(2, 16);
	injected.set('/books/old.cbl', { type: 'application/octet-stream', body: old });
	await ev('caches.keys().then(ks => Promise.all(ks.map(k => caches.delete(k)))).then(() => 1)');

	// 2. Play a game, then open the library and come back.
	await go(BASE + '/?game=chess&play=local&lang=vi');
	await waitFor(
		"document.querySelector('[data-testid=board-canvas]')?.dataset.boardReady === 'true'"
	);
	await sleep(800);
	const point = async (q) =>
		JSON.parse(
			await ev(
				"(() => { const c = document.querySelector('[data-testid=play-keep]:not([hidden]) [data-testid=board-canvas]'); const r = c.getBoundingClientRect(); const cell = +c.dataset.cell, pad = +c.dataset.pad, ranks = +c.dataset.ranks; const f = 'abcdefghi'.indexOf('" +
					q[0] +
					"'); const k = +" +
					q[1] +
					' - 1; const x = pad + f * cell + cell / 2, y = pad + (ranks - 1 - k) * cell + cell / 2; return JSON.stringify({ x: r.left + x, y: r.top + y }); })()'
			)
		);
	for (const q of ['e2', 'e4', 'e7', 'e5']) {
		const p = await point(q);
		for (const type of ['mousePressed', 'mouseReleased'])
			await send(
				'Input.dispatchMouseEvent',
				{ type, x: p.x, y: p.y, button: 'left', clickCount: 1 },
				s
			);
		await sleep(300);
	}
	// Compare move notation only: quality labels arrive asynchronously from the engine.
	const playMoves = () =>
		ev(
			"(() => { const root = document.querySelector('[data-testid=play-keep] [data-testid=move-history]'); if (!root) return ''; return [...root.querySelectorAll('.move-row')].map((row) => { const n = row.querySelector('.move-num')?.textContent.trim() || ''; const labels = [...row.querySelectorAll('.move-btn > span:first-child')].map((el) => el.textContent.trim()); return [n, ...labels].join(' '); }).join(' ').replace(/\\s+/g, ' ').trim(); })()"
		);
	const before = await playMoves();
	check('play: two moves', /e4/.test(before) && /e5/.test(before), before);
	await ev(
		"(() => { document.querySelector('[data-testid=play-keep] [data-testid=board-canvas]').__kcMark = 1; })()"
	);
	await clickSel('.rail-item[href^="/library"]');
	await waitFor("!!document.querySelector('[data-testid=library-page]')");
	check('library opens from rail', await ev("location.pathname === '/library'"));

	// Play untouched: open a xiangqi book with client-side navigation, then go back to Play.
	await clickSel('[data-testid=library-game-xiangqi]');
	await clickSel('[data-testid=library-shelf-selected]');
	await waitFor("!!document.querySelector('[data-testid=library-book-test-xq]')");
	await clickSel('[data-testid=library-book-test-xq]');
	await waitFor("document.querySelector('[data-testid=library-games]')?.dataset.count === '2'");
	check('xiangqi book opened from library', /book=test-xq/.test(await search()), await search());
	await ev(
		"[...document.querySelectorAll('.rail-item')].find(a => { const h = a.getAttribute('href'); return h === '/' || h.startsWith('/?'); })?.click() ?? 0"
	);
	await waitFor(
		"location.pathname === '/' && document.querySelector('[data-testid=play-keep]:not([hidden]) [data-testid=board-canvas]')?.dataset.boardReady === 'true'"
	);
	await sleep(800);
	const after = await playMoves();
	const playUrl = await ev('location.search');
	check('Play link drops library params', !/[?&](shelf|book|g|path)=/.test(playUrl), playUrl);
	check(
		'Play shows the same chess game after a xiangqi book',
		after === before &&
			(await ev(
				"document.querySelector('[data-testid=play-keep] [data-testid=board-canvas]')?.dataset.game"
			)) === 'chess',
		before + ' | ' + after + ' | ' + playUrl
	);
	check(
		'Play board kept mounted',
		(await ev(
			"document.querySelector('[data-testid=play-keep] [data-testid=board-canvas]')?.__kcMark === 1"
		)) === true
	);
	await clickSel('.rail-item[href^="/library"]');
	await waitFor("!!document.querySelector('[data-testid=library-page]')");

	// 3. Books were injected before Play started.
	await go(BASE + '/library?game=chess&lang=vi');
	await clickSel('[data-testid=library-shelf-opening]');
	await waitFor("!!document.querySelector('[data-testid=library-book-test-chess]')");
	check(
		'chess opening shelf lists its book',
		await ev("!!document.querySelector('[data-testid=library-book-test-chess]')")
	);
	await shot('book-list-1024x768');
	await clickSel('[data-testid=library-book-test-chess]');
	await waitFor("document.querySelector('[data-testid=library-games]')?.dataset.count === '2'");
	check(
		'book lists 2 games',
		(await ev("document.querySelector('[data-testid=library-games]')?.dataset.count")) === '2'
	);
	check(
		'game row shows players',
		/An/.test(await text('[data-testid=library-game-row-0]')),
		await text('[data-testid=library-game-row-0]')
	);
	await clickSel('[data-testid=library-game-row-0]');
	await waitFor("!!document.querySelector('[data-testid=library-moves] .move-btn')");
	check(
		'reader opens',
		await ev("!!document.querySelector('[data-testid=library-reader]')"),
		await search()
	);
	check(
		'root comment shown',
		/short test game/.test(await text('[data-testid=library-comment-text]')),
		await text('[data-testid=library-comment-text]')
	);
	await clickSel('[data-testid=library-next]');
	check(
		'next shows move comment',
		/King pawn/.test(await text('[data-testid=library-comment-text]')),
		(await text('[data-testid=library-comment-text]')) + ' ' + (await search())
	);
	await shot('reader-comment-1024x768');
	await clickSel('[data-testid=library-next]');
	await clickSel('[data-testid=library-next]');
	const ply3 = await ev("document.querySelector('[data-testid=library-reader]').dataset.ply");
	check('three steps reach ply 3', ply3 === '3', String(ply3));
	check(
		'variation offered at ply 3',
		await ev("!!document.querySelector('[data-testid=library-var-row]')")
	);
	await clickSel('[data-testid^=library-alt-]');
	await clickSel('[data-testid=library-next]');
	check(
		'variation comment shown',
		/Italian/.test(await text('[data-testid=library-comment-text]')),
		(await text('[data-testid=library-comment-text]')) + ' ' + (await search())
	);
	const varSearch = await search();
	await send('Page.reload', {}, s);
	await waitFor("!!document.querySelector('[data-testid=library-moves] .move-btn')");
	await sleep(400);
	check(
		'reload keeps reader position',
		(await search()) === varSearch &&
			/Italian/.test(await text('[data-testid=library-comment-text]')),
		await search()
	);
	await clickSel('[data-testid=library-last]');
	await clickSel('[data-testid=library-first]');
	check(
		'first returns to start',
		(await ev("document.querySelector('[data-testid=library-reader]').dataset.ply")) === '0'
	);
	await clickSel('[data-testid=library-back]');
	await sleep(300);
	check(
		'back to game list',
		(await ev("!!document.querySelector('[data-testid=library-games]')")) === true,
		await search()
	);
	await clickSel('[data-testid=library-game-row-1]');
	await waitFor("!!document.querySelector('[data-testid=library-moves] .move-btn')");
	await clickSel('[data-testid=library-next]');
	check(
		'start FEN game steps',
		(await ev("document.querySelector('[data-testid=library-reader]').dataset.ply")) === '1'
	);

	// Xiangqi book
	await go(BASE + '/library?game=xiangqi&shelf=selected&book=test-xq&lang=vi');
	await waitFor("document.querySelector('[data-testid=library-games]')?.dataset.count === '2'");
	check(
		'xiangqi book lists 2 games',
		(await ev("document.querySelector('[data-testid=library-games]')?.dataset.count")) === '2',
		await text('[data-testid=library-page]')
	);
	await clickSel('[data-testid=library-game-row-0]');
	await waitFor("!!document.querySelector('[data-testid=library-moves] .move-btn')");
	await clickSel('[data-testid=library-next]');
	check(
		'xiangqi comment shown',
		/Pháo đầu/.test(await text('[data-testid=library-comment-text]')),
		await text('[data-testid=library-comment-text]')
	);
	check(
		'xiangqi board shown',
		(await ev(
			"document.querySelector('[data-testid=library-reader] [data-testid=board-canvas]')?.dataset.game"
		)) === 'xiangqi'
	);
	await clickSel('[data-testid=library-next]');
	check(
		'xiangqi variation offered',
		await ev("[...document.querySelectorAll('[data-testid^=library-alt-]')].length > 0"),
		await text('[data-testid=library-moves]')
	);
	await clickSel('[data-testid^=library-alt-]');
	check(
		'xiangqi variation comment',
		/Biến khác/.test(await text('[data-testid=library-comment-text]')),
		await text('[data-testid=library-comment-text]')
	);

	// Broken and unsupported
	await go(BASE + '/library?game=chess&shelf=endgame&book=test-broken&lang=vi');
	await waitFor("!!document.querySelector('[data-testid=library-error]')");
	check(
		'HTML fallback for missing book shows error',
		(await ev("document.querySelector('[data-testid=library-error]')?.dataset.code")) === 'broken'
	);
	check(
		'broken book not cached',
		(await ev(
			"caches.open('kid-chess-library').then(c => c.match('/books/broken.pgn')).then(r => !r)"
		)) === true
	);
	check('retry button shown', await ev("!!document.querySelector('[data-testid=library-retry]')"));
	await go(BASE + '/library?game=xiangqi&shelf=opening&book=test-old&lang=vi');
	await waitFor("!!document.querySelector('[data-testid=library-error]')");
	check(
		'old CBL shows unsupported',
		(await ev("document.querySelector('[data-testid=library-error]')?.dataset.code")) ===
			'unsupported'
	);

	// Views, favorites, rating and tags
	const exists = (sel) => ev('!!document.querySelector(' + JSON.stringify(sel) + ')');
	const type = async (sel, value) => {
		await ev('document.querySelector(' + JSON.stringify(sel) + ').focus()');
		await send('Input.insertText', { text: value }, s);
		await sleep(600);
	};
	await go(BASE + '/library?game=chess&shelf=opening&book=test-chess&lang=vi');
	await waitFor("!!document.querySelector('[data-testid=library-game-row-1]')");
	await clickSel('[data-testid=library-game-row-1]');
	await waitFor("!!document.querySelector('[data-testid=library-marks]')");
	await sleep(5500);
	await clickSel('[data-testid=library-star-4]');
	await clickSel('[data-testid=library-tags]');
	await type('[data-testid=library-new-tag]', 'Bẫy hay');
	await clickSel('[data-testid=library-add-tag]');
	check(
		'adding a tag favorites the game',
		(await ev(
			"document.querySelector('[data-testid=library-favorite]').getAttribute('aria-pressed')"
		)) === 'true'
	);
	await shot('tag-dialog-1024x768');
	await go(BASE + '/library?game=chess&shelf=opening&book=test-chess&lang=vi');
	await waitFor("!!document.querySelector('[data-testid=library-seen]')");
	check(
		'game row shows view count, rating and tag',
		/1×/.test(await text('[data-testid=library-games]')) &&
			/★★★★/.test(await text('[data-testid=library-games]')) &&
			/Bẫy hay/.test(await text('[data-testid=library-games]')),
		await text('[data-testid=library-games]')
	);
	await go(BASE + '/library?game=chess&lang=vi');
	await waitFor("!!document.querySelector('[data-testid=library-recent]')");
	check('recently viewed on home', /Chi/.test(await text('[data-testid=library-recent]')));
	await shot('home-1024x768');
	await clickSel('[data-testid=library-nav-fav]');
	check(
		'favorites lists the game',
		(await ev("document.querySelector('[data-testid=library-favorites]')?.dataset.count")) === '1'
	);
	await clickSel('[data-testid=library-tag-chip]');
	check('favorites filtered by tag', await exists('[data-testid=library-game-row-1]'));
	await shot('favorites-1024x768');
	await clickSel('[data-testid=library-game-row-1]');
	await waitFor("!!document.querySelector('[data-testid=library-marks]')");
	await clickSel('[data-testid=library-back]');
	check(
		'back returns to favorites',
		await exists('[data-testid=library-favorites]'),
		await search()
	);

	// Search
	await go(BASE + '/library?game=chess&lang=vi');
	await type('[data-testid=library-search]', 'bay hay');
	await waitFor("!!document.querySelector('[data-testid=library-results] a')");
	check(
		'search finds a game by tag without accents',
		/Chi/.test(await text('[data-testid=library-results]')),
		await text('[data-testid=library-view]')
	);

	// Long list: one page of rows at a time
	await go(BASE + '/library?game=chess&shelf=middle&book=test-many&lang=vi');
	await waitFor(
		"document.querySelector('[data-testid=library-games]')?.dataset.count === '3000'",
		30000
	);
	const rendered = await ev("document.querySelectorAll('[data-testid^=library-game-row-]').length");
	check('3000-game book renders one page of rows', rendered === 10, String(rendered));
	await clickSel('[data-testid=library-page-299]');
	check('last page shows the last game', await exists('[data-testid=library-game-row-2999]'));

	// Full width on a wide screen: more columns, remembered after reload
	await viewport(1920, 1080);
	await go(BASE + '/library?game=chess&shelf=middle&book=test-many&lang=vi');
	await waitFor("!!document.querySelector('[data-testid=library-games] a')", 30000);
	const listShape = async () =>
		JSON.parse(
			await ev(
				"(() => { const l = document.querySelector('[data-testid=library-games]'); return JSON.stringify({ width: Math.round(l.getBoundingClientRect().width), columns: getComputedStyle(l).gridTemplateColumns.split(' ').length }); })()"
			)
		);
	const fixed = await listShape();
	await shot('book-fixed-1920x1080');
	await clickSel('[data-testid=library-width-toggle]');
	const wide = await listShape();
	await shot('book-fluid-1920x1080');
	check(
		'full width adds columns',
		wide.width > fixed.width && wide.columns > fixed.columns && (await noPageScroll()),
		JSON.stringify({ fixed, wide })
	);
	await go(BASE + '/library?game=chess&shelf=middle&book=test-many&lang=vi');
	await waitFor("!!document.querySelector('[data-testid=library-games] a')", 30000);
	check('full width survives reload', (await listShape()).width === wide.width);
	await clickSel('[data-testid=library-width-toggle]');
	check('toggle restores fixed width', (await listShape()).width === fixed.width);
	await viewport(1024, 768);
	check(
		'no width toggle on a narrow screen',
		(await ev(
			"getComputedStyle(document.querySelector('[data-testid=library-width-toggle]')).display"
		)) === 'none'
	);

	// Step speed at 4x CPU
	await go(BASE + '/library?game=chess&shelf=opening&book=test-chess&g=0&lang=vi');
	await waitFor("!!document.querySelector('[data-testid=library-moves] .move-btn')");
	await send('Emulation.setCPUThrottlingRate', { rate: 4 }, s);
	const times = [];
	for (let i = 0; i < 6; i++) {
		const which = i < 3 ? 'next' : 'prev';
		const ms = await ev(
			"new Promise((res) => { const b = document.querySelector('[data-testid=library-" +
				which +
				"]'); const t0 = performance.now(); b.click(); requestAnimationFrame(() => requestAnimationFrame(() => res(performance.now() - t0))); })"
		);
		times.push(Math.round(ms));
		await sleep(150);
	}
	await send('Emulation.setCPUThrottlingRate', { rate: 1 }, s);
	check('step paints under 50 ms at 4x CPU', Math.max(...times) < 50, times.join(','));
	console.log('INFO step ms at 4x: ' + times.join(','));

	// Offline reopen
	await waitFor('navigator.serviceWorker.controller !== null', 20000);
	await go(BASE + '/library?game=xiangqi&shelf=selected&book=test-xq&g=1&lang=vi');
	await waitFor("!!document.querySelector('[data-testid=library-moves] .move-btn')");
	await send('Network.enable', {}, s);
	await send(
		'Network.emulateNetworkConditions',
		{ offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 },
		s
	);
	await send('Page.reload', {}, s);
	const offlineOk = await waitFor(
		"!!document.querySelector('[data-testid=library-moves] .move-btn')",
		15000
	);
	check('opened book readable offline', offlineOk, await text('[data-testid=library-page]'));
	await send(
		'Network.emulateNetworkConditions',
		{ offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
		s
	);

	// After a reload, the saved Play game must still be there (moves only; the canvas is new).
	await waitFor("document.querySelectorAll('.rail-item').length > 0");
	await clickSel('.rail-item[href="/"], .rail-item[href^="/?"]');
	await waitFor(
		"location.pathname === '/' && document.querySelector('[data-testid=play-keep]:not([hidden]) [data-testid=board-canvas]')?.dataset.boardReady === 'true'"
	);
	await sleep(800);
	const afterReload = await playMoves();
	check(
		'Play game restored after reload',
		afterReload === before,
		before + ' | ' + afterReload + ' | ' + (await ev('location.href'))
	);

	// Layouts
	for (const [w, h] of [
		[390, 844],
		[768, 1024],
		[1024, 768],
		[1280, 800]
	]) {
		await viewport(w, h);
		await go(BASE + '/library?game=chess&lang=vi');
		const shelvesOk =
			(await ev("document.querySelectorAll('[data-testid^=library-shelf-]').length")) === 4 &&
			(await noPageScroll());
		await go(BASE + '/library?game=chess&shelf=opening&book=test-chess&g=0&path=0&lang=vi');
		await waitFor("!!document.querySelector('[data-testid=library-comment]')");
		const movesHeight = await ev(
			"Math.round(document.querySelector('[data-testid=library-moves]').getBoundingClientRect().height)"
		);
		check(w + 'x' + h + ': move list stays usable', movesHeight >= 60, String(movesHeight));
		const layout = await ev(
			"(() => { const c = document.querySelector('[data-testid=library-comment]').getBoundingClientRect(); const b = document.querySelector('[data-testid=library-reader] [data-testid=board-canvas]')?.getBoundingClientRect(); return JSON.stringify({ c: [Math.round(c.width), Math.round(c.height), Math.round(c.top)], b: b ? [Math.round(b.width), Math.round(b.height)] : null, below: b ? c.top >= b.bottom - 1 || c.left >= b.right - 1 : false }); })()"
		);
		const L = JSON.parse(layout);
		check(
			w + 'x' + h + ': shelves and reader fit without page scroll',
			shelvesOk && (await noPageScroll()) && L.c[1] > 30 && L.below,
			layout
		);
		if (w === 390 || w === 1024) {
			await shot('reader-comment-' + w + 'x' + h);
			await go(BASE + '/library?game=xiangqi&lang=vi');
			await shot('empty-shelves-' + w + 'x' + h);
			await go(BASE + '/library?game=chess&shelf=opening&lang=vi');
			await shot('book-list-' + w + 'x' + h);
			await go(BASE + '/library?game=chess&lang=vi');
			await shot('home-' + w + 'x' + h);
			await go(BASE + '/library?game=chess&view=fav&lang=vi');
			await shot('favorites-' + w + 'x' + h);
			await go(BASE + '/library?game=chess&shelf=middle&book=test-many&lang=vi');
			await waitFor("!!document.querySelector('[data-testid=library-pager]')", 30000);
			await shot('book-pager-' + w + 'x' + h);
		}
	}
} catch (e) {
	check('script ran without crash', false, String(e).slice(0, 200));
} finally {
	console.log('library summary: ' + passed + ' passed, ' + failed + ' failed');
	chrome.kill();
	server.close();
	process.exit(failed ? 1 : 0);
}
