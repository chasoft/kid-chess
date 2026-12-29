#!/usr/bin/env node
// Engines must start on an iPad-like browser, even while the 12.6 MB network file downloads slowly.
// Usage (after a build): node scripts/engine-start-check.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const IPAD =
	'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const DOWNLOAD_SECONDS = 25;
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

const requested = [];
const server = createServer(async (req, res) => {
	const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
	requested.push(path);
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
	if (!path.endsWith('.nnue')) return res.end(body);
	const step = Math.ceil(body.length / (DOWNLOAD_SECONDS * 5));
	for (let i = 0; i < body.length && !res.destroyed; i += step) {
		res.write(body.subarray(i, i + step));
		await sleep(200);
	}
	res.end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;

const profile = await mkdtemp(join(tmpdir(), 'kc-engine-start-'));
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
const warnings = [];
ws.addEventListener('message', (ev) => {
	const m = JSON.parse(ev.data);
	if (m.id) pending.get(m.id)?.(m.result);
	else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'warning')
		warnings.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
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
const seen = { chess: new Set(), xiangqi: new Set() };

async function engineMove(game) {
	const { browserContextId } = await send('Target.createBrowserContext');
	const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	await send('Runtime.enable', {}, sessionId);
	await send(
		'Emulation.setUserAgentOverride',
		{ userAgent: IPAD, platform: 'MacIntel' },
		sessionId
	);
	await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId);
	// The player takes the second side, so the engine has to make the first move.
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
	for (let i = 0; i < 120; i++) {
		await sleep(500);
		const { result } = await send(
			'Runtime.evaluate',
			{
				expression: `JSON.stringify([
					document.querySelector('[data-testid=move-history]')?.innerText ?? '',
					document.querySelector('[data-testid=engine-status]')?.innerText ?? ''
				])`
			},
			sessionId
		);
		const [moves, status] = JSON.parse(result.value);
		text = moves;
		if (status) seen[game].add(status.replace(/\s+/g, ' '));
		if (process.env.SHOTS && i === 12) {
			const shot = await send('Page.captureScreenshot', {}, sessionId);
			await writeFile(
				join(process.env.SHOTS, `engine-${game}.png`),
				Buffer.from(shot.data, 'base64')
			);
		}
		if (MOVED.test(text)) break;
	}
	await send('Target.disposeBrowserContext', { browserContextId });
	return text;
}

try {
	const chess = await engineMove('chess');
	report('chess engine moves first', MOVED.test(chess), JSON.stringify(chess));
	report(
		'chess uses the single-threaded build only',
		requested.includes('/engines/stockfish/stockfish-19-lite-single.js') &&
			!requested.includes('/engines/stockfish/stockfish-19-lite.js'),
		requested.filter((p) => p.includes('stockfish')).join(' ')
	);
	const xiangqi = await engineMove('xiangqi');
	report('xiangqi engine moves first', MOVED.test(xiangqi), JSON.stringify(xiangqi));
	report(
		`xiangqi keeps the full engine during a ${DOWNLOAD_SECONDS} s download`,
		requested.some((p) => p.endsWith('.nnue')) && !warnings.some((w) => w.includes('Pikafish')),
		warnings.join(' | ')
	);
	report(
		'the download shows megabytes and percent',
		[...seen.xiangqi].some((t) => /[1-9][\d.]* of 13\.4 MB.*\d%/.test(t)),
		JSON.stringify([...seen.xiangqi])
	);
} finally {
	ws.close();
	chrome.kill();
	await new Promise((r) => chrome.once('exit', r));
	server.closeAllConnections();
	server.close();
	await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
const { spawnSync } = await import('node:child_process');
const doctor = spawnSync(process.execPath, ['scripts/engine-doctor-check.mjs'], {
	stdio: 'inherit',
	env: process.env
});
const recovery = spawnSync(process.execPath, ['scripts/engine-recovery-check.mjs'], {
	stdio: 'inherit',
	env: process.env
});
const statusBar = spawnSync(process.execPath, ['scripts/engine-status-check.mjs'], {
	stdio: 'inherit',
	env: process.env
});
const pins = spawnSync(process.execPath, ['scripts/pin-keys-check.mjs'], {
	stdio: 'inherit',
	env: process.env
});
const updates = spawnSync(process.execPath, ['scripts/update-check.mjs'], {
	stdio: 'inherit',
	env: process.env
});
process.exit(
	failed ||
		doctor.status !== 0 ||
		recovery.status !== 0 ||
		statusBar.status !== 0 ||
		pins.status !== 0 ||
		updates.status !== 0
		? 1
		: 0
);
