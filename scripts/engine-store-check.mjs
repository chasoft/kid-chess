#!/usr/bin/env node
// An engine must store and start when createWritable is missing, as on Safari before 26.
// Usage (after a build): node scripts/engine-store-check.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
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
	svg: 'image/svg+xml',
	png: 'image/png',
	webp: 'image/webp',
	json: 'application/json',
	webmanifest: 'application/manifest+json'
};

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
		'Content-Length': body.length,
		'Cross-Origin-Opener-Policy': 'same-origin',
		'Cross-Origin-Embedder-Policy': 'require-corp',
		'Cross-Origin-Resource-Policy': 'same-origin'
	});
	res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;

const profile = await mkdtemp(join(tmpdir(), 'kc-engine-store-'));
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
	if (m.id) pending.get(m.id)?.(m.result);
});
const send = (method, params = {}, sessionId) =>
	new Promise((resolve) => {
		pending.set(++id, resolve);
		ws.send(JSON.stringify({ id, method, params, sessionId }));
	});

let failed = false;
function report(name, ok, detail) {
	console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : ' ' + detail));
	if (!ok) failed = true;
}

const MOVED = /1\.?\s+\S+/;

async function openGame(game) {
	const { browserContextId } = await send('Target.createBrowserContext');
	const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	await send('Runtime.enable', {}, sessionId);
	await send('Page.enable', {}, sessionId);
	await send(
		'Page.addScriptToEvaluateOnNewDocument',
		{
			source: `try { delete FileSystemFileHandle.prototype.createWritable; } catch (e) {}
				Object.defineProperty(FileSystemFileHandle.prototype, 'createWritable', { value: undefined, configurable: true });`
		},
		sessionId
	);
	await send(
		'Emulation.setUserAgentOverride',
		{ userAgent: IPAD, platform: 'MacIntel' },
		sessionId
	);
	await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId);
	await send(
		'Emulation.setDeviceMetricsOverride',
		{ width: 1024, height: 768, deviceScaleFactor: 1, mobile: false },
		sessionId
	);
	await send(
		'Page.navigate',
		{ url: `${base}/?game=${game}&play=bot&side=b&flip=1&lang=en` },
		sessionId
	);
	let text = '';
	let status = '';
	for (let i = 0; i < 80; i++) {
		await sleep(500);
		const { result } = await send(
			'Runtime.evaluate',
			{
				expression: `JSON.stringify([
					document.querySelector('[data-testid=move-history]')?.innerText ?? '',
					document.querySelector('[data-testid=engine-status]')?.innerText ?? '',
					typeof FileSystemFileHandle.prototype.createWritable
				])`
			},
			sessionId
		);
		[text, status] = JSON.parse(result.value);
		if (MOVED.test(text)) break;
	}
	const stored = await send(
		'Runtime.evaluate',
		{
			awaitPromise: true,
			returnByValue: true,
			expression: `(async () => {
				const root = await navigator.storage.getDirectory();
				const engines = await root.getDirectoryHandle('kid-chess-engines');
				const out = [];
				for await (const [pack, dir] of engines.entries()) {
					for await (const [version, vd] of dir.entries()) {
						const files = [];
						for await (const [name, fh] of vd.entries()) {
							const file = await fh.getFile();
							files.push(name + ':' + file.size);
						}
						out.push(pack + '/' + version + '/' + files.join(','));
					}
				}
				return JSON.stringify({ missing: typeof FileSystemFileHandle.prototype.createWritable, out });
			})()`
		},
		sessionId
	);
	await send('Target.disposeBrowserContext', { browserContextId });
	return { text, status, stored: stored.result?.value ?? JSON.stringify(stored) };
}

try {
	for (const game of ['chess', 'xiangqi']) {
		const r = await openGame(game);
		report(
			game + ' engine moves first without createWritable',
			MOVED.test(r.text),
			JSON.stringify(r)
		);
		const info = JSON.parse(r.stored);
		report(game + ' createWritable is gone', info.missing === 'undefined', r.stored);
		report(
			game + ' engine files are stored',
			info.out.some((line) => line.includes('installed') && /:[1-9]/.test(line)),
			r.stored
		);
	}
} finally {
	ws.close();
	chrome.kill();
	await new Promise((r) => chrome.once('exit', r));
	server.closeAllConnections();
	server.close();
	await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
