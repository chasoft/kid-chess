#!/usr/bin/env node
// Settings sections: phone list and screens, wide two panes, URL param, Back, arrow keys, scrolling.
// Usage: node scripts/settings-sections-check.mjs [baseUrl]   (serves build/ when no url is given)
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
const session = 'kc-sections-' + process.pid;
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
const check = (name, ok, detail = '') => {
	console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : ' ' + detail));
	if (!ok) failed++;
};
const open = async (path, w = 1280, h = 800) => {
	await ab('set', 'viewport', String(w), String(h));
	await ab('open', base + path);
	await sleep(1500);
};
const click = async (testid) => {
	await ab('click', `[data-testid=${testid}]`);
	await sleep(600);
};
const state = () =>
	ev(`(() => {
	const detail = document.querySelector('[data-testid=settings-detail]');
	return { tab: new URLSearchParams(location.search).get('tab'), section: detail?.dataset.section ?? null,
		list: document.querySelector('[data-testid=settings-nav]').checkVisibility(),
		current: document.querySelector('[data-testid=settings-nav] [aria-current=page]')?.dataset.testid ?? null,
		focus: document.activeElement?.dataset.testid ?? null };
})()`);

try {
	await open('/settings?lang=vi');
	let s = await state();
	check(
		'wide: list beside General',
		s.list && s.section === 'general' && s.current === 'settings-nav-general'
	);
	await open('/settings?lang=vi&tab=bogus');
	check('wide: unknown section shows General', (await state()).section === 'general');

	await click('settings-nav-theme');
	s = await state();
	check('wide: choosing a section sets the URL', s.tab === 'theme' && s.section === 'theme');
	await ab('reload');
	await sleep(1500);
	check('section survives reload', (await state()).section === 'theme');
	await click('theme-ocean-splash');
	check(
		'changing a setting keeps the section',
		(await state()).section === 'theme' &&
			(await ev("location.search.includes('theme=ocean-splash')")) === true
	);
	const previews = async (section, w, h) => {
		await open('/settings?lang=en&tab=' + section, w, h);
		return ev(
			"[...document.querySelectorAll('.style-grid .theme-card > :first-child')].every(e => e.getBoundingClientRect().width >= 100)"
		);
	};
	for (const section of ['theme', 'chess', 'xiangqi']) {
		check(`wide: ${section} previews are visible`, (await previews(section, 1280, 800)) === true);
		check(`phone: ${section} previews are visible`, (await previews(section, 390, 844)) === true);
	}
	await open('/settings?lang=vi&tab=theme');
	await click('settings-nav-board');
	await ab('back');
	await sleep(800);
	check('wide: browser Back returns to the previous section', (await state()).section === 'theme');

	await ab('focus', '[data-testid=settings-nav-theme]');
	await ab('press', 'ArrowDown');
	check('ArrowDown moves to the next row', (await state()).focus === 'settings-nav-chess');
	await ab('press', 'Enter');
	await sleep(600);
	s = await state();
	check(
		'Enter opens it and keeps focus',
		s.section === 'chess' && s.focus === 'settings-nav-chess'
	);

	await open('/settings?lang=vi&tab=xiangqi', 1024, 600);
	const r = await ev(`(() => {
		const sc = document.querySelector('.page-scroll'); const nav = document.querySelector('[data-testid=settings-nav]');
		const top = nav.getBoundingClientRect().top; sc.scrollTop = sc.scrollHeight;
		return { moved: Math.abs(nav.getBoundingClientRect().top - top) > 1, scrolls: sc.scrollHeight > sc.clientHeight,
			page: document.documentElement.scrollHeight - innerHeight };
	})()`);
	check('wide: content scrolls apart from the list', r.scrolls && !r.moved && r.page <= 0);

	await click('settings-nav-app');
	await ab('click', '.rail a[href^="/settings"]');
	await sleep(800);
	check('the Settings nav link drops the section', (await state()).tab === null);
	await click('settings-nav-app');
	await ab('click', '.rail a[href^="/progress"]');
	await sleep(800);
	check(
		'leaving Settings drops the section from the URL',
		(await ev("location.pathname === '/progress' && !location.search.includes('tab=')")) === true
	);

	await open('/settings?lang=en', 390, 844);
	s = await state();
	check('phone: opens on the list', s.list && s.section === null);
	const heights = await ev(
		"[...document.querySelectorAll('[data-testid=settings-nav] .s-row')].map(e => e.getBoundingClientRect().height)"
	);
	check(
		'phone: rows are at least 44px tall',
		heights.every((h) => h >= 44)
	);
	await click('settings-nav-board');
	s = await state();
	check('phone: a section takes the whole screen', s.tab === 'board' && !s.list);
	await ab('back');
	await sleep(800);
	s = await state();
	check('phone: browser Back returns to the list', s.list && s.section === null && s.tab === null);
	check('phone: focus returns to the opened row', s.focus === 'settings-nav-board');
	await click('settings-nav-language');
	check('phone: Language has its own screen', (await state()).section === 'language');
	await click('locale-vi');
	await click('settings-back');
	s = await state();
	check('phone: the back button returns to the list', s.list && s.section === null);
	check(
		'phone: switching EN => VI and going back keeps Vietnamese in the list',
		(await ev(
			"document.documentElement.lang === 'vi' && !location.search.includes('lang=en') && document.querySelector('[data-testid=settings-nav-language]')?.textContent.includes('Ngôn ngữ')"
		)) === true
	);

	await open('/progress?lang=en', 1280, 800);
	await ab('click', '.rail a[href^="/settings"]');
	await sleep(800);
	await click('locale-vi');
	await ab('back');
	await sleep(800);
	check(
		'wide: switching EN => VI in Settings and pressing browser Back keeps Vietnamese on the previous page',
		(await ev(
			"location.pathname === '/progress' && document.documentElement.lang === 'vi' && !location.search.includes('lang=en') && [...document.querySelectorAll('.rail-item span')].map((x) => x.textContent.trim()).join('|') === 'Chơi|Thư viện|Tiến bộ|Hồ sơ|Cài đặt'"
		)) === true
	);

	await open('/settings?lang=en&tab=chess', 390, 844);
	await click('settings-back');
	s = await state();
	check('phone: back from a direct link shows the list', s.list && s.tab === null);
	check(
		'phone: no horizontal overflow',
		(await ev('document.documentElement.scrollWidth <= innerWidth')) === true
	);

	await open('/settings?lang=en&tab=about');
	check(
		'About shows the name, version and author',
		(await ev(
			"(() => { const d = document.querySelector('[data-testid=settings-detail]'); return d.textContent.includes('aChess') && d.textContent.includes('Brian Cao') && !!d.querySelector('[data-testid=app-version]') && !document.querySelector('[data-testid=settings-nav] ~ * [data-testid=app-version]'); })()"
		)) === true
	);

	for (const section of ['general', 'theme', 'board', 'rules', 'engines', 'app', 'about']) {
		await open('/settings?lang=vi&tab=' + section);
		const bold = await ev(`(() => {
			document.querySelectorAll('details').forEach((d) => (d.open = true));
			return [...document.querySelectorAll('.settings-page *')]
				.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()))
				.filter((e) => +getComputedStyle(e).fontWeight > 400)
				.map((e) => e.tagName + '.' + e.className).join(' ');
		})()`);
		check(`${section}: no bold text`, bold === '', String(bold));
	}

	await open('/settings?lang=vi&tab=engines&scheme=dark');
	check(
		'dark mode renders the engines section',
		(await ev(
			"document.documentElement.dataset.resolvedMode === 'dark' && !!document.querySelector('[data-testid=engine-info-chess]')"
		)) === true
	);
} finally {
	await ab('close');
	srv?.kill();
}
console.log(failed ? `FAIL settings sections: ${failed}` : 'PASS settings sections');
process.exit(failed ? 1 : 0);
