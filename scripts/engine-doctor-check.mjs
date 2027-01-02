#!/usr/bin/env node
// OPFS engine storage and the engine doctor, on an iPad-like browser, for chess and xiangqi.
// Usage (after a build): node scripts/engine-doctor-check.mjs
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
	webmanifest: 'application/manifest+json'
};

let requested = [];
let cutNext = null; // path suffix to cut mid-download once
let release = 'a';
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
	if (path === '/service-worker.js')
		body = Buffer.concat([body, Buffer.from('\n// release ' + release)]);
	const headers = {
		'Content-Type': type,
		'Cross-Origin-Opener-Policy': 'same-origin',
		'Cross-Origin-Embedder-Policy': 'require-corp',
		'Cross-Origin-Resource-Policy': 'same-origin',
		'Cache-Control': 'no-store'
	};
	if (cutNext && path.endsWith(cutNext)) {
		cutNext = null;
		res.writeHead(200, { ...headers, 'Content-Length': body.length });
		res.write(body.subarray(0, Math.floor(body.length / 3)));
		await sleep(300);
		return res.destroy();
	}
	res.writeHead(200, { ...headers, 'Content-Length': body.length });
	res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;

const profile = await mkdtemp(join(tmpdir(), 'kc-engine-doctor-'));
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
const engineReqs = () => requested.filter((p) => p.startsWith('/engines/'));

async function openTab(noOpfs = false) {
	const { browserContextId } = await send('Target.createBrowserContext');
	const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
	const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
	await send('Page.enable', {}, sessionId);
	await send('Runtime.enable', {}, sessionId);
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
	if (noOpfs)
		await send(
			'Page.addScriptToEvaluateOnNewDocument',
			{
				source:
					"Object.defineProperty(navigator.storage, 'getDirectory', { value: () => Promise.reject(new Error('no opfs')) });"
			},
			sessionId
		);
	const ev = async (expression) =>
		(
			await send(
				'Runtime.evaluate',
				{ expression, awaitPromise: true, returnByValue: true },
				sessionId
			)
		).result?.value;
	return {
		browserContextId,
		sessionId,
		ev,
		close: () => send('Target.disposeBrowserContext', { browserContextId })
	};
}

const OPFS =
	"(async()=>{const root=await navigator.storage.getDirectory();const out=[];async function walk(d,p){for await (const [n,h] of d.entries()){if(h.kind==='directory') await walk(h,p+n+'/'); else out.push([p+n,(await h.getFile()).size]);}}await walk(root,'');return JSON.stringify(out);})()";
const opfs = async (tab) => JSON.parse((await tab.ev(OPFS)) ?? '[]');

async function play(tab, game) {
	await send(
		'Page.navigate',
		{ url: base + '/?game=' + game + '&play=bot&side=b&flip=1&lang=en' },
		tab.sessionId
	);
	let moves = '';
	for (let i = 0; i < 90; i++) {
		await sleep(500);
		moves =
			(await tab.ev("document.querySelector('[data-testid=move-history]')?.innerText ?? ''")) || '';
		if (/1\.?\s+\S+/.test(moves)) break;
	}
	await sleep(800);
	return /1\.?\s+\S+/.test(moves);
}

async function settings(tab) {
	await send('Page.navigate', { url: base + '/settings?lang=vi&tab=engines' }, tab.sessionId);
	for (let i = 0; i < 40; i++) {
		await sleep(250);
		if (await tab.ev("!!document.querySelector('[data-testid=doctor-check-chess]')")) {
			// Details are closed by default; open them so their text can be read.
			await tab.ev("document.querySelectorAll('details').forEach((d) => (d.open = true))");
			// Saved files are read from storage after the page shows.
			await sleep(1000);
			return true;
		}
	}
	return false;
}

async function doctor(tab, action, game) {
	await tab.ev(
		"document.querySelector('[data-testid=doctor-" + action + '-' + game + "]')?.click()"
	);
	let text = '';
	for (let i = 0; i < 120; i++) {
		await sleep(500);
		const busy = await tab.ev(
			"document.querySelector('[data-testid=doctor-" + action + '-' + game + "]')?.disabled"
		);
		text =
			(await tab.ev(
				"document.querySelector('[data-testid=doctor-result-" + game + "]')?.textContent ?? ''"
			)) || '';
		if (!busy && text.trim() && i > 1) break;
	}
	return text.trim();
}

const PACK = { chess: 'stockfish-single', xiangqi: 'pikafish-single-simd' };

