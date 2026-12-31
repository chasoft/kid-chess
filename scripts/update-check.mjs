#!/usr/bin/env node
// App updates: the new worker activates in the background; a stored pointer picks the version shown.
// Usage (after a build): node scripts/update-check.mjs
// KC_LIVE_BUILD=<dir> adds the transition test from the live build (e7d34e6).
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { cp, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = {
	html: 'text/html',
	js: 'text/javascript',
	css: 'text/css',
	json: 'application/json',
	svg: 'image/svg+xml',
	png: 'image/png',
	webp: 'image/webp',
	wasm: 'application/wasm'
};

// Each release is the build with its version string replaced, so every release has its own cache.
const work = await mkdtemp(join(tmpdir(), 'kc-update-builds-'));
const baseVersion = JSON.parse(await readFile('build/version.json', 'utf8')).version;
async function makeRelease(name, n) {
	const dir = join(work, name);
	await cp('build', dir, { recursive: true });
	const v = baseVersion.replace(/-\d\d:\d\d$/, '-' + String(n).padStart(2, '0') + ':59');
	for (const f of await readdir(dir, { recursive: true })) {
		if (!/\.(html|js|json)$/.test(f)) continue;
		const p = join(dir, f);
		const s = await readFile(p, 'utf8');
		if (s.includes(baseVersion)) await writeFile(p, s.split(baseVersion).join(v));
	}
	return { dir, version: v };
}
const releases = {};
for (const [i, name] of ['a', 'b', 'c', 'd', 'e'].entries())
	releases[name] = await makeRelease(name, 50 - i);
let current = releases.a.dir;
let slowMs = 0;

const server = createServer(async (req, res) => {
	const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	if (slowMs && path.startsWith('/_app/')) await sleep(slowMs);
	let body;
	let type;
	try {
		body = await readFile(join(current, path));
		type = TYPES[path.split('.').pop()] ?? 'application/octet-stream';
	} catch {
		body = await readFile(join(current, 'index.html'));
		type = 'text/html';
	}
	res.writeHead(200, {
		'Content-Type': type,
		'Cross-Origin-Opener-Policy': 'same-origin',
		'Cross-Origin-Embedder-Policy': 'require-corp',
		'Cache-Control': 'no-store'
	});
	res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;

const profile = await mkdtemp(join(tmpdir(), 'kc-update-'));
const chrome = spawn(
	process.env.CHROME ?? 'google-chrome',
	[
		'--headless=new',
		'--no-sandbox',
		'--remote-debugging-port=0',
		'--user-data-dir=' + profile,
		'about:blank'
	],
	{ stdio: ['ignore', 'ignore', 'pipe'] }
);
const wsUrl = await new Promise((resolve) => {
	let log = '';
	chrome.stderr.on('data', (d) => {
		const m = (log += d).match(/ws:\/\/\S+/);
		if (m) resolve(m[0]);
	});
});
const ws = new WebSocket(wsUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0;
const pending = new Map();
const loads = new Map();
ws.addEventListener('message', (ev) => {
	const m = JSON.parse(ev.data);
	if (m.id) pending.get(m.id)?.(m.result ?? m.error);
	if (m.method === 'Page.frameNavigated' && !m.params.frame.parentId)
		loads.set(m.sessionId, (loads.get(m.sessionId) ?? 0) + 1);
});
const send = (method, params = {}, sessionId) =>
	new Promise((resolve) => {
		pending.set(++id, resolve);
		ws.send(JSON.stringify({ id, method, params, sessionId }));
	});

let passed = 0;
let failed = 0;
const report = (name, ok, detail = '') => {
	console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : ' ' + detail));
	if (ok) passed++;
	else failed++;
};

async function openTab(context) {
	const { targetId } = await send('Target.createTarget', {
		url: 'about:blank',
		...(context ? { browserContextId: context } : {})
	});
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	await send('Page.enable', {}, sessionId);
	const ev = async (expression) =>
		(
			await send(
				'Runtime.evaluate',
				{ expression, awaitPromise: true, returnByValue: true },
				sessionId
			)
		).result?.value;
	return { sessionId, targetId, ev };
}
const { browserContextId } = await send('Target.createBrowserContext');

const pageVersion = (tab) =>
	tab.ev(
		"(() => { for (const k of Object.keys(globalThis)) if (k.startsWith('__sveltekit_')) return globalThis[k].version; return null; })()"
	);
const cachesNow = (tab) =>
	tab.ev(
		'caches.keys().then(k => JSON.stringify(k.filter(x => x.startsWith("kid-chess-")).sort()))'
	);
const pointer = (tab) =>
	tab.ev(
		"caches.open('kid-chess-meta').then(c => c.match('/__kid-chess-version')).then(r => r ? r.text() : null)"
	);
const swState = (tab) =>
	tab.ev(
		'navigator.serviceWorker.getRegistration().then(r => JSON.stringify({ active: r?.active?.state ?? null, waiting: r?.waiting?.state ?? null, installing: r?.installing?.state ?? null }))'
	);
const history = (tab) =>
	tab.ev("document.querySelector('[data-testid=move-history]')?.textContent ?? ''");
const has = (tab, sel) => tab.ev('!!document.querySelector(' + JSON.stringify(sel) + ')');
const click = (tab, sel) => tab.ev('document.querySelector(' + JSON.stringify(sel) + ')?.click()');
const PLAY = '/?game=chess&play=local&lang=vi';

async function tap(tab, square) {
	const xy = await tab.ev(
		"(() => { const SQ = '" +
			square +
			"'; const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell; const f='abcdefgh'.indexOf(SQ[0]); const rank=+SQ.slice(1)-1; const x=(f+0.5)*cell; const y=(7-rank+0.5)*cell; return Math.round(r.left+x)+','+Math.round(r.top+y); })()"
	);
	const [x, y] = xy.split(',').map(Number);
	for (const type of ['mousePressed', 'mouseReleased'])
		await send(
			'Input.dispatchMouseEvent',
			{ type, x, y, button: 'left', clickCount: 1 },
			tab.sessionId
		);
	await sleep(400);
}

async function waitFor(fn, ms = 15000) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await fn()) return true;
		await sleep(150);
	}
	return false;
}

