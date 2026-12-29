#!/usr/bin/env node
// Engine recovery in a real browser, iPad-like, for chess and xiangqi.
// The computer plays first (side=b). While it thinks, its engine worker is terminated,
// or made silent. The app must restart the engine and the computer must still move.
// Usage (after a build): node scripts/engine-recovery-check.mjs
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const IPAD =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = {
	html: 'text/html',
	js: 'text/javascript',
	css: 'text/css',
	wasm: 'application/wasm',
	json: 'application/json',
	svg: 'image/svg+xml',
	png: 'image/png',
	webp: 'image/webp',
	wmanifest: 'application/manifest+json'
};
const { createServer } = await import('node:http');
const server = createServer(async (req, res) => {
	const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	let body, type;
	try {
		body = await readFile(join('build', path));
		type = TYPES[path.split('.').pop()] ?? 'application/octet-stream';
	} catch {
		body = await readFile('build/index.html');
		type = 'text/html';
	}
	res.writeHead(200, {
		'Content-Type': type,
		'Cross-Origin-Opener-Policy': 'same-origin',
		'Cross-Origin-Embedder-Policy': 'require-corp',
		'Cross-Origin-Resource-Policy': 'same-origin',
		'Cache-Control': 'no-store'
	});
	res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;

const profile = await mkdtemp(join(tmpdir(), 'kc-engine-recovery-'));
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
ws.addEventListener('message', (ev) => {
	const m = JSON.parse(ev.data);
	if (m.id) pending.get(m.id)?.(m.result ?? m.error);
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

// Track every worker the page starts, and let the test silence chosen ones.
const TRACK = `(() => {
  const Orig = window.Worker;
  const list = [];
  const silent = new WeakSet();
  window.__workers = list;
  // Drop replies to a silenced worker by wrapping the prototype setter, so the native handler still runs otherwise.
  const desc = Object.getOwnPropertyDescriptor(Orig.prototype, 'onmessage');
  Object.defineProperty(Orig.prototype, 'onmessage', {
    configurable: true,
    get() { return desc.get.call(this); },
    set(fn) { desc.set.call(this, fn && function (ev) { if (!silent.has(this)) fn.call(this, ev); }); }
  });
  const add = Orig.prototype.addEventListener;
  Orig.prototype.addEventListener = function (type, fn, opts) {
    if (type === 'message' && typeof fn === 'function') {
      const self = this;
      return add.call(this, type, function (ev) { if (!silent.has(self)) fn.call(this, ev); }, opts);
    }
    return add.call(this, type, fn, opts);
  };
  window.Worker = class extends Orig {
    constructor(...args) {
      super(...args);
      list.push({ worker: this, url: String(args[0]), dead: false });
    }
    postMessage(...args) {
      const raw = args[0];
      const msg = typeof raw === 'string' ? raw : raw && typeof raw.command === 'string' ? raw.command : '';
      const mode = window.__hitOnGo;
      if (mode && typeof msg === 'string' && (msg === 'go' || msg.startsWith('go '))) {
        window.__hitOnGo = null;
        window.__hits = (window.__hits || 0) + 1;
        if (mode === 'terminated') {
          super.postMessage(...args);
          this.terminate();
          return;
        }
        silent.add(this);
      }
      if (silent.has(this) && !(typeof msg === 'string' && (msg === 'go' || msg.startsWith('go ')))) return;
      return super.postMessage(...args);
    }
    terminate() {
      const e = list.find((x) => x.worker === this);
      if (e) e.dead = true;
      return super.terminate();
    }
  };
  window.__silenceLive = () => {
    let n = 0;
    for (const e of list) if (!e.dead && !e.url.includes('hash')) { silent.add(e.worker); n++; }
    return n;
  };
  window.__killLive = () => {
    let n = 0;
    for (const e of list) if (!e.dead && !e.url.includes('hash')) { e.worker.terminate(); n++; }
    return n;
  };
  window.__liveCount = () => list.filter((e) => !e.dead && !e.url.includes('hash')).length;
  window.__errors = [];
  const hit = new URLSearchParams(location.search).get('hit');
  if (hit) window.__hitOnGo = hit;
  addEventListener('error', (e) => window.__errors.push(String(e.message)));
  addEventListener('unhandledrejection', (e) => window.__errors.push(String(e.reason && e.reason.stack || e.reason).slice(0, 500)));
})()`;

async function openTab() {
	const { browserContextId } = await send('Target.createBrowserContext');
	const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	await send('Page.enable', {}, sessionId);
	await send('Page.addScriptToEvaluateOnNewDocument', { source: TRACK }, sessionId);
	await send(
		'Emulation.setUserAgentOverride',
		{ userAgent: IPAD, platform: 'MacIntel' },
		sessionId
	);
	await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId);
	const ev = async (expression) =>
		(
			await send(
				'Runtime.evaluate',
				{ expression, awaitPromise: true, returnByValue: true },
				sessionId
			)
		).result?.value;
	return { browserContextId, sessionId, ev };
}

const history = (tab) =>
	tab.ev("document.querySelector('[data-testid=move-history]')?.innerText ?? ''");
const moved = (text) => /1\.?\s+\S+/.test(text || '');

async function scenario(game, how) {
	const tab = await openTab();
	const label = game + ': ' + how;
	try {
		// Warm visit stores the engine, so the measured game starts from OPFS.
		await send(
			'Page.navigate',
			{ url: base + '/?game=' + game + '&play=bot&lang=en' },
			tab.sessionId
		);
		for (let i = 0; i < 120; i++) {
			await sleep(500);
			if ((await tab.ev('window.__liveCount?.() ?? 0')) > 0) break;
		}
		await sleep(1500);
		await send(
			'Page.navigate',
			{ url: base + '/?game=' + game + '&play=bot&side=b&flip=1&lang=en&hit=' + how },
			tab.sessionId
		);
		let hits = 0;
		for (let i = 0; i < 160; i++) {
			await sleep(250);
			hits = (await tab.ev('window.__hits ?? 0')) || 0;
			if (hits > 0) break;
		}
		const hitDuringSearch = hits > 0 && !moved(await history(tab));
		if (!hitDuringSearch)
			return report(label + ': hit the engine when its search started', false, 'hits ' + hits);
		const t0 = Date.now();
		let text = '';
		for (let i = 0; i < 120; i++) {
			await sleep(500);
			text = await history(tab);
			if (moved(text)) break;
		}
		const secs = ((Date.now() - t0) / 1000).toFixed(1);
		const live = await tab.ev('window.__liveCount()');
		console.log(
			'  after: ' +
				(await tab.ev('JSON.stringify(window.__workers.map(e => [e.url.slice(0, 30), e.dead]))')) +
				' note ' +
				(await tab.ev(
					"document.querySelector('[data-testid=thinking-badge]')?.parentElement?.innerText ?? ''"
				))
		);
		const errors = await tab.ev('JSON.stringify(window.__errors)');
		const status = await tab.ev(
			"document.querySelector('[data-testid=engine-status]')?.dataset.phase ?? 'ready'"
		);
		report(
			label + ': computer still moves after the engine is ' + how,
			hitDuringSearch && moved(text) && errors === '[]',
			JSON.stringify({ hits, secs, live, status, errors, moves: (text || '').trim().slice(0, 40) })
		);
		console.log(
			'  ' +
				label +
				' moves: ' +
				JSON.stringify((text || '').replace(/\s+/g, ' ').trim().slice(0, 60)) +
				' errors ' +
				errors
		);
		console.log(
			'  ' + label + ' recovered in ' + secs + ' s, live workers ' + live + ', status ' + status
		);
	} finally {
		await send('Target.disposeBrowserContext', { browserContextId: tab.browserContextId });
	}
}

try {
	for (const game of ['chess', 'xiangqi'])
		for (const how of ['terminated', 'silent']) await scenario(game, how);
} catch (err) {
	report('recovery check ran', false, String(err));
} finally {
	ws.close();
	chrome.kill();
	await new Promise((r) => chrome.once('exit', r));
	server.closeAllConnections();
	server.close();
	await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
