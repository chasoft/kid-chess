#!/usr/bin/env node
// Settings tabs: URL param, only the active tab rendered, arrow keys, fixed tab bar, doctor link.
// Usage: node scripts/settings-tabs-check.mjs [baseUrl]   (serves build/ when no url is given)
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';

const freePort = () =>
	new Promise((res) => {
		const s = createServer();
		s.listen(0, '127.0.0.1', () => {
			const p = s.address().port;
			s.close(() => res(p));
		});
	});
let base = process.argv[2];
let srv;
if (!base) {
	const port = await freePort();
	srv = spawn(process.execPath, ['scripts/serve-static.mjs', 'build', String(port)], {
		stdio: 'ignore'
	});
	base = 'http://127.0.0.1:' + port;
}
const env = {
	...process.env,
	AGENT_BROWSER_ARGS: process.env.AGENT_BROWSER_ARGS ?? '--no-sandbox'
};
const session = 'kc-tabs-' + process.pid;
const ab = (...args) =>
	new Promise((res) => {
		const p = spawn('agent-browser', ['--session', session, ...args], { env });
		let out = '';
		p.stdout.on('data', (d) => (out += d));
		p.on('close', () => res(out.trim()));
	});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ev = async (js) => {
	const out = await ab('eval', js);
	let v = out;
	for (let i = 0; i < 2 && typeof v === 'string'; i++) {
		try {
			v = JSON.parse(v);
		} catch {
			break;
		}
	}
	return v;
};
let failed = 0;
const check = (name, ok) => {
	console.log((ok ? 'PASS ' : 'FAIL ') + name);
	if (!ok) failed++;
};
const open = async (path, w = 1024, h = 768) => {
	await ab('set', 'viewport', String(w), String(h));
	await ab('open', base + path);
	await sleep(1500);
};
const state = () =>
	ev(`(() => {
	const tabs = [...document.querySelectorAll('[role=tablist] [role=tab]')];
	const sel = tabs.find(t => t.getAttribute('aria-selected') === 'true');
	const panel = document.querySelector('[role=tabpanel]');
	return { tab: new URLSearchParams(location.search).get('tab'), selected: sel?.dataset.testid ?? null,
		tabs: tabs.length, labelled: panel?.getAttribute('aria-labelledby') === sel?.id,
		language: !!document.querySelector('[data-testid=language-section]'),
		appearance: !!document.querySelector('[data-testid=color-mode-section]'),
		engines: !!document.querySelector('[data-testid=engine-info-chess]'),
		focus: document.activeElement?.dataset.testid ?? null };
})()`);
const only = (s, which) =>
	['language', 'appearance', 'engines'].every((k) => s[k] === (k === which));

try {
	await open('/settings?lang=vi');
	let s = await state();
	check(
		'missing tab shows General only',
		s.tabs === 3 && s.selected === 'settings-tab-general' && only(s, 'language') && s.labelled
	);
	await open('/settings?lang=vi&tab=bogus');
	s = await state();
	check(
		'invalid tab shows General only',
		s.selected === 'settings-tab-general' && only(s, 'language')
	);

	await ab('click', '[data-testid=settings-tab-appearance]');
	await sleep(1000);
	s = await state();
	check(
		'clicking Appearance sets tab=appearance and renders only it',
		s.tab === 'appearance' && s.selected === 'settings-tab-appearance' && only(s, 'appearance')
	);
	await ab('reload');
	await sleep(1500);
	s = await state();
	check('tab survives reload', s.tab === 'appearance' && only(s, 'appearance'));

	await ab('click', '[data-testid=theme-ocean-splash]');
	await sleep(400);
	s = await state();
	check(
		'changing a setting keeps the tab',
		s.tab === 'appearance' && (await ev("location.search.includes('theme=ocean-splash')")) === true
	);

	await ab('focus', '[data-testid=settings-tab-appearance]');
	await ab('press', 'ArrowRight');
	await sleep(400);
	s = await state();
	check(
		'ArrowRight moves to Engines and focuses it',
		s.tab === 'engines' && only(s, 'engines') && s.focus === 'settings-tab-engines'
	);
	await ab('press', 'ArrowRight');
	await sleep(400);
	s = await state();
	check(
		'ArrowRight wraps to General',
		s.selected === 'settings-tab-general' && only(s, 'language') && s.tab === null
	);
	await ab('press', 'End');
	await sleep(400);
	s = await state();
	check('End selects Engines', s.tab === 'engines' && only(s, 'engines'));
	await ab('press', 'ArrowLeft');
	await sleep(400);
	s = await state();
	check('ArrowLeft moves to Appearance', s.tab === 'appearance');

	for (const [w, h] of [
		[1024, 768],
		[390, 844]
	]) {
		await open('/settings?lang=vi&tab=appearance', w, h);
		const r = await ev(`(() => {
			const sc = document.querySelector('.page-scroll'); const bar = document.querySelector('[role=tablist]');
			const top0 = bar.getBoundingClientRect().top; sc.scrollTop = sc.scrollHeight; const top1 = bar.getBoundingClientRect().top;
			const tabs = [...document.querySelectorAll('[role=tab]')].map(t => Math.round(t.getBoundingClientRect().height));
			return { moved: Math.abs(top1 - top0) > 1, over: sc.scrollHeight - sc.clientHeight, page: document.documentElement.scrollHeight - innerHeight, tabs };
		})()`);
		check(
			`${w}x${h}: tab bar stays fixed while the body scrolls`,
			r.moved === false && r.page <= 0
		);
		check(
			`${w}x${h}: tabs are at least 44px tall`,
			r.tabs.every((t) => t >= 44)
		);
		if (w === 1024) {
			const a = await ev(`(() => {
				const ids = ['xiangqi-piece-style-section', 'xiangqi-board-style-section'];
				const grid = document.querySelector('.appearance-grid');
				const g = grid.getBoundingClientRect();
				const [p, b] = ids.map((id) => document.querySelector('[data-testid=' + id + ']').getBoundingClientRect());
				const sc = document.querySelector('.page-scroll');
				return { separate: b.top >= p.bottom - 1, fill: [p, b].every((r) => r.width >= g.width - 2), bodyScrolls: sc.scrollHeight > sc.clientHeight, page: document.documentElement.scrollHeight - innerHeight };
			})()`);
			check(
				'1024x768: xiangqi piece and board styles are separate full-width rows',
				a.separate && a.fill,
				JSON.stringify(a)
			);
			check(
				'1024x768: settings body scrolls, no outer page scrollbar',
				a.bodyScrolls && a.page <= 0,
				JSON.stringify(a)
			);
		}
	}

	await open('/settings?lang=vi&tab=engines&scheme=dark');
	check(
		'dark mode renders the engines tab',
		(await ev('document.documentElement.dataset.resolvedMode')) === 'dark' &&
			only(await state(), 'engines')
	);
	await open('/settings?lang=en&tab=engines');
	check(
		'English tab labels',
		(await ev(
			"[...document.querySelectorAll('[role=tab]')].map(t => t.textContent.trim()).join('|')"
		)) === 'General|Appearance|Engines'
	);
} finally {
	await ab('close');
	srv?.kill();
}
console.log(failed ? `FAIL settings tabs: ${failed}` : 'PASS settings tabs');
process.exit(failed ? 1 : 0);
