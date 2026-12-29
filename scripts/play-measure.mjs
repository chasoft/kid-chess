#!/usr/bin/env node
// Play responsiveness on the production build (build/), CPU throttled, real GPU.
// Usage: KC_CPU=4 node scripts/play-measure.mjs [label]  -> one JSON line per game.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const label = process.argv[2] ?? 'run';
const CPU = Number(process.env.KC_CPU || 4);
const freePort = () =>
	new Promise((res) => {
		const s = createServer();
		s.listen(0, '127.0.0.1', () => {
			const p = s.address().port;
			s.close(() => res(p));
		});
	});
const [port, cdp] = [await freePort(), await freePort()];
const srv = spawn(process.execPath, ['scripts/serve-static.mjs', 'build', String(port)], {
	stdio: 'ignore'
});
const profile = await mkdtemp(join(tmpdir(), 'kc-startup-play-'));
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
const send = (method, params = {}, sessionId) =>
	new Promise((res) => {
		const i = ++id;
		pend.set(i, res);
		ws.send(JSON.stringify({ id: i, method, params, sessionId }));
	});

const OBS = `(() => {
  window.__p = { tasks: [], frames: [], renders: 0, loaf: [] };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__p.loaf.push([Math.round(e.startTime), Math.round(e.duration), e.scripts.map(x => [x.sourceURL.split('/').pop(), x.sourceFunctionName, x.invoker.slice(0, 40), Math.round(x.duration), Math.round(x.forcedStyleAndLayoutDuration)])]); }).observe({ type: 'long-animation-frame', buffered: true }); } catch (e) {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__p.tasks.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  const tick = (t) => { window.__p.frames.push(t); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const raf = window.requestAnimationFrame.bind(window);
})();`;

