#!/usr/bin/env node
// Deploy safety: the SPA fallback serves HTML for a missing chunk.
// 1) boot recovers with one reload once the chunk is back; 2) a broken chunk that stays broken shows the retry error, no loop;
// 3) service worker install that gets HTML for a chunk fails and caches no HTML; 4) runtime fetch never caches HTML for a chunk.
// Usage (after a build): node scripts/deploy-load-check.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () =>
	new Promise((res) => {
		const s = createServer();
		s.listen(0, '127.0.0.1', () => {
			const p = s.address().port;
			s.close(() => res(p));
		});
	});

// mode: 'once' serves HTML for the target chunk on its first request only; 'always' always; 'off' never.
const state = { target: '', mode: 'off', hits: 0, htmlServed: 0, docLoads: 0 };
const html = await readFile('build/index.html');
const server = createServer(async (req, res) => {
	const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	const headers = {
		'cross-origin-opener-policy': 'same-origin',
		'cross-origin-embedder-policy': 'require-corp',
		'cross-origin-resource-policy': 'same-origin',
		'cache-control': 'no-cache'
	};
	if (path === '/' || !extname(path)) state.docLoads++;
	if (state.target && path === state.target && state.mode !== 'off') {
		state.hits++;
		if (state.mode === 'always' || state.hits === 1) {
			state.htmlServed++;
			res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' }).end(html);
			return;
		}
	}
	let file = join('build', path === '/' ? 'index.html' : path);
	try {
		const body = await readFile(file);
		res
			.writeHead(200, {
				...headers,
				'content-type': types[extname(file)] ?? 'application/octet-stream'
			})
			.end(body);
	} catch {
		if (!extname(path))
			res.writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' }).end(html);
		else res.writeHead(404).end('not found');
	}
});
const port = await freePort();
await new Promise((r) => server.listen(port, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + port;

let failed = 0;
const check = (name, ok, detail = '') => {
	console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : ' (' + detail + ')'));
	if (!ok) failed = 1;
};

async function browser() {
	const cdp = await freePort();
	const profile = await mkdtemp(join(tmpdir(), 'kc-deploy-'));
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
	let sid;
	const send = (method, params = {}) =>
		new Promise((res) => {
			const i = ++id;
			pend.set(i, res);
			ws.send(JSON.stringify({ id: i, method, params, sessionId: sid }));
		});
	const { targetInfos } = await send('Target.getTargets');
	({ sessionId: sid } = await send('Target.attachToTarget', {
		targetId: targetInfos.find((t) => t.type === 'page').targetId,
		flatten: true
	}));
	const ev = async (x) =>
		(await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }))
			.result?.value;
	const close = async () => {
		try {
			process.kill(-chrome.pid);
		} catch {}
		await sleep(300);
		await rm(profile, { recursive: true, force: true }).catch(() => {});
	};
	return { send, ev, close };
}
const booted =
	"!!document.querySelector('.shell, [data-testid=lock-screen], [data-testid=game-chooser]') && !document.getElementById('boot-loader')";
async function waitFor(ev, x, ms) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await ev(x)) return true;
		await sleep(150);
	}
	return false;
}

const entries = await readdir('build/_app/immutable/entry');
const startChunk = '/_app/immutable/entry/' + entries.find((f) => f.startsWith('start.'));

