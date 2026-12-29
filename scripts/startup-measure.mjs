#!/usr/bin/env node
// Startup timing for the production build (build/) under throttled network and CPU.
// Usage: node scripts/startup-measure.mjs [label]   -> prints one JSON line per scenario.
// Safe to re-run; serves build/ itself on free ports and uses a fresh Chrome profile.
import { spawn } from 'node:child_process';
import { createServer, request as httpRequest } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const label = process.argv[2] ?? 'run';
// Main numbers use the real GPU; KC_GL=none keeps the no-WebGL (Pixi canvas renderer) slow-computer run.
const GL =
	process.env.KC_GL === 'none'
		? ['--disable-gpu']
		: ['--use-angle=gl', '--enable-gpu', '--ignore-gpu-blocklist'];
// Lighthouse mobile defaults: 150 ms RTT, 1.6 Mbit/s down, 750 Kbit/s up, CPU 4x slower.
const NET = {
	latency: 150,
	downloadThroughput: (1.6 * 1024 * 1024) / 8,
	uploadThroughput: (750 * 1024) / 8
};
const CPU = Number(process.env.KC_CPU || 4);
const SLOW = process.env.KC_NET !== 'none';
const STALL_WAIT_MS = 8000;

const freePort = () =>
	new Promise((res) => {
		const s = createServer();
		s.listen(0, '127.0.0.1', () => {
			const p = s.address().port;
			s.close(() => res(p));
		});
	});

const [staticPort, proxyPort, cdpPort] = [await freePort(), await freePort(), await freePort()];
const staticServer = spawn(
	process.execPath,
	['scripts/serve-static.mjs', 'build', String(staticPort)],
	{ stdio: 'ignore' }
);

// Proxy in front of the static server; "stall" holds page navigations open forever.
let stall = false;
const proxy = createServer((req, res) => {
	if (stall && req.headers['sec-fetch-mode'] === 'navigate') return;
	if (process.env.KC_LOG)
		console.error(
			'REQ',
			req.headers['sec-fetch-dest'],
			req.headers['sec-fetch-mode'],
			req.url,
			'stall=' + stall
		);
	const up = httpRequest(
		{
			host: '127.0.0.1',
			port: staticPort,
			path: req.url,
			method: req.method,
			headers: req.headers
		},
		(r) => {
			res.writeHead(r.statusCode ?? 502, r.headers);
			r.pipe(res);
		}
	);
	up.on('error', () => res.writeHead(502).end());
	req.pipe(up);
}).listen(proxyPort, '127.0.0.1');
const BASE = 'http://127.0.0.1:' + proxyPort;

const profile = await mkdtemp(join(tmpdir(), 'kc-startup-'));
const chrome = spawn(
	'google-chrome',
	[
		'--headless=new',
		'--no-sandbox',
		...GL,
		'--no-first-run',
		'--remote-debugging-port=' + cdpPort,
		'--user-data-dir=' + profile,
		'about:blank'
	],
	{ stdio: 'ignore', detached: true }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function browserWs() {
	for (let i = 0; i < 100; i++) {
		try {
			const j = await (await fetch('http://127.0.0.1:' + cdpPort + '/json/version')).json();
			return j.webSocketDebuggerUrl;
		} catch {
			await sleep(100);
		}
	}
	throw new Error('chrome did not start');
}

const ws = new WebSocket(await browserWs());
await new Promise((r) => ws.addEventListener('open', r));
let nextId = 1;
const pending = new Map();
const events = [];
ws.addEventListener('message', (ev) => {
	const m = JSON.parse(ev.data);
	if (m.id && pending.has(m.id)) {
		const p = pending.get(m.id);
		pending.delete(m.id);
		if (m.error) p.reject(new Error(m.error.message));
		else p.resolve(m.result);
	} else events.push(m);
});
function send(method, params = {}, sessionId, timeoutMs = 15000) {
	const id = nextId++;
	ws.send(JSON.stringify({ id, method, params, sessionId }));
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			pending.delete(id);
			reject(new Error(method + ' timed out'));
		}, timeoutMs);
		pending.set(id, {
			resolve: (v) => (clearTimeout(timer), resolve(v)),
			reject: (e) => (clearTimeout(timer), reject(e))
		});
	});
}

