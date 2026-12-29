#!/usr/bin/env node
// Typed PIN on the lock screen with real key events, no click.
// Usage (after a build): node scripts/pin-keys-check.mjs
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
	wasm: 'application/wasm',
	json: 'application/json',
	svg: 'image/svg+xml',
	png: 'image/png',
	webp: 'image/webp',
	wmanifest: 'application/manifest+json'
};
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

const profile = await mkdtemp(join(tmpdir(), 'kc-pin-keys-'));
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
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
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
const click = async (sel) => {
	await ev(`document.querySelector(${JSON.stringify(sel)})?.click()`);
	await sleep(300);
};
async function key(k, code, vk, text) {
	await send(
		'Input.dispatchKeyEvent',
		{ type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) },
		sessionId
	);
	await send(
		'Input.dispatchKeyEvent',
		{ type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk },
		sessionId
	);
	await sleep(140);
}
const typeDigits = async (pin, processKey = false) => {
	for (const d of pin) {
		if (processKey) await key('Process', 'Digit' + d, 229, '');
		else await key(d, 'Digit' + d, 48 + Number(d), d);
	}
	await sleep(500);
};
const locked = () => ev("!!document.querySelector('.lock-screen')");
const focusedKey = () => ev("!!document.activeElement?.classList?.contains('key')");
const dots = () => ev("document.querySelectorAll('.pinpad .dot.filled').length");

let failed = false;
const report = (name, ok, detail = '') => {
	console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : ' ' + detail));
	if (!ok) failed = true;
};

try {
	await send('Page.navigate', { url: base + '/profiles?lang=vi' }, sessionId);
	await sleep(2500);
	await click('[data-testid=new-profile]');
	await ev(
		"(() => { const i = document.querySelector('[data-testid=profile-name]'); i.value = 'Kid'; i.dispatchEvent(new Event('input', { bubbles: true })); })()"
	);
	await click('[data-testid=save-profile]');
	await click('[data-testid=set-pin]');
	await sleep(400);
	report(
		'set-PIN dialog focuses no key button',
		(await focusedKey()) === false &&
			(await ev("document.activeElement?.getAttribute('role') === 'dialog'"))
	);
	for (const d of ['1', '2', '3', '4', '1', '2', '3', '4'])
		await click('[data-testid=pin-' + d + ']');
	await sleep(600);
	await click('[data-testid=lock-profile]');
	await sleep(700);
	report('lock screen shown', (await locked()) === true);
	report('lock screen focuses no key button', (await focusedKey()) === false);

	await typeDigits('9999');
	report(
		'wrong typed PIN is rejected',
		(await locked()) === true && (await ev("!!document.querySelector('.pin-error')"))
	);
	await typeDigits('1234');
	report('typed PIN unlocks with no click, after a wrong PIN', (await locked()) === false);

	await send('Page.navigate', { url: base + '/?lang=vi' }, sessionId);
	await sleep(2000);
	report('reload locks again', (await locked()) === true);
	report('lock screen still focuses no key button', (await focusedKey()) === false);
	await typeDigits('1234', true);
	report('Process key with code Digit1 types the PIN', (await locked()) === false);

	await send('Page.navigate', { url: base + '/?lang=vi' }, sessionId);
	await sleep(2000);
	await click('[data-testid=pin-1]');
	await key('Enter', 'Enter', 13, '\r');
	await sleep(200);
	report(
		'Enter after clicking a key does not press it again',
		(await dots()) === 1,
		'dots ' + (await dots())
	);
	await typeDigits('234');
	report('typing after a click unlocks', (await locked()) === false);
} catch (err) {
	report('pin key check ran', false, String(err));
} finally {
	ws.close();
	chrome.kill();
	await new Promise((r) => chrome.once('exit', r));
	server.closeAllConnections();
	server.close();
	await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