try {
	const { targetInfos } = await send('Target.getTargets');
	const { sessionId: s } = await send('Target.attachToTarget', {
		targetId: targetInfos.find((t) => t.type === 'page').targetId,
		flatten: true
	});
	await send(
		'Emulation.setDeviceMetricsOverride',
		{ width: 1024, height: 768, deviceScaleFactor: 1, mobile: false },
		s
	);
	const ev = async (x) =>
		(await send('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }, s))
			.result?.value;
	await send('Page.addScriptToEvaluateOnNewDocument', { source: OBS }, s);

	const games = [
		{ game: 'chess', from: 'e2', to: 'e4' },
		{ game: 'xiangqi', from: 'c3', to: 'c4' }
	];
	for (const g of games) {
		await send(
			'Page.navigate',
			{
				url: `http://127.0.0.1:${port}/?game=${g.game}&lang=vi&threats=${process.env.KC_THREATS || '1'}&sound=${process.env.KC_SOUND || '1'}`
			},
			s
		);
		for (let i = 0; i < 300; i++) {
			if (
				await ev(
					`document.querySelector('[data-testid=board-canvas]')?.dataset.boardReady === 'true'`
				)
			)
				break;
			await sleep(100);
		}
		await ev(OBS);
		await sleep(1500);
		await send('Emulation.setCPUThrottlingRate', { rate: CPU }, s);
		await sleep(300);
		const point = async (sq) => {
			const r = await send(
				'Runtime.evaluate',
				{
					expression: `(() => {
      const c = document.querySelector('[data-testid=board-canvas]');
      const r = c.getBoundingClientRect();
      const cell = +c.dataset.cell, pad = +c.dataset.pad, files = +c.dataset.files, ranks = +c.dataset.ranks;
      const flipped = c.dataset.flipped === 'true';
      let f = 'abcdefghi'.indexOf('${sq}'[0]);
      let k = +'${sq}'.slice(1) - (c.dataset.game === 'chess' ? 1 : 0);
      if (c.dataset.game === 'chess') k = +'${sq}'.slice(1) - 1;
      let x = pad + f * cell, y;
      if (c.dataset.game === 'chess') { y = pad + (ranks - 1 - k) * cell; x += cell / 2; y += cell / 2; }
      else { y = pad + (ranks - 1 - k) * cell; }
      if (flipped) { x = r.width - x; y = r.height - y; }
      return JSON.stringify({ x: r.left + x * (r.width / c.clientWidth || 1), y: r.top + y });
    })()`,
					returnByValue: true
				},
				s
			);
			if (r.exceptionDetails)
				console.log('POINTERR', JSON.stringify(r.exceptionDetails).slice(0, 400));
			return JSON.parse(r.result.value);
		};
		const click = async (sq) => {
			const p = await point(sq);
			for (const type of ['mousePressed', 'mouseReleased'])
				await send(
					'Input.dispatchMouseEvent',
					{ type, x: p.x, y: p.y, button: 'left', clickCount: 1 },
					s
				);
		};

		// Idle: count animation frames drawn by the renderer over 1.5 s.
		const idle0 = await ev(
			`+(document.querySelector('[data-testid=board-canvas]')?.dataset.renders ?? -1)`
		);
		const idleFrames = await ev(
			`new Promise((res) => { let n = 0; const orig = CanvasRenderingContext2D.prototype.drawImage; const t0 = performance.now(); const check = () => performance.now() - t0 > 1500 ? res(n) : requestAnimationFrame(check); requestAnimationFrame(check); })`
		);

		await ev(`window.__p.tasks = []; window.__p.mark = performance.now()`);
		let t0 = Date.now();
		await click(g.from);
		let sel = null;
		for (let i = 0; i < 200; i++) {
			if (
				await ev(
					`document.querySelector('[data-testid=board-canvas]').dataset.selected === '${g.from}'`
				)
			) {
				sel = Date.now() - t0;
				break;
			}
			await sleep(10);
		}
		const selTasks = await ev(`JSON.stringify(window.__p.tasks)`);

		await ev(`window.__p.tasks = []; window.__p.frames = []; window.__p.f0 = performance.now()`);
		t0 = Date.now();
		await click(g.to);
		let moved = null;
		for (let i = 0; i < 300; i++) {
			if (
				await ev(
					`(document.querySelector('[data-testid=move-history]')?.innerText || '').trim().length > 0 && !document.querySelector('[data-testid=empty-moves]')`
				)
			) {
				moved = Date.now() - t0;
				break;
			}
			await sleep(10);
		}
		await sleep(2500); // move animation plus the engine thinking
		const raw = await send(
			'Runtime.evaluate',
			{
				expression: `JSON.stringify({ tasks: window.__p.tasks, frames: window.__p.frames, f0: window.__p.f0, hist: document.querySelector('[data-testid=move-history]')?.innerText, loaf: window.__p.loaf, thinking: !!document.querySelector('[data-testid=thinking-badge]'), pill: document.querySelector('[data-testid=opponent-bar]')?.innerText })`,
				returnByValue: true
			},
			s
		);
		console.log('AFTER', JSON.stringify(raw).slice(0, 500));
		const after = JSON.parse(raw.result.value);
		const fr = after.frames;
		let dropped = 0,
			worst = 0;
		for (let i = 1; i < fr.length; i++) {
			const d = fr[i] - fr[i - 1];
			worst = Math.max(worst, d);
			if (d > 25) dropped++;
		}
		console.log(
			JSON.stringify({
				label,
				cpu: CPU,
				game: g.game,
				selectMs: sel,
				moveListedMs: moved,
				longestTaskMs: Math.max(0, ...after.tasks.map((t) => t[1])),
				tasks: after.tasks.filter((t) => t[1] > 50),
				frames: fr.length,
				droppedFrames: dropped,
				worstFrameGapMs: Math.round(worst),
				idleRenders:
					(await ev(
						`+(document.querySelector('[data-testid=board-canvas]')?.dataset.renders ?? -1)`
					)) - idle0,
				history: (after.hist || '').replace(/\s+/g, ' ').slice(0, 60),
				selectTasks: JSON.parse(selTasks),
				loaf: after.loaf
			})
		);
	}
} finally {
	try {
		process.kill(-chrome.pid);
	} catch {}
	srv.kill();
	ws.close();
	await sleep(300);
	await rm(profile, { recursive: true, force: true }).catch(() => {});
}
