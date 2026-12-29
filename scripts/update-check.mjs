#!/usr/bin/env node
// App updates apply only on startup, or when the user taps Update now.
// Usage (after a build): node scripts/update-check.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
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
let release = 'a';
const server = createServer(async (req, res) => {
	const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	let body;
	let type;
	try {
		body = await readFile(join('build', path));
		type = TYPES[path.split('.').pop()] ?? 'application/octet-stream';
	} catch {
		body = await readFile('build/index.html');
		type = 'text/html';
	}
	if (path === '/service-worker.js')
		body = Buffer.concat([body, Buffer.from('\n// release ' + release)]);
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

let failed = false;
const report = (name, ok, detail = '') => {
	console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : ' ' + detail));
	if (!ok) failed = true;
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

const swState = (tab) =>
	tab.ev(
		'navigator.serviceWorker.getRegistration().then(r => JSON.stringify({ active: r?.active?.state ?? null, waiting: r?.waiting?.state ?? null, script: r?.active?.scriptURL ?? null }))'
	);
const history = (tab) =>
	tab.ev("document.querySelector('[data-testid=move-history]')?.textContent ?? ''");

async function tap(tab, square) {
	const xy = await tab.ev(
		`(() => { const SQ = '${square}'; const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell; const f='abcdefgh'.indexOf(SQ[0]); const rank=+SQ.slice(1)-1; const x=(f+0.5)*cell; const y=(7-rank+0.5)*cell; return Math.round(r.left+x)+','+Math.round(r.top+y); })()`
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
		await sleep(300);
	}
	return false;
}

try {
	const tab = await openTab(browserContextId);
	await send('Page.navigate', { url: base + '/?game=chess&play=local&lang=vi' }, tab.sessionId);
	await waitFor(() => tab.ev('!!navigator.serviceWorker.controller'));
	await sleep(1000);
	report(
		'first install controls the page',
		(await tab.ev('!!navigator.serviceWorker.controller')) === true
	);

	await tap(tab, 'e2');
	await tap(tab, 'e4');
	const before = await history(tab);
	report('game started', before.includes('e4'), before.trim());
	await tab.ev('window.__samePage = 1');
	const loadsBefore = loads.get(tab.sessionId) ?? 0;

	release = 'b';
	await tab.ev('navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true)');
	const waiting = await waitFor(async () => JSON.parse(await swState(tab)).waiting === 'installed');
	await sleep(2500);
	report('second release waits', waiting, await swState(tab));
	report(
		'new version icon appears while the game continues',
		(await tab.ev("!!document.querySelector('[data-testid=update-icon]')")) === true
	);
	report(
		'no reload and moves stay while a new version waits',
		(await tab.ev('window.__samePage === 1')) === true &&
			(loads.get(tab.sessionId) ?? 0) === loadsBefore &&
			(await history(tab)).includes('e4')
	);
	report(
		'no update toast during the session',
		(await tab.ev("!document.querySelector('[data-testid=update-banner]')")) === true
	);

	// Later keeps the session.
	await tab.ev("document.querySelector('[data-testid=update-icon]')?.click()");
	await sleep(400);
	report(
		'popover opens',
		(await tab.ev("!!document.querySelector('[data-testid=update-popover]')")) === true
	);
	await tab.ev("document.querySelector('[data-testid=update-later]')?.click()");
	await sleep(300);
	report(
		'Later closes the popover and keeps the icon',
		(await tab.ev(
			"!document.querySelector('[data-testid=update-popover]') && !!document.querySelector('[data-testid=update-icon]')"
		)) === true
	);

	// Open again: startup applies the waiting version with one reload and a success toast.
	loads.set(tab.sessionId, 0);
	await send('Page.navigate', { url: base + '/?game=chess&play=local&lang=vi' }, tab.sessionId);
	const toast = await waitFor(
		() =>
			tab.ev("document.querySelector('[data-testid=update-banner]')?.dataset.phase === 'success'"),
		8000
	);
	await sleep(1500);
	const after = JSON.parse(await swState(tab));
	const reloads = loads.get(tab.sessionId) ?? 0;
	report('next open applies the waiting version', after.waiting === null, JSON.stringify(after));
	report('next open reloads exactly once', reloads === 2, 'navigations ' + reloads);
	report(
		'success toast after the startup update',
		(await tab.ev(
			"document.querySelector('[data-testid=update-banner]')?.dataset.phase === 'success'"
		)) === true
	);

	// Two tabs: a waiting version must not disturb the first tab.
	release = 'c';
	await tab.ev('window.__samePage = 2');
	await tab.ev('navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true)');
	await waitFor(async () => JSON.parse(await swState(tab)).waiting === 'installed');
	const tab2 = await openTab(browserContextId);
	await send('Page.navigate', { url: base + '/?game=chess&play=local&lang=vi' }, tab2.sessionId);
	await sleep(5000);
	report(
		'opening a second tab does not reload the first',
		(await tab.ev('window.__samePage === 2')) === true
	);
	report(
		'with two tabs the waiting version stays waiting',
		JSON.parse(await swState(tab)).waiting === 'installed',
		await swState(tab)
	);
	await send('Target.closeTarget', { targetId: tab2.targetId });

	// Update now updates once.
	await tab.ev('window.__samePage = 3');
	loads.set(tab.sessionId, 0);
	await tab.ev("document.querySelector('[data-testid=update-icon]')?.click()");
	await sleep(400);
	await tab.ev("document.querySelector('[data-testid=update-now]')?.click()");
	await sleep(5000);
	const nowState = JSON.parse(await swState(tab));
	report(
		'Update now applies the waiting version',
		nowState.waiting === null,
		JSON.stringify(nowState)
	);
	report(
		'Update now reloads once',
		(loads.get(tab.sessionId) ?? 0) === 1,
		'navigations ' + loads.get(tab.sessionId)
	);

	// Offline open with a waiting version.
	release = 'd';
	await tab.ev('navigator.serviceWorker.getRegistration().then(r => r.update()).then(() => true)');
	await waitFor(async () => JSON.parse(await swState(tab)).waiting === 'installed');
	await send('Network.enable', {}, tab.sessionId);
	await send(
		'Network.emulateNetworkConditions',
		{ offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 },
		tab.sessionId
	);
	await send('Page.navigate', { url: base + '/?game=chess&play=local&lang=vi' }, tab.sessionId);
	const usable = await waitFor(
		() => tab.ev("!!document.querySelector('[data-testid=board-host]')"),
		12000
	);
	report('offline open with a waiting version works', usable === true);
} catch (err) {
	report('update check ran', false, String(err));
} finally {
	ws.close();
	chrome.kill();
	await new Promise((r) => chrome.once('exit', r));
	server.closeAllConnections();
	server.close();
	await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