/** Deploy a release and wait until its worker is active and the update icon shows. */
const workerVersion = (tab) =>
	tab.ev(
		"new Promise(res => { const c = navigator.serviceWorker.controller; if (!c) return res(null); const ch = new MessageChannel(); ch.port1.onmessage = e => res(e.data.worker); c.postMessage({ type: 'state' }, [ch.port2]); setTimeout(() => res(null), 2000); })"
	);

/** Deploy a release and wait until its worker is the active one and the update icon shows. */
async function deploy(tab, name) {
	current = releases[name].dir;
	await tab.ev('navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true)');
	const active = await waitFor(async () => (await workerVersion(tab)) === releases[name].version);
	return active && (await waitFor(async () => has(tab, '[data-testid=update-icon]')));
}

async function open(tab, path = PLAY) {
	await send('Page.navigate', { url: base + path }, tab.sessionId);
	await waitFor(() =>
		tab.ev("!!document.querySelector('[data-testid=board-host], [data-testid=library-page], main')")
	);
	await sleep(800);
}

try {
	const tab = await openTab(browserContextId);
	await open(tab);
	await waitFor(() => tab.ev('!!navigator.serviceWorker.controller'));
	await sleep(1000);
	report(
		'first install controls the page',
		(await tab.ev('!!navigator.serviceWorker.controller')) === true
	);
	report(
		'first install sets the pointer',
		(await pointer(tab)) === releases.a.version,
		String(await pointer(tab))
	);

	await tap(tab, 'e2');
	await tap(tab, 'e4');
	report('game started', (await history(tab)).includes('e4'));
	await tab.ev('window.__samePage = 1');
	let loadsBefore = loads.get(tab.sessionId) ?? 0;

	// New release: activates in the background, page keeps running the old version.
	const iconShown = await deploy(tab, 'b');
	await sleep(1000);
	report('new version active in background shows the icon', iconShown, await swState(tab));
	report('pointer still names the old version', (await pointer(tab)) === releases.a.version);
	report(
		'no reload and moves stay while a new version is ready',
		(await tab.ev('window.__samePage === 1')) === true &&
			(loads.get(tab.sessionId) ?? 0) === loadsBefore &&
			(await history(tab)).includes('e4')
	);
	await click(tab, '[data-testid=update-icon]');
	await sleep(300);
	report('popover opens', await has(tab, '[data-testid=update-popover]'));
	const popText = await tab.ev(
		"(() => { const cur = document.querySelector('[data-testid=update-current]'); const next = document.querySelector('[data-testid=update-next]'); return (cur?.textContent ?? '').replace(/\\s+/g, '') + '|' + (cur?.title ?? '') + '|' + (next?.textContent ?? '').trim() + '|' + (next?.title ?? ''); })()"
	);
	report(
		'popover names the new version',
		popText.split('|')[1] === releases.a.version &&
			popText.split('|')[3] === releases.b.version &&
			popText.split('|')[0].includes(releases.a.version),
		popText.replace(/\s+/g, ' ')
	);
	await click(tab, '[data-testid=update-later]');
	await sleep(300);
	report(
		'Later closes the popover and keeps the icon',
		!(await has(tab, '[data-testid=update-popover]')) &&
			(await has(tab, '[data-testid=update-icon]'))
	);

	await send(
		'Page.addScriptToEvaluateOnNewDocument',
		{
			source:
				"(() => { const seen = () => { const l = document.getElementById('boot-loader'); return !!l && /cập nhật lên bản|Updating to version/.test(l.innerText); }; const tick = () => { if (seen() && sessionStorage.getItem('kc-upd-start') === null) sessionStorage.setItem('kc-upd-start', String(performance.now())); if (document.getElementById('boot-loader')) requestAnimationFrame(tick); }; requestAnimationFrame(tick); addEventListener('pagehide', () => { const st = sessionStorage.getItem('kc-upd-start'); if (st !== null && seen()) sessionStorage.setItem('kc-upd-ms', String(Math.round(performance.now() - Number(st)))); }); })()"
		},
		tab.sessionId
	);
	await tab.ev("sessionStorage.removeItem('kc-upd-start')");
	// Reload in auto mode: startup switches and reloads once.
	loads.set(tab.sessionId, 0);
	const t0 = Date.now();
	await send('Page.navigate', { url: base + PLAY }, tab.sessionId);
	const toast = await waitFor(
		() => tab.ev("!!document.querySelector('[data-testid=update-celebration][open]')"),
		10000
	);
	await sleep(1200);
	report(
		'startup update switches to the new version',
		(await pageVersion(tab)) === releases.b.version,
		String(await pageVersion(tab))
	);
	report(
		'startup update reloads exactly once',
		(loads.get(tab.sessionId) ?? 0) === 2,
		'navigations ' + loads.get(tab.sessionId)
	);
	report('success toast after the startup update', toast === true);
	console.log('INFO startup update open-to-toast ms ' + (Date.now() - t0));
	console.log(
		'INFO startup update label visible ms at 1x CPU: ' +
			(await tab.ev("sessionStorage.getItem('kc-upd-ms')"))
	);
	// The worker drops the old cache once the reloaded page reports its version, a moment after load.
	const oldGone = await waitFor(
		async () => !(await cachesNow(tab)).includes('kid-chess-' + releases.a.version),
		5000
	);
	report('old cache removed after the clean open', oldGone, await cachesNow(tab));

	// Second tab mid-game while the first updates.
	const tab2 = await openTab(browserContextId);
	await open(tab2);
	await click(tab2, '[data-testid=new-game]');
	await sleep(300);
	await click(tab2, '[data-testid=confirm-new-ok]');
	await sleep(500);
	await tap(tab2, 'd2');
	await tap(tab2, 'd4');
	await tab2.ev('window.__samePage = 2');
	const tab2Moves = (await history(tab2)).trim();
	report('second tab game started', tab2Moves.includes('d4'), tab2Moves);
	const icon2 = await deploy(tab, 'c');
	report('third release shows the icon', icon2);
	loads.set(tab.sessionId, 0);
	await click(tab, '[data-testid=update-icon]');
	await sleep(300);
	const tUp = Date.now();
	await click(tab, '[data-testid=update-now]');
	const upDone = await waitFor(
		async () =>
			(await pageVersion(tab)) === releases.c.version &&
			(await has(tab, '[data-testid=board-host]')),
		10000
	);
	console.log('INFO Update now click-to-new-version ms ' + (Date.now() - tUp));
	await sleep(800);
	report('Update now switches the first tab', upDone === true, String(await pageVersion(tab)));
	report(
		'Update now reloads once',
		(loads.get(tab.sessionId) ?? 0) === 1,
		'navigations ' + loads.get(tab.sessionId)
	);
	report(
		'second tab keeps its game and does not reload',
		(await tab2.ev('window.__samePage === 2')) === true &&
			(await history(tab2)).trim() === tab2Moves &&
			(await pageVersion(tab2)) === releases.b.version
	);
	await click(tab2, '.rail-item[href^="/library"], .tab[href^="/library"]');
	const lib = await waitFor(() => has(tab2, '[data-testid=library-page]'), 8000);
	await click(tab2, '.rail-item[href^="/settings"], .tab[href^="/settings"]');
	const set = await waitFor(() => has(tab2, '[data-testid=settings-tab-general]'), 8000);
	await click(
		tab2,
		'.rail-item[href="/"], .rail-item[href^="/?"], .tab[href="/"], .tab[href^="/?"]'
	);
	await waitFor(() => has(tab2, '[data-testid=board-host]'), 8000);
	await sleep(500);
	report(
		'second tab lazy-opens Library and Settings on the old version',
		lib && set,
		lib + ' ' + set
	);
	report(
		'second tab game still there after visiting other pages',
		(await history(tab2)).trim() === tab2Moves,
		(await history(tab2)).trim()
	);
	report(
		'old cache kept while the second tab runs it',
		(await cachesNow(tab)).includes('kid-chess-' + releases.b.version),
		await cachesNow(tab)
	);
	await send('Target.closeTarget', { targetId: tab2.targetId });

	// Manual mode.
	await open(tab, PLAY + '&updates=press');
	await tab.ev("localStorage.setItem('kid-chess-updates', 'press')");
	await open(tab, PLAY);
	report(
		'manual mode setting stored',
		(await tab.ev("localStorage.getItem('kid-chess-updates')")) === 'press'
	);
	const iconD = await deploy(tab, 'd');
	report('manual mode: new release shows the icon', iconD);
	for (const n of [1, 2]) {
		loads.set(tab.sessionId, 0);
		await open(tab, PLAY);
		report(
			'manual mode open ' + n + ' keeps the old version',
			(await pageVersion(tab)) === releases.c.version && (loads.get(tab.sessionId) ?? 0) === 1,
			(await pageVersion(tab)) + ' navigations ' + loads.get(tab.sessionId)
		);
	}
	await deploy(tab, 'e');
	await sleep(1500);
	await open(tab, PLAY);
	report(
		'manual mode survives a second newer deploy',
		(await pageVersion(tab)) === releases.c.version,
		String(await pageVersion(tab))
	);
	const ck = JSON.parse(await cachesNow(tab));
	report(
		'only chosen and newest caches kept',
		ck.includes('kid-chess-' + releases.c.version) &&
			ck.includes('kid-chess-' + releases.e.version) &&
			!ck.includes('kid-chess-' + releases.d.version),
		JSON.stringify(ck)
	);
	await send('Network.enable', {}, tab.sessionId);
	await send(
		'Network.emulateNetworkConditions',
		{ offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 },
		tab.sessionId
	);
	await open(tab, PLAY);
	report(
		'offline reload stays on the old version and works',
		(await pageVersion(tab)) === releases.c.version && (await has(tab, '[data-testid=board-host]')),
		String(await pageVersion(tab))
	);
	await click(tab, '.rail-item[href^="/library"], .tab[href^="/library"]');
	report(
		'offline old version lazy-opens Library',
		await waitFor(() => has(tab, '[data-testid=library-page]'), 8000)
	);
	await send(
		'Network.emulateNetworkConditions',
		{ offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
		tab.sessionId
	);
	await open(tab, PLAY);

	// Update now pressed right after load, 20 times.
	const times = [];
	for (let i = 0; i < 20; i++) {
		const name = 'r' + i;
		releases[name] = await makeRelease(name, 20 + i);
		await deploy(tab, name);
		await send('Page.navigate', { url: base + PLAY }, tab.sessionId);
		await waitFor(() => has(tab, '[data-testid=update-icon]'), 10000);
		const before = await pageVersion(tab);
		const t = Date.now();
		await click(tab, '[data-testid=update-icon]');
		await waitFor(() => has(tab, '[data-testid=update-now]'), 3000);
		await click(tab, '[data-testid=update-now]');
		const ok = await waitFor(
			async () =>
				(await pageVersion(tab)) === releases[name].version &&
				(await has(tab, '[data-testid=board-host]')) &&
				!(await has(tab, '#boot-loader')),
			40000
		);
		times.push(ok ? Date.now() - t : -1);
		if (before === releases[name].version) times[times.length - 1] = -2;
	}
	console.log('INFO update right after load, click-to-new-version ms: ' + times.join(','));
	const good = times.filter((x) => x >= 0);
	report('20 updates right after load all succeed', good.length === 20, times.join(','));
	report(
		'no slow update (max < 5000 ms)',
		good.length === 20 && Math.max(...good) < 5000,
		'max ' + Math.max(...times)
	);

	// Page load while a new version is still installing.
	{
		await tab.ev("localStorage.setItem('kid-chess-updates', 'press')");
		const beforeV = await pageVersion(tab);
		releases.slow = await makeRelease('slow', 40);
		current = releases.slow.dir;
		slowMs = 120;
		await tab.ev(
			'navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true)'
		);
		await sleep(500);
		const installing = await tab.ev(
			'navigator.serviceWorker.getRegistration().then(r => !!r.installing)'
		);
		await send('Page.navigate', { url: base + PLAY }, tab.sessionId);
		await sleep(300);
		const installingAtLoad = await tab.ev(
			'navigator.serviceWorker.getRegistration().then(r => !!r.installing)'
		);
		slowMs = 0;
		const active = await waitFor(
			async () => (await workerVersion(tab)) === releases.slow.version,
			30000
		);
		await sleep(1000);
		report(
			'page loaded while the new version was installing',
			(installing || installingAtLoad) === true,
			installing + ' ' + installingAtLoad
		);
		report(
			'new cache kept when a page loads during install',
			active && (await cachesNow(tab)).includes('kid-chess-' + releases.slow.version),
			await cachesNow(tab)
		);
		const iconOk = await waitFor(() => has(tab, '[data-testid=update-icon]'), 8000);
		await click(tab, '[data-testid=update-icon]');
		await sleep(300);
		await click(tab, '[data-testid=update-now]');
		const done = await waitFor(
			async () =>
				(await pageVersion(tab)) === releases.slow.version &&
				(await has(tab, '[data-testid=board-host]')),
			10000
		);
		report(
			'Update now works after a load during install',
			iconOk && done,
			beforeV + ' -> ' + (await pageVersion(tab))
		);
		await tab.ev("localStorage.removeItem('kid-chess-updates')");
	}

	// Startup update label time at 6x CPU.
	{
		await tab.ev("localStorage.setItem('kid-chess-updates', 'open')");
		releases.six = await makeRelease('six', 42);
		await deploy(tab, 'six');
		await send('Emulation.setCPUThrottlingRate', { rate: 6 }, tab.sessionId);
		await tab.ev(
			"sessionStorage.removeItem('kc-upd-start'); sessionStorage.removeItem('kc-upd-ms')"
		);
		await send('Page.navigate', { url: base + PLAY }, tab.sessionId);
		await waitFor(
			async () =>
				(await pageVersion(tab)) === releases.six.version &&
				(await has(tab, '[data-testid=board-host]')),
			30000
		);
		await sleep(1500);
		console.log(
			'INFO startup update label visible ms at 6x CPU: ' +
				(await tab.ev("sessionStorage.getItem('kc-upd-ms')")) +
				', version ' +
				(await pageVersion(tab))
		);
		await send('Emulation.setCPUThrottlingRate', { rate: 1 }, tab.sessionId);
		await tab.ev("localStorage.removeItem('kid-chess-updates')");
	}

	// Library cache survives cleanup.
	await tab.ev(
		"caches.open('kid-chess-library').then(c => c.put('/books/x.pgn', new Response('x'))).then(() => true)"
	);
	releases.lib = await makeRelease('lib', 41);
	await deploy(tab, 'lib');
	await open(tab);
	await sleep(1000);
	report(
		'library cache kept',
		(await tab.ev("caches.has('kid-chess-library')")) === true,
		await cachesNow(tab)
	);

	// Transition from the live build (e7d34e6).
	if (process.env.KC_LIVE_BUILD) {
		const ctx = (await send('Target.createBrowserContext')).browserContextId;
		const old = await openTab(ctx);
		current = process.env.KC_LIVE_BUILD;
		await open(old);
		await waitFor(() => old.ev('!!navigator.serviceWorker.controller'));
		await sleep(1500);
		await click(old, '[data-testid=new-game]');
		await sleep(300);
		await click(old, '[data-testid=confirm-new-ok]');
		await sleep(400);
		await tap(old, 'e2');
		await tap(old, 'e4');
		const oldMoves = (await history(old)).trim();
		await old.ev('window.__samePage = 7');
		report('live build: game started', oldMoves.includes('e4'), oldMoves);
		const liveV = await pageVersion(old);
		current = releases.a.dir;
		await old.ev(
			'navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true)'
		);
		await sleep(6000);
		report(
			'live build: old page keeps playing when the new worker arrives',
			(await old.ev('window.__samePage === 7')) === true && (await history(old)).includes('e4'),
			(await history(old)).trim()
		);
		await tap(old, 'e7');
		await tap(old, 'e5');
		report(
			'live build: old page can still move',
			(await history(old)).includes('e5'),
			(await history(old)).trim()
		);
		const kept = (await history(old)).trim();
		await click(old, '.rail-item[href^="/library"], .tab[href^="/library"]');
		const l1 = await waitFor(() => has(old, '[data-testid=library-page]'), 8000);
		await click(old, '.rail-item[href^="/settings"], .tab[href^="/settings"]');
		const s1 = await waitFor(() => has(old, '[data-testid=settings-tab-general]'), 8000);
		await click(
			old,
			'.rail-item[href="/"], .rail-item[href^="/?"], .tab[href="/"], .tab[href^="/?"]'
		);
		await waitFor(() => has(old, '[data-testid=board-host]'), 8000);
		await sleep(500);
		report(
			'live build: old page lazy-opens Library, Settings and Play',
			l1 && s1 && (await has(old, '[data-testid=board-host]')),
			l1 + ' ' + s1
		);
		report(
			'live build: game kept after visiting other pages',
			(await history(old)).trim() === kept,
			(await history(old)).trim()
		);
		const tN = Date.now();
		let opens = 0;
		let nextV = await pageVersion(old);
		let blank = false;
		while (opens < 2 && nextV !== releases.a.version) {
			opens++;
			loads.set(old.sessionId, 0);
			await open(old);
			nextV = await pageVersion(old);
			if ((await has(old, '#boot-loader')) || !(await has(old, '[data-testid=board-host]')))
				blank = true;
		}
		// Not there after 2 opens: give activation up to 60 s, then open once more.
		if (nextV !== releases.a.version) {
			await waitFor(async () => (await workerVersion(old)) === releases.a.version, 60000);
			opens++;
			await open(old);
			nextV = await pageVersion(old);
			if ((await has(old, '#boot-loader')) || !(await has(old, '[data-testid=board-host]')))
				blank = true;
		}
		console.log(
			'INFO live transition: reached new version after ' +
				opens +
				' opens, ' +
				(Date.now() - tN) +
				' ms, ' +
				liveV +
				' -> ' +
				nextV
		);
		report(
			'live build: lands on the new version within 2 opens (or 60 s plus one open)',
			nextV === releases.a.version,
			liveV + ' -> ' + nextV
		);
		report('live build: no blank page or endless loading', !blank);
		report(
			'live build: game kept on the new version',
			(await history(old)).includes('e5'),
			(await history(old)).trim()
		);
	}
} catch (err) {
	report('update check ran', false, String(err));
} finally {
	ws.close();
	chrome.kill();
	await new Promise((r) => chrome.once('exit', r));
	server.closeAllConnections();
	server.close();
	await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
console.log('update summary: ' + passed + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