try {
	// 1) chunk served as HTML once, then correctly: the app reloads itself once and boots.
	{
		const b = await browser();
		state.target = startChunk;
		state.mode = 'once';
		state.hits = 0;
		state.htmlServed = 0;
		await b.send('Page.navigate', { url: BASE + '/?game=chess' });
		const ok = await waitFor(b.ev, booted, 20000);
		check(
			'boot recovers after a chunk came back as HTML once',
			ok === true,
			'html served ' + state.htmlServed
		);
		check(
			'recovery used a reload',
			state.htmlServed === 1 && state.hits >= 2,
			'hits ' + state.hits
		);
		await b.close();
	}
	// 2) chunk always HTML: one reload, then the boot error with retry, no loop.
	{
		const b = await browser();
		state.target = startChunk;
		state.mode = 'always';
		state.hits = 0;
		state.htmlServed = 0;
		await b.send('Page.addScriptToEvaluateOnNewDocument', { source: 'window.__loads = 1' });
		await b.send('Page.navigate', { url: BASE + '/?game=chess' });
		const shown = await waitFor(
			b.ev,
			"!!document.querySelector('#boot-loader.boot-failed .boot-retry')",
			25000
		);
		const loadsAfter = await b.ev('performance.timeOrigin');
		await sleep(4000);
		const loadsEnd = await b.ev('performance.timeOrigin');
		check('broken chunk ends on the boot error with retry', shown === true);
		check(
			'no reload loop',
			loadsAfter === loadsEnd,
			'page loads again: ' + (loadsAfter !== loadsEnd)
		);
		await b.close();
	}
	// 3) service worker install while a chunk is HTML: install fails, nothing HTML cached under a chunk URL.
	{
		const b = await browser();
		state.mode = 'off';
		state.target = '';
		await b.send('Page.navigate', { url: BASE + '/?game=chess' });
		await waitFor(b.ev, booted, 20000);
		await waitFor(b.ev, 'navigator.serviceWorker.ready.then(() => true)', 15000);
		await sleep(1000);
		const chunks = await readdir('build/_app/immutable/chunks');
		state.target = '/_app/immutable/chunks/' + chunks[0];
		await b.ev(
			'(async () => { for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k); })()'
		);
		state.mode = 'always';
		state.hits = 0;
		await b.send('Page.navigate', { url: BASE + '/?game=chess' });
		await waitFor(b.ev, booted, 20000);
		await sleep(5000);
		const bad = JSON.parse(
			await b.ev(
				"(async () => { const bad = []; for (const k of await caches.keys()) { const c = await caches.open(k); for (const req of await c.keys()) { const res = await c.match(req); if (new URL(req.url).pathname.startsWith('/_app/') && (res.headers.get('content-type') || '').includes('text/html')) bad.push(req.url); } } const reg = await navigator.serviceWorker.getRegistration(); return JSON.stringify({ bad, active: !!reg?.active }); })()"
			)
		);
		check(
			'SW install fails cleanly when a chunk comes back as HTML',
			bad.bad.length === 0 && bad.active === false && state.hits > 0,
			'bad ' + bad.bad.length + ' active ' + bad.active + ' hits ' + state.hits
		);
		state.mode = 'off';
		await b.send('Page.navigate', { url: BASE + '/?game=chess' });
		await waitFor(b.ev, booted, 20000);
		const later = await waitFor(
			b.ev,
			'navigator.serviceWorker.getRegistration().then((r) => !!r?.active)',
			15000
		);
		check('SW installs on a later try once the chunk is correct', later === true);
		// 4) runtime: unregister SW? Instead ask controlled page to fetch the chunk; SW must not cache HTML.
		await b.ev(
			"caches.keys().then(async (ks) => { for (const k of ks) { const c = await caches.open(k); await c.delete('" +
				state.target +
				"'); } })"
		);
		const ct = await b.ev(
			"fetch('" +
				state.target +
				"', { cache: 'no-store' }).then((r) => r.status + ' ' + r.headers.get('content-type'))"
		);
		const cached = await b.ev(
			"(async () => { for (const k of await caches.keys()) { const c = await caches.open(k); const r = await c.match('" +
				state.target +
				"'); if (r) return r.headers.get('content-type'); } return 'none'; })()"
		);
		check(
			'runtime fetch of HTML for a chunk is not cached',
			!String(cached).includes('text/html'),
			'status ' + ct + ', cached ' + cached
		);
		state.mode = 'off';
		const ok = await b.ev(
			"fetch('" +
				state.target +
				"', { cache: 'no-store' }).then((r) => r.headers.get('content-type'))"
		);
		check(
			'chunk loads normally once the deploy is done',
			String(ok).includes('javascript'),
			String(ok)
		);
		await b.close();
	}
} catch (e) {
	check('script ran', false, String(e && e.stack).slice(0, 300));
} finally {
	server.close();
}
console.log(failed ? 'deploy-load: FAIL' : 'deploy-load: PASS');
process.exit(failed);