const OBSERVER = [
	'window.__m = { loader: null, board: null, tasks: [], loaf: [] };',
	'try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.loaf.push([Math.round(e.startTime), Math.round(e.duration), Math.round(e.blockingDuration), e.scripts.map(x => [x.sourceURL.split("/").pop(), x.sourceFunctionName, x.invoker, Math.round(x.duration), Math.round(x.forcedStyleAndLayoutDuration)])]); }).observe({ type: "long-animation-frame", buffered: true }); } catch (e) {}',
	'try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.tasks.push([Math.round(e.startTime), Math.round(e.duration), (e.attribution||[]).map(a => a.containerSrc || a.containerName || a.name).join(",")]); }).observe({ type: "longtask", buffered: true }); } catch (e) {}',
	'(function tick() {',
	'  const m = window.__m;',
	'  const loader = document.getElementById("boot-loader");',
	'  if (m.loader === null && loader && loader.getBoundingClientRect().height > 0) m.loader = Math.round(performance.now());',
	'  const c = document.querySelector("[data-testid=board-host] canvas");',
	'  if (m.board === null && c && c.width > 0 && c.getBoundingClientRect().width > 0 && !loader) m.board = Math.round(performance.now());',
	'  const ph = document.querySelector("[data-testid=board-placeholder]");',
	'  if (m.painted == null) m.painted = null;',
	'  if (m.painted === null && ((ph && ph.getBoundingClientRect().width > 0) || (c && c.width > 0 && c.getBoundingClientRect().width > 0)) && !loader) m.painted = Math.round(performance.now());',
	'  requestAnimationFrame(tick);',
	'})();'
].join('\n');

async function newPage() {
	const { browserContextId } = await send('Target.createBrowserContext');
	const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	for (const d of ['Page', 'Runtime', 'Network']) await send(d + '.enable', {}, sessionId);
	if (SLOW) await send('Network.emulateNetworkConditions', { offline: false, ...NET }, sessionId);
	await send('Emulation.setCPUThrottlingRate', { rate: CPU }, sessionId);
	await send(
		'Emulation.setDeviceMetricsOverride',
		{ width: 1024, height: 768, deviceScaleFactor: 1, mobile: false },
		sessionId
	);
	await send('Page.addScriptToEvaluateOnNewDocument', { source: OBSERVER }, sessionId);
	return sessionId;
}
const evaluate = async (s, expression) =>
	(await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, s))
		.result.value;

async function load(s, url) {
	await send('Page.navigate', { url }, s).catch(() => {});
}
async function waitFor(s, expr, ms) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		try {
			if (await evaluate(s, expr)) return true;
		} catch {}
		await sleep(100);
	}
	return false;
}
const metrics = (s) =>
	evaluate(
		s,
		`JSON.stringify({loader: window.__m && window.__m.loader, painted: window.__m && window.__m.painted, board: window.__m && window.__m.board, longest: Math.max(0, ...((window.__m && window.__m.tasks) || []).map(t => t[1])), tasks: ((window.__m && window.__m.tasks) || []).filter(t => t[1] > 80), loaf: ((window.__m && window.__m.loaf) || []).filter(x => x[1] > 80), res: performance.getEntriesByType('resource').filter(r => r.duration > 50).map(r => [r.name.split('/').pop(), Math.round(r.startTime), Math.round(r.responseEnd)])})`
	).then(JSON.parse);

const out = [];
let navStart = 0;
function report(name, m, extra = {}) {
	const row = {
		label,
		scenario: name,
		loaderPaintMs: m.loader,
		boardPaintedMs: m.painted,
		boardUsableMs: m.board,
		longestTaskMs: m.longest,
		tasks: m.tasks,
		loaf: m.loaf,
		res: m.res,
		...extra
	};
	out.push(row);
	console.log(JSON.stringify(row));
}

