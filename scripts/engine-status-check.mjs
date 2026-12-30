// Engine status bar on phones and desktop, basic/failed/download, vi and en.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const TYPES = {
	html: 'text/html',
	js: 'text/javascript',
	css: 'text/css',
	wasm: 'application/wasm',
	json: 'application/json',
	svg: 'image/svg+xml',
	png: 'image/png',
	webp: 'image/webp'
};
let engineDelay = 0;
const server = createServer(async (req, res) => {
	const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	let body, type;
	if (engineDelay && path.startsWith('/engines/')) await sleep(engineDelay);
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
		'Cache-Control': 'no-store'
	});
	res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const out = process.argv[3] || '/tmp/kc30d-shots';
const profile = await mkdtemp(join(tmpdir(), 'kc30d-bar-'));
const chrome = spawn(
	'google-chrome',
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
	new Promise((res) => {
		pending.set(++id, res);
		ws.send(JSON.stringify({ id, method, params, sessionId }));
	});
let bad = 0;
async function tab() {
	const { browserContextId } = await send('Target.createBrowserContext');
	const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	await send('Page.enable', {}, sessionId);
	await send('Network.enable', {}, sessionId);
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
const MEASURE = `(() => {
  const bar = document.querySelector('[data-testid=engine-status]');
  if (!bar) return null;
  const row = bar.parentElement;
  const b = bar.getBoundingClientRect(), r = row.getBoundingClientRect();
  const text = [...bar.querySelectorAll('span')].find(s => s.textContent.trim());
  const range = document.createRange(); range.selectNodeContents(text);
  const lines = new Set([...range.getClientRects()].map(x => Math.round(x.top))).size;
  const kids = [...bar.querySelectorAll('span, button, a, b')].filter(e => e.getClientRects().length);
  const outside = kids.filter(e => { const k = e.getBoundingClientRect(); return k.left < b.left - 0.5 || k.right > b.right + 0.5 || k.top < b.top - 0.5 || k.bottom > b.bottom + 0.5 || k.right > innerWidth; }).map(e => e.textContent.trim());
  const buttons = [...bar.querySelectorAll('button, a')].map(e => Math.round(e.getBoundingClientRect().height));
  const header = document.querySelector('header, .app-header, [data-testid=app-header]');
  const h = header?.getBoundingClientRect();
  const board = document.querySelector('[data-testid=board-stage]')?.getBoundingClientRect();
  const tw = Math.round(text.getBoundingClientRect().width); const sw = text.scrollWidth; return { tw, sw, phase: bar.dataset.phase, topAboveRow: b.top < r.top - 0.5, overHeader: h ? b.top < h.bottom - 0.5 : null, lines, outside, buttons, barH: Math.round(b.height), rowH: Math.round(r.height), boardTop: board ? Math.round(board.top) : null, text: text.textContent.trim() };
})()`;
const shots = process.env.SHOTS === '1';
for (const [w, h, mobile] of [
	[390, 844, true],
	[360, 780, true],
	[1280, 800, false]
]) {
	for (const lang of ['vi', 'en']) {
		for (const [state, game] of [
			['basic', 'xiangqi'],
			['failed', 'chess'],
			['download', 'xiangqi']
		]) {
			const t = await tab();
			if (state !== 'download')
				await send('Network.setBlockedURLs', { urls: ['*/engines/*'] }, t.sessionId);
			else {
				await send(
					'Network.emulateNetworkConditions',
					{ offline: false, latency: 200, downloadThroughput: 40000, uploadThroughput: 150000 },
					t.sessionId
				);
			}
			await send(
				'Emulation.setDeviceMetricsOverride',
				{ width: w, height: h, deviceScaleFactor: 1, mobile },
				t.sessionId
			);
			await send(
				'Page.navigate',
				{ url: base + '/?game=' + game + '&play=bot&lang=' + lang },
				t.sessionId
			);
			let m = null;
			for (let i = 0; i < 60; i++) {
				await sleep(250);
				m = await t.ev(MEASURE);
				if (m && (state === 'download' ? m.phase === 'download' : m.phase === state)) break;
				m = null;
			}
			const label = state + ' ' + w + ' ' + lang;
			if (!m) {
				console.log('FAIL ' + label + ' state not shown');
				bad++;
			} else {
				const phone = w < 600;
				const ok =
					!m.topAboveRow &&
					m.outside.length === 0 &&
					(!phone || m.lines <= 2) &&
					m.buttons.every((x) => !phone || x >= 40) &&
					(state === 'download' || m.buttons.length >= 2);
				if (!ok) bad++;
				console.log((ok ? 'PASS ' : 'FAIL ') + label + ' ' + JSON.stringify(m));
			}
			if (shots && lang === 'vi' && (w === 390 || w === 1280)) {
				const shot = await send('Page.captureScreenshot', {}, t.sessionId);
				await writeFile(
					join(out, 'bar-' + state + '-' + (w === 390 ? 'phone' : 'desktop') + '-vi.png'),
					Buffer.from(shot.data, 'base64')
				);
			}
			await send('Target.disposeBrowserContext', { browserContextId: t.browserContextId });
		}
	}
}

// Spinner while the engine starts (engine files delayed).
for (const [w, h, mobile] of [
	[390, 844, true],
	[1280, 800, false]
]) {
	const t = await tab();
	engineDelay = 6000;
	await send(
		'Emulation.setDeviceMetricsOverride',
		{ width: w, height: h, deviceScaleFactor: 1, mobile },
		t.sessionId
	);
	await send('Page.navigate', { url: base + '/?game=chess&play=bot&lang=vi' }, t.sessionId);
	const SPIN =
		"(() => { const bar = document.querySelector('[data-testid=engine-status]'); if (!bar) return null; const sp = bar.querySelector('.spinner'); return { phase: bar.dataset.phase, spinner: !!sp, anim: sp ? getComputedStyle(sp).animationName + ' ' + getComputedStyle(sp).animationPlayState : null, text: bar.innerText.trim() }; })()";
	let m = null;
	for (let i = 0; i < 80; i++) {
		await sleep(150);
		m = await t.ev(SPIN);
		if (m && m.phase === 'starting') break;
	}
	const label = 'spinner ' + w + ' vi';
	const shown =
		!!m && m.phase === 'starting' && m.spinner && /^(svelte-\w+-)?spin running$/.test(m.anim ?? '');
	if (shots) {
		const shot = await send('Page.captureScreenshot', {}, t.sessionId);
		await writeFile(
			join(out, 'spinner-' + (w === 390 ? 'phone' : 'desktop') + '-vi.png'),
			Buffer.from(shot.data, 'base64')
		);
	}
	engineDelay = 0;
	let gone = false;
	for (let i = 0; i < 120; i++) {
		await sleep(250);
		const n = await t.ev(SPIN);
		if (n && n.phase === 'ready') {
			gone = !n.spinner;
			break;
		}
		if (!n && (await t.ev("!document.querySelector('[data-testid=engine-status] .spinner')"))) {
			gone = true;
			break;
		}
	}
	const ok = shown && gone;
	if (!ok) bad++;
	console.log(
		(ok ? 'PASS ' : 'FAIL ') + label + ' ' + JSON.stringify({ starting: m, goneWhenReady: gone })
	);
	await send('Target.disposeBrowserContext', { browserContextId: t.browserContextId });
}
console.log(bad ? 'FAILED ' + bad : 'ALL PASS');
ws.close();
chrome.kill();
server.close();
await sleep(300);
await rm(profile, { recursive: true, force: true });
