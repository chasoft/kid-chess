#!/usr/bin/env node
// Keep the game across pages, reloads, game and profile switches.
// KC_NAV_PERF=1 also measures navigation timing at 4x and 6x CPU (used by the perf area).
// Usage (after a build): node scripts/keep-game-check.mjs   -> short PASS/FAIL lines, exit 1 on failure.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const freePort = () =>
	new Promise((res) => {
		const s = createServer();
		s.listen(0, '127.0.0.1', () => {
			const p = s.address().port;
			s.close(() => res(p));
		});
	});
const [port, cdp] = [await freePort(), await freePort()];
const srv = spawn(process.execPath, ['scripts/serve-static.mjs', 'build', String(port)], {
	stdio: 'ignore'
});
const profile = await mkdtemp(join(tmpdir(), 'kc-keep-'));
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
const check = (name, ok, detail = '') => {
	console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : ' (' + detail + ')'));
	if (!ok) failed = 1;
};

try {
	const { targetInfos } = await send('Target.getTargets');
	const { sessionId: s } = await send('Target.attachToTarget', {
		targetId: targetInfos.find((t) => t.type === 'page').targetId,
		flatten: true
	});
	await send(
		'Emulation.setDeviceMetricsOverride',
		{ width: 1024, height: 768, deviceScaleFactor: 1, mobile: false },
		s
	);
	const ev = async (x) => {
		const r = await send(
			'Runtime.evaluate',
			{ expression: x, returnByValue: true, awaitPromise: true },
			s
		);
		if (r.exceptionDetails) {
			console.log('EVALERR', x.slice(0, 120), JSON.stringify(r.exceptionDetails).slice(0, 300));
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
	const canvasReady =
		"document.querySelector('[data-testid=play-keep]:not([hidden]) [data-testid=board-canvas]')?.dataset.boardReady === 'true'";
	const history = async () =>
		ev(
			"(() => { const root = document.querySelector('[data-testid=play-keep] [data-testid=move-history]'); if (!root) return ''; return [...root.querySelectorAll('.move-row')].map((row) => { const n = row.querySelector('.move-num')?.textContent.trim() || ''; const labels = [...row.querySelectorAll('.move-btn > span:first-child')].map((el) => el.textContent.trim()); return [n, ...labels].join(' '); }).join(' ').replace(/\\s+/g, ' ').trim(); })()"
		);
	const go = async (url) => {
		await send('Page.navigate', { url }, s);
		await waitFor(canvasReady);
		await sleep(800);
	};
	const point = async (sq) =>
		JSON.parse(
			await ev(
				(
					'(() => {' +
					[
						"const c = document.querySelector('[data-testid=play-keep]:not([hidden]) [data-testid=board-canvas]');",
						'const r = c.getBoundingClientRect();',
						'const cell = +c.dataset.cell, pad = +c.dataset.pad, files = +c.dataset.files, ranks = +c.dataset.ranks;',
						"const flipped = c.dataset.flipped === 'true';",
						"const xq = c.dataset.game === 'xiangqi';",
						"let f = 'abcdefghi'.indexOf('SQ'[0]);",
						"let k = +'SQ'.slice(1) - (xq ? 0 : 1);",
						'let x = pad + f * cell, y = pad + (ranks - 1 - k) * cell;',
						'if (!xq) { x += cell / 2; y += cell / 2; }',
						'if (flipped) { x = r.width - x; y = r.height - y; }',
						'return JSON.stringify({ x: r.left + x * (r.width / c.clientWidth || 1), y: r.top + y * (r.height / c.clientHeight || 1) });'
					].join('\n') +
					'})()'
				).replaceAll('SQ', sq)
			)
		);
	const clickSq = async (sq) => {
		const p = await point(sq);
		for (const type of ['mousePressed', 'mouseReleased'])
			await send(
				'Input.dispatchMouseEvent',
				{ type, x: p.x, y: p.y, button: 'left', clickCount: 1 },
				s
			);
		await sleep(250);
	};
	const move = async (a, b) => {
		await clickSq(a);
		await clickSq(b);
		await sleep(300);
	};
	// Open the game picker (sidebar on desktop, top bar on smaller screens), then pick a tile.
	const pickGame = async (game) => {
		await ev(
			"(() => { const t=[...document.querySelectorAll('[data-testid=game-picker-trigger],[data-testid=mobile-game-toggle]')].find(e => e.getClientRects().length); t?.click(); })()"
		);
		await waitFor("!!document.querySelector('[data-testid=game-picker]')");
		await clickSel('[data-testid=game-' + game + ']');
	};
	const clickSel = async (sel) => {
		const v = await ev(
			'(() => { const e = document.querySelector(' +
				JSON.stringify(sel) +
				'); if (!e) return "null"; const r = e.getBoundingClientRect(); return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 }); })()'
		);
		if (v === 'null' || typeof v !== 'string') return false;
		const p = JSON.parse(v);
		for (const type of ['mousePressed', 'mouseReleased'])
			await send(
				'Input.dispatchMouseEvent',
				{ type, x: p.x, y: p.y, button: 'left', clickCount: 1 },
				s
			);
		await sleep(300);
		return true;
	};
	const nav = async (path) => {
		await clickSel('.rail-item[href="' + path + '"], .rail-item[href^="' + path + '?"]');
		await sleep(500);
		if (path === '/' && (await ev("!!document.querySelector('[data-testid=game-chooser]')"))) {
			await clickSel('[data-testid=choose-chess]');
			await waitFor(canvasReady);
			await sleep(500);
		}
	};
	const markCanvas = () =>
		ev(
			"(() => { const c = document.querySelector('[data-testid=play-keep] [data-testid=board-canvas]'); c.__kcMark = 1; return 1; })()"
		);
	const sameCanvas = () =>
		ev(
			"document.querySelector('[data-testid=play-keep] [data-testid=board-canvas]')?.__kcMark === 1"
		);
	const idb = (store) =>
		ev(
			"new Promise((res) => { const q = indexedDB.open('kid-chess'); q.onsuccess = () => { const d = q.result; const t = d.transaction('" +
				store +
				"').objectStore('" +
				store +
				"').getAll(); t.onsuccess = () => { res(JSON.stringify(t.result)); d.close(); }; }; q.onerror = () => res('[]'); })"
		);
	const switchProfile = (name) =>
		ev(
			'(() => { const row = document.querySelector(\'[data-testid="profile-' +
				name +
				"\"]'); const b = row && row.querySelector('.profile-actions button'); if (b) b.click(); return !!b; })()"
		);

	await go(BASE + '/?game=chess&play=local&lang=vi');
	await move('e2', 'e4');
	await move('e7', 'e5');
	const chessHist = await history();
	check('chess: two moves played', /e4/.test(chessHist) && /e5/.test(chessHist), chessHist);
	await markCanvas();
	for (const p of ['/progress', '/profiles', '/settings']) {
		await nav(p);
		const hidden = await ev(
			"location.pathname === '" +
				p +
				"' && getComputedStyle(document.querySelector('[data-testid=play-keep]')).display === 'none'"
		);
		check('chess: ' + p + ' opens and hides Play', hidden === true);
		await nav('/');
		await waitFor(canvasReady);
		const h = await history();
		check(
			'chess: back from ' + p + ' keeps moves and canvas',
			h === chessHist && (await sameCanvas()),
			h
		);
	}
	const size = await ev(
		"(() => { const c = document.querySelector('[data-testid=board-canvas]'); return c.clientWidth + 'x' + c.clientHeight; })()"
	);
	check('chess: board sized after return', parseInt(size) > 200, size);

	await nav('/settings');
	const r0 = await ev(
		"+document.querySelector('[data-testid=play-keep] [data-testid=board-canvas]').dataset.renders"
	);
	await sleep(1500);
	const r1 = await ev(
		"+document.querySelector('[data-testid=play-keep] [data-testid=board-canvas]').dataset.renders"
	);
	check('hidden board stops drawing', r1 === r0, r0 + ' -> ' + r1);
	await nav('/');

	await sleep(500);
	await send('Page.reload', {}, s);
	await waitFor(canvasReady);
	await sleep(800);
	let h = await history();
	check('chess: reload mid-game restores moves', h === chessHist, h);

	await pickGame('xiangqi');
	await waitFor(
		canvasReady +
			" && document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi'"
	);
	await sleep(800);
	await move('h2', 'e2');
	const xqHist = await history();
	check('xiangqi: move played', xqHist.startsWith('1.'), xqHist);
	await pickGame('chess');
	await waitFor(
		canvasReady +
			" && document.querySelector('[data-testid=board-canvas]').dataset.game === 'chess'"
	);
	await sleep(800);
	h = await history();
	check('chess: switching back restores chess game', h === chessHist, h);
	await pickGame('xiangqi');
	await waitFor(
		canvasReady +
			" && document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi'"
	);
	await sleep(800);
	h = await history();
	check('xiangqi: switching back restores xiangqi game', h === xqHist, h);
	await nav('/progress');
	await nav('/');
	await waitFor(canvasReady);
	h = await history();
	check('xiangqi: back from Progress keeps moves', h === xqHist, h);
	await send('Page.reload', {}, s);
	await waitFor(canvasReady);
	await sleep(800);
	h = await history();
	check('xiangqi: reload restores moves', h === xqHist, h);

	await clickSel('[data-testid=new-game]');
	check(
		'new game asks before clearing a game in progress',
		(await ev("!!document.querySelector('[data-testid=confirm-new]')")) === true
	);
	await clickSel('[data-testid=confirm-new-cancel]');
	h = await history();
	check('cancel keeps the game', h === xqHist, h);
	await clickSel('[data-testid=new-game]');
	await clickSel('[data-testid=confirm-new-ok]');
	await sleep(500);
	check(
		'new game clears history',
		(await ev("!!document.querySelector('[data-testid=empty-moves]')")) === true
	);
	await sleep(300);
	await send('Page.reload', {}, s);
	await waitFor(canvasReady);
	await sleep(800);
	check(
		'new game stays cleared after reload',
		(await ev("!!document.querySelector('[data-testid=empty-moves]')")) === true,
		await history()
	);

	await pickGame('chess');
	await waitFor(canvasReady);
	await sleep(500);
	h = await history();
	check('chess game still saved after xiangqi new game', h === chessHist, h);
	await nav('/profiles');
	for (const name of ['An', 'Binh']) {
		await clickSel('[data-testid=new-profile]');
		await ev(
			"(() => { const i = document.querySelector('[data-testid=profile-name]'); i.value = '" +
				name +
				"'; i.dispatchEvent(new Event('input', { bubbles: true })); })()"
		);
		await clickSel('[data-testid=save-profile]');
		await sleep(500);
	}
	const profs = JSON.parse(await idb('profiles'));
	check('two profiles created', profs.length === 2, JSON.stringify(profs.map((p) => p.name)));
	await switchProfile('An');
	await sleep(500);
	await nav('/');
	await waitFor(canvasReady);
	await sleep(800);
	const activeName = async () => {
		const id = await ev("localStorage.getItem('kid-chess-active-profile')");
		return JSON.parse(await idb('profiles')).find((p) => p.id === id)?.name ?? '';
	};
	const who = await activeName();
	if (!(await ev("!!document.querySelector('[data-testid=empty-moves]')"))) {
		await clickSel('[data-testid=new-game]');
		await clickSel('[data-testid=confirm-new-ok]');
		await sleep(400);
	}
	await move('d2', 'd4');
	const anHist = await history();
	check('profile ' + who + ' played d4', /d4/.test(anHist), anHist);
	await nav('/profiles');
	await switchProfile('Binh');
	await sleep(500);
	await nav('/');
	await waitFor(canvasReady);
	await sleep(800);
	const who2 = await activeName();
	h = await history();
	check(
		'switching to ' + who2 + ' shows that profile game (empty)',
		who2 !== who && (await ev("!!document.querySelector('[data-testid=empty-moves]')")) === true,
		h
	);
	await move('c2', 'c4');
	await move('c7', 'c5');
	await nav('/profiles');
	await switchProfile('An');
	await sleep(500);
	await nav('/');
	await waitFor(canvasReady);
	await sleep(800);
	h = await history();
	check(
		'switching back to ' + who + ' shows its game',
		(await activeName()) === who && h.startsWith('1. d4'),
		h
	);
	await send('Page.reload', {}, s);
	await waitFor(canvasReady);
	await sleep(800);
	h = await history();
	check('reload keeps the active profile game', h.startsWith('1. d4'), h);

	await nav('/profiles');
	await clickSel('[data-testid=set-pin]');
	await sleep(300);
	for (const d of ['1', '2', '3', '4', '1', '2', '3', '4']) {
		await clickSel('[data-testid=pin-' + d + ']');
		await sleep(150);
	}
	await sleep(800);
	await clickSel('[data-testid=lock-profile]');
	await sleep(800);
	const locked = await ev(
		"!!document.querySelector('[data-testid=lock-screen]') && ![...document.querySelectorAll('[data-testid=board-canvas]')].some((c) => c.getBoundingClientRect().width > 0)"
	);
	check('PIN lock hides the board', locked === true);
	for (const d of ['1', '2', '3', '4']) {
		await clickSel('[data-testid=pin-' + d + ']');
		await sleep(200);
	}
	await sleep(500);
	await nav('/');
	await waitFor(canvasReady);
	await sleep(800);
	h = await history();
	check('unlock restores the game', h.startsWith('1. d4'), h);

	await clickSel('[data-testid=new-game]');
	if (await ev("!!document.querySelector('[data-testid=confirm-new]')"))
		await clickSel('[data-testid=confirm-new-ok]');
	await sleep(500);
	//console.log('STATE', await ev("location.href + ' chooser=' + !!document.querySelector('[data-testid=game-chooser]') + ' canvas=' + document.querySelectorAll('[data-testid=board-canvas]').length + ' keep=' + document.querySelector('[data-testid=play-keep]')?.hidden + ' confirm=' + !!document.querySelector('[data-testid=confirm-new]') + ' summary=' + !!document.querySelector('[data-testid=post-game]')"));
	await sleep(400);
	await clickSel('[data-testid=mode-hotseat]');
	if (await ev("!!document.querySelector('[data-testid=confirm-new]')"))
		await clickSel('[data-testid=confirm-new-ok]');
	await sleep(400);
	const before = JSON.parse(await idb('games')).length;
	await move('f2', 'f3');
	await move('e7', 'e5');
	await move('g2', 'g4');
	await move('d8', 'h4');
	await sleep(2500);
	const over = await ev("!!document.querySelector('[data-testid=post-game]')");
	let games = JSON.parse(await idb('games')).length;
	check(
		'game end shows summary and saves once',
		over === true && games === before + 1,
		'over=' + over + ' games ' + before + '->' + games
	);
	await nav('/progress');
	await nav('/');
	await sleep(800);
	await send('Page.reload', {}, s);
	await waitFor(canvasReady);
	await sleep(1500);
	games = JSON.parse(await idb('games')).length;
	check(
		'finished game not saved again after leaving and reload',
		games === before + 1,
		'games=' + games
	);
	{
		const act = await ev("localStorage.getItem('kid-chess-active-profile')");
		const rows = JSON.parse(await idb('ongoing')).filter(
			(o) => o.profileId === act && o.gameType === 'chess'
		);
		check('finished game cleared from saved ongoing', rows.length === 0, JSON.stringify(rows));
	}

	await sleep(300);
	if (await ev("!!document.querySelector('[data-testid=lock-screen]')")) {
		for (const d of ['1', '2', '3', '4']) {
			await clickSel('[data-testid=pin-' + d + ']');
			await sleep(200);
		}
		await sleep(800);
		await nav('/');
	}
	await sleep(300);
	// Perf measurement: only when the perf area asks for it (KC_NAV_PERF=1).
	for (const cpu of process.env.KC_NAV_PERF === '1' ? [4, 6] : []) {
		await send('Emulation.setCPUThrottlingRate', { rate: cpu }, s);
		await sleep(300);
		const limit = cpu === 4 ? 100 : 150;
		for (const p of ['/progress', '/profiles', '/settings']) {
			const selP = '.rail-item[href="' + p + '"], .rail-item[href^="' + p + '?"]';
			const selHome = '.rail-item[href="/"], .rail-item[href^="/?"]';
			for (const dir of ['to', 'back']) {
				const target = dir === 'to' ? p : '/';
				const sel = dir === 'to' ? selP : selHome;
				const readySel =
					target === '/'
						? '[data-testid=play-keep]:not([hidden]) [data-testid=board-canvas]'
						: target === '/progress'
							? '[data-testid=progress-page]'
							: target === '/settings'
								? '[data-testid=settings-nav]'
								: '[data-testid=profile-list]';
				if (dir === 'back') {
					await clickSel(selP);
					await sleep(400);
				}
				const times = [];
				for (let i = 0; i < 3; i++) {
					if (i > 0) {
						await clickSel(dir === 'to' ? selHome : selP);
						await sleep(400);
					}
					const t = await ev(
						(
							'new Promise((res) => {' +
							[
								'const a = document.querySelector(SEL);',
								'const t0 = performance.now();',
								'a.click();',
								'const tick = () => {',
								'  const e = document.querySelector(READY);',
								'  if (e && e.getBoundingClientRect().width > 0 && location.pathname === TARGET) requestAnimationFrame(() => res(Math.round(performance.now() - t0)));',
								'  else if (performance.now() - t0 > 5000) res(-1);',
								'  else requestAnimationFrame(tick);',
								'};',
								'requestAnimationFrame(tick);'
							].join('\n') +
							'})'
						)
							.replace('SEL', JSON.stringify(sel))
							.replace('READY', JSON.stringify(readySel))
							.replace('TARGET', JSON.stringify(target))
					);
					times.push(t);
					await sleep(400);
				}
				await clickSel(selHome);
				await sleep(400);
				const worst = Math.max(...times);
				check(
					'nav ' +
						cpu +
						'x ' +
						(dir === 'to' ? 'Play -> ' + p : p + ' -> Play') +
						': worst ' +
						worst +
						' ms <= ' +
						limit +
						' ms',
					worst >= 0 && worst <= limit,
					times.join(',')
				);
			}
		}
		await send('Emulation.setCPUThrottlingRate', { rate: 1 }, s);
	}
} catch (e) {
	check('script ran', false, String(e && e.stack).slice(0, 300));
} finally {
	try {
		process.kill(-chrome.pid);
	} catch {}
	srv.kill();
	await rm(profile, { recursive: true, force: true }).catch(() => {});
}
console.log(failed ? 'keep-game: FAIL' : 'keep-game: PASS');
process.exit(failed);