try {
	const s = await newPage();
	// First visit, cold cache.
	if (process.env.KC_PROFILE) {
		await send('Profiler.enable', {}, s);
		await send('Profiler.setSamplingInterval', { interval: 500 }, s);
		await send('Profiler.start', {}, s);
	}
	navStart = (await evaluate(s, 'performance.timeOrigin')) * 1000;
	await load(s, BASE + '/?game=chess');
	await waitFor(s, 'window.__m && window.__m.board !== null', 60000);
	await sleep(4000); // let the engine and idle work run so long tasks are counted
	report('first-visit', await metrics(s));
	if (process.env.KC_PROFILE) {
		const { profile: prof } = await send('Profiler.stop', {}, s);
		const nodes = new Map(prof.nodes.map((n) => [n.id, n]));
		const self = new Map();
		for (const id of prof.samples) self.set(id, (self.get(id) || 0) + 1);
		const dt = (prof.endTime - prof.startTime) / 1000 / prof.samples.length;
		// Self time per 500 ms bucket of the navigation.
		const buckets = new Map();
		let t = prof.startTime;
		prof.samples.forEach((id, i) => {
			t += prof.timeDeltas[i] || 0;
			const b = Math.floor((t - navStart) / 500000);
			const f = nodes.get(id).callFrame;
			const key = (f.functionName || '(anon)') + '@' + f.url.split('/').pop() + ':' + f.lineNumber;
			if (!buckets.has(b)) buckets.set(b, new Map());
			buckets.get(b).set(key, (buckets.get(b).get(key) || 0) + 1);
		});
		for (const [b, m] of [...buckets].sort((a, c) => a[0] - c[0])) {
			const top = [...m]
				.sort((a, c) => c[1] - a[1])
				.slice(0, 4)
				.map(([k, n]) => k + '=' + Math.round(n * dt));
			console.log('BUCKET', b * 500, top.join(' | '));
		}
		const rows = [...self]
			.map(([id, n]) => {
				const f = nodes.get(id).callFrame;
				return [
					Math.round(n * dt),
					f.functionName || '(anon)',
					f.url.split('/').pop(),
					f.lineNumber
				];
			})
			.sort((a, b) => b[0] - a[0])
			.slice(0, 15);
		for (const row of rows) console.log('PROFILE', JSON.stringify(row));
	}

	// Make sure the service worker controls the page and cached the engines it uses.
	await waitFor(s, '!!navigator.serviceWorker.controller', 20000);
	await sleep(3000);

	await load(s, BASE + '/?game=chess');
	await waitFor(s, 'window.__m && window.__m.board !== null', 60000);
	await sleep(4000);
	report('second-visit', await metrics(s));
	await evaluate(
		s,
		`fetch('/engines/stockfish/stockfish-19-lite-single.wasm').then((r) => r.arrayBuffer()).then(() => true)`
	);
	let cachesNow = await evaluate(
		s,
		`caches.keys().then(async (ks) => JSON.stringify(await Promise.all(ks.map(async (k) => [k, (await (await caches.open(k)).keys()).length]))))`
	).then(JSON.parse);
	for (
		let i = 0;
		i < 30 && !cachesNow.some(([k, n]) => k.startsWith('kid-chess-engines-') && n > 0);
		i++
	) {
		await sleep(500);
		cachesNow = await evaluate(
			s,
			`caches.keys().then(async (ks) => JSON.stringify(await Promise.all(ks.map(async (k) => [k, (await (await caches.open(k)).keys()).length]))))`
		).then(JSON.parse);
	}
	console.log('CACHES ' + JSON.stringify(cachesNow));
	const opfs = await evaluate(
		s,
		`(async () => { const root = await navigator.storage.getDirectory(); const out = []; async function walk(d, p) { for await (const [n, h] of d.entries()) { if (h.kind === 'directory') await walk(h, p + n + '/'); else out.push([p + n, (await h.getFile()).size]); } } await walk(root, ''); return JSON.stringify(out); })()`
	).then(JSON.parse);
	console.log('OPFS ' + JSON.stringify(opfs));

	stall = true;
	await load(s, 'about:blank');
	await sleep(300);
	await load(s, BASE + '/?game=chess');
	const ok = await waitFor(s, 'window.__m && window.__m.board !== null', STALL_WAIT_MS);
	const m = await metrics(s).catch(() => ({ loader: null, board: null, longest: null }));
	report('second-visit-stalled-network', m, {
		openedWithinMs: ok ? undefined : '>' + STALL_WAIT_MS
	});
	stall = false;
} finally {
	try {
		process.kill(-chrome.pid);
	} catch {}
	chrome.kill();
	staticServer.kill();
	proxy.close();
	ws.close();
	await sleep(300);
	await rm(profile, { recursive: true, force: true }).catch(() => {});
}