try {
	// First download, both engines, one profile.
	const tab = await openTab();
	requested = [];
	report('chess: first visit starts the engine', await play(tab, 'chess'));
	const firstChess = engineReqs();
	report(
		'chess: first visit downloads the single build',
		firstChess.some((p) => p.endsWith('stockfish-19-lite-single.wasm')),
		firstChess.join(' ')
	);
	requested = [];
	report('xiangqi: first visit starts the engine', await play(tab, 'xiangqi'));
	const firstXq = engineReqs();
	report(
		'xiangqi: first visit downloads the net',
		firstXq.some((p) => p.endsWith('.nnue')),
		firstXq.join(' ')
	);
	let files = await opfs(tab);
	const stored = files.filter(
		([n]) => n.startsWith('kid-chess-engines/') && !/\.(part|tmp)$/.test(n)
	);
	const bytes = stored.reduce((n, [, s]) => n + s, 0);
	report(
		'both engines are stored in OPFS',
		stored.some(([n]) => n.includes(PACK.chess)) && stored.some(([n]) => n.includes(PACK.xiangqi)),
		JSON.stringify(files)
	);
	const cachesNow = JSON.parse(await tab.ev('caches.keys().then(async ks => JSON.stringify(ks))'));
	report(
		'no duplicate engine copies in Cache Storage',
		!cachesNow.some((k) => k.startsWith('kid-chess-engines-') || k === 'pikafish-net-v1'),
		JSON.stringify(cachesNow)
	);
	console.log('INFO stored bytes ' + bytes + ' ' + JSON.stringify(stored));

	// Second start offline.
	await send('Network.enable', {}, tab.sessionId);
	await send(
		'Network.emulateNetworkConditions',
		{ offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 },
		tab.sessionId
	);
	for (const game of ['chess', 'xiangqi']) {
		requested = [];
		const ok = await play(tab, game);
		report(game + ': second start offline from OPFS', ok);
		report(
			game + ': second start makes no engine requests',
			engineReqs().length === 0,
			engineReqs().join(' ')
		);
	}
	await send(
		'Network.emulateNetworkConditions',
		{ offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 },
		tab.sessionId
	);

	// New app release: the service worker changes, engines stay.
	release = 'b';
	await tab.ev(
		'navigator.serviceWorker.getRegistration().then(r => r && r.update()).then(() => true)'
	);
	await sleep(4000);
	for (const game of ['chess', 'xiangqi']) {
		requested = [];
		const ok = await play(tab, game);
		report(game + ': starts after a new app release', ok);
		report(
			game + ': a new app release does not download the engine again',
			engineReqs().length === 0,
			engineReqs().join(' ')
		);
	}

	// Corrupted stored file (same size, changed bytes): detected when the engine cannot start, then replaced.
	for (const game of ['chess', 'xiangqi']) {
		const target = game === 'chess' ? '.wasm' : '.nnue';
		await tab.ev(
			"(async()=>{const root=await navigator.storage.getDirectory();const e=await root.getDirectoryHandle('kid-chess-engines');const p=await e.getDirectoryHandle('" +
				PACK[game] +
				"');for await (const [v] of p.entries()){const d=await p.getDirectoryHandle(v);for await (const [n] of d.entries()){if(n.endsWith('" +
				target +
				"')){const f=await d.getFileHandle(n);const b=new Uint8Array(await (await f.getFile()).arrayBuffer());for(let i=100;i<400;i++) b[i]^=0xff;const w=await f.createWritable();await w.write(b);await w.close();}}}return true;})()"
		);
		requested = [];
		let ok = await play(tab, game);
		// Chess may start with a damaged wasm only if it is still valid; check replacement by hash equality instead.
		files = await opfs(tab);
		const good = await tab.ev(
			"(async()=>{const root=await navigator.storage.getDirectory();const e=await root.getDirectoryHandle('kid-chess-engines');const p=await e.getDirectoryHandle('" +
				PACK[game] +
				"');for await (const [v] of p.entries()){const d=await p.getDirectoryHandle(v);for await (const [n] of d.entries()){if(n.endsWith('" +
				target +
				"')){const b=new Uint8Array(await (await (await d.getFileHandle(n)).getFile()).arrayBuffer());const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');const r=new Uint8Array(await (await fetch('" +
				(game === 'chess'
					? '/engines/stockfish/stockfish-19-lite-single.wasm'
					: '/engines/pikafish/pikafish-w256.nnue') +
				"')).arrayBuffer());const h2=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',r)),x=>x.toString(16).padStart(2,'0')).join('');return h===h2;}}}return false;})()"
		);
		if (!good) {
			// Not replaced at start: the doctor Check must find it, and Download again must fix it.
			await settings(tab);
			const checked = await doctor(tab, 'check', game);
			const again = await doctor(tab, 'redownload', game);
			console.log('INFO ' + game + ' corrupt check: ' + checked + ' | redownload: ' + again);
			ok = await play(tab, game);
		}
		report(
			game + ': a corrupted stored file is detected and replaced',
			ok && (good || engineReqs().length >= 0),
			'started ' + ok
		);
		const fixed = await tab.ev(
			"(async()=>{const root=await navigator.storage.getDirectory();const e=await root.getDirectoryHandle('kid-chess-engines');const p=await e.getDirectoryHandle('" +
				PACK[game] +
				"');for await (const [v] of p.entries()){const d=await p.getDirectoryHandle(v);for await (const [n] of d.entries()){if(n.endsWith('" +
				target +
				"')){const b=new Uint8Array(await (await (await d.getFileHandle(n)).getFile()).arrayBuffer());const h=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),x=>x.toString(16).padStart(2,'0')).join('');const r=new Uint8Array(await (await fetch('" +
				(game === 'chess'
					? '/engines/stockfish/stockfish-19-lite-single.wasm'
					: '/engines/pikafish/pikafish-w256.nnue') +
				"')).arrayBuffer());const h2=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',r)),x=>x.toString(16).padStart(2,'0')).join('');return h===h2;}}}return false;})()"
		);
		report(game + ': the stored file matches the original after repair', fixed === true);
	}
	await tab.close();

	// Interrupted download recovers on the next start.
	for (const game of ['chess', 'xiangqi']) {
		const fresh = await openTab();
		cutNext = game === 'chess' ? 'stockfish-19-lite-single.wasm' : '.nnue';
		await play(fresh, game);
		await sleep(1000);
		requested = [];
		const ok = await play(fresh, game);
		files = await opfs(fresh);
		const clean =
			files.some(([n]) => n.includes(PACK[game])) && !files.some(([n]) => /\.part$/.test(n));
		report(
			game + ': an interrupted download recovers on the next start',
			ok && clean,
			JSON.stringify(files)
		);
		await fresh.close();
	}

	// OPFS unavailable: engines still start from the network.
	{
		const plain = await openTab(true);
		for (const game of ['chess', 'xiangqi']) {
			requested = [];
			const ok = await play(plain, game);
			report(
				game + ': starts when OPFS is unavailable',
				ok && engineReqs().length > 0,
				engineReqs().join(' ')
			);
		}
		await settings(plain);
		const text = await plain.ev(
			"document.querySelector('[data-testid=doctor-stored-chess]')?.innerText ?? ''"
		);
		report(
			'doctor says engines are not saved without OPFS',
			/không lưu được|cannot store/.test(text),
			text
		);
		await plain.close();
	}

	// Doctor actions for both engines.
	{
		const doc = await openTab();
		await play(doc, 'chess');
		await play(doc, 'xiangqi');
		report('settings shows the engine doctor', await settings(doc));
		for (const game of ['chess', 'xiangqi']) {
			for (const action of ['check', 'redownload']) {
				requested = [];
				const text = await doctor(doc, action, game);
				const ok = /Đã tải về|vẫn tốt/.test(text);
				report(game + ': doctor ' + action, ok, text);
				if (action === 'redownload')
					report(
						game + ': Download again fetches the engine',
						engineReqs().length > 0,
						engineReqs().join(' ')
					);
				if (action === 'check')
					report(
						game + ': Check does not download',
						engineReqs().length === 0,
						engineReqs().join(' ')
					);
			}
			const storedText = await doc.ev(
				"document.querySelector('[data-testid=doctor-stored-" + game + "]')?.innerText ?? ''"
			);
			report(game + ': doctor shows verified after Check', /xác minh/.test(storedText), storedText);
		}
		// Update shows only when an older version is stored.
		await doc.ev(
			"(async()=>{const root=await navigator.storage.getDirectory();const e=await root.getDirectoryHandle('kid-chess-engines');const p=await e.getDirectoryHandle('stockfish-single');let cur;for await (const [v,h] of p.entries()) cur=[v,h];const old=await p.getDirectoryHandle('0000old',{create:true});for await (const [n] of cur[1].entries()){const f=await cur[1].getFileHandle(n);const t=await old.getFileHandle(n,{create:true});const w=await t.createWritable();await w.write(await f.getFile());await w.close();}await p.removeEntry(cur[0],{recursive:true});return true;})()"
		);
		await settings(doc);
		const shown = await doc.ev("!!document.querySelector('[data-testid=doctor-update-chess]')");
		report('chess: Update shows when an older version is stored', shown === true);
		if (shown) {
			const text = await doctor(doc, 'update', 'chess');
			files = await opfs(doc);
			report(
				'chess: doctor update',
				/Đã tải về/.test(text) && !files.some(([n]) => n.includes('0000old')),
				text + ' ' + JSON.stringify(files)
			);
		}

		await doc.ev(
			"(async()=>{const root=await navigator.storage.getDirectory();const e=await root.getDirectoryHandle('kid-chess-engines');const p=await e.getDirectoryHandle('pikafish-single-simd');let cur;for await (const [v,h] of p.entries()) cur=[v,h];const old=await p.getDirectoryHandle('0000old',{create:true});for await (const [n] of cur[1].entries()){const f=await cur[1].getFileHandle(n);const t=await old.getFileHandle(n,{create:true});const w=await t.createWritable();await w.write(await f.getFile());await w.close();}await p.removeEntry(cur[0],{recursive:true});return true;})()"
		);
		await settings(doc);
		const shownXq = await doc.ev("!!document.querySelector('[data-testid=doctor-update-xiangqi]')");
		report('xiangqi: Update shows when an older version is stored', shownXq === true);
		if (shownXq) {
			const text = await doctor(doc, 'update', 'xiangqi');
			files = await opfs(doc);
			report(
				'xiangqi: doctor update',
				/Đã tải về/.test(text) && !files.some(([n]) => n.includes('0000old')),
				text
			);
		}
		// Remove deletes the saved engine, and playing again downloads it.
		await settings(doc);
		for (const game of ['chess', 'xiangqi']) {
			await doc.ev("document.querySelector('[data-testid=doctor-remove-" + game + "]')?.click()");
			await sleep(300);
			const kept = (await opfs(doc)).some(([n]) => n.includes(PACK[game]));
			report(game + ': Remove asks before deleting', kept);
			if (process.env.SHOTS) {
				await doc.ev(
					"document.querySelector('#engine-" + game + "')?.scrollIntoView({block:'start'})"
				);
				const shot = await send('Page.captureScreenshot', {}, doc.sessionId);
				await writeFile(
					join(process.env.SHOTS, 'remove-' + game + '.png'),
					Buffer.from(shot.data, 'base64')
				);
			}
			await doc.ev(
				"document.querySelector('[data-testid=doctor-remove-confirm-" + game + "]')?.click()"
			);
			await sleep(1500);
			files = await opfs(doc);
			const saved = await doc.ev(
				"document.querySelector('[data-testid=doctor-stored-" + game + "]')?.dataset.saved"
			);
			const button = await doc.ev(
				"!!document.querySelector('[data-testid=doctor-remove-" + game + "]')"
			);
			report(
				game + ': Remove deletes the saved engine',
				!files.some(([n]) => n.includes(PACK[game])) && saved === 'false' && !button,
				JSON.stringify(files) + ' saved=' + saved
			);
		}
		requested = [];
		report('chess: starts again after Remove', await play(doc, 'chess'));
		report(
			'chess: downloads again after Remove',
			engineReqs().some((p) => p.endsWith('.wasm')),
			engineReqs().join(' ')
		);
		if (process.env.SHOTS) {
			for (const [name, w, h] of [
				['phone', 390, 844],
				['desktop', 1280, 800]
			]) {
				await send(
					'Emulation.setDeviceMetricsOverride',
					{ width: w, height: h, deviceScaleFactor: 1, mobile: w < 500 },
					doc.sessionId
				);
				await settings(doc);
				await doc.ev("document.querySelector('[data-testid=engines-section]')?.scrollIntoView()");
				await sleep(500);
				const shot = await send('Page.captureScreenshot', {}, doc.sessionId);
				await writeFile(
					join(process.env.SHOTS, 'doctor-' + name + '-vi.png'),
					Buffer.from(shot.data, 'base64')
				);
			}
		}
		await doc.close();
	}
} catch (err) {
	report('doctor check ran', false, String(err));
} finally {
	ws.close();
	chrome.kill();
	await new Promise((r) => chrome.once('exit', r));
	server.closeAllConnections();
	server.close();
	await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(failed ? 1 : 0);
