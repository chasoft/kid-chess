// Checks the fun UI: nav item colors, text contrast >= 4.5:1, no horizontal overflow.
// Usage (after a build, with the app served): node scripts/fun-ui-check.mjs http://127.0.0.1:4187
import { spawnSync } from 'node:child_process';

const base = process.argv[2] ?? 'http://127.0.0.1:4187';
const session = 'fun-ui-check';
let fails = 0;
function br(...args) {
	const r = spawnSync('agent-browser', ['--session', session, ...args], { encoding: 'utf8' });
	return (r.stdout ?? '').trim();
}
function ev(js) {
	const out = br('eval', js);
	try {
		return JSON.parse(JSON.parse(out));
	} catch {
		try {
			return JSON.parse(out);
		} catch {
			return out;
		}
	}
}
function check(name, ok, detail = '') {
	console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' ' + detail : ''));
	if (!ok) fails++;
}

const probe = `(() => {
	const lum = (c) => {
		const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
		return 0.2126 * r + 0.7152 * g + 0.0722 * b;
	};
	const parse = (s) => (s.match(/[\\d.]+/g) ?? []).map(Number);
	const bgOf = (el) => {
		let n = el;
		while (n) {
			const c = parse(getComputedStyle(n).backgroundColor);
			if (c.length >= 3 && (c[3] === undefined || c[3] > 0.9)) return c;
			n = n.parentElement;
		}
		return [255, 255, 255];
	};
	const items = [...document.querySelectorAll('.rail-item, .tabbar .tab')].filter((e) => e.getBoundingClientRect().width > 0);
	const rows = items.map((e) => {
		const fg = parse(getComputedStyle(e).color);
		// Active tab background is a translucent tint over the page background.
		let bg = bgOf(e);
		const own = parse(getComputedStyle(e).backgroundColor);
		if (own.length === 4 && own[3] > 0 && own[3] < 1) bg = bg.map((v, i) => own[i] * own[3] + v * (1 - own[3]));
		const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x);
		return { label: e.textContent.trim(), color: getComputedStyle(e).color, ratio: Math.round(((a + 0.05) / (b + 0.05)) * 100) / 100 };
	});
	const overflow = document.documentElement.scrollWidth > window.innerWidth || document.body.scrollWidth > window.innerWidth;
	const badges = [...document.querySelectorAll('.badge-lvl')].map((e) => Math.round(e.getBoundingClientRect().width));
	const ladderOverflow = [...document.querySelectorAll('[data-testid=ladders] .tile')].some((e) => e.scrollWidth > e.clientWidth + 1);
	const icons = [...document.querySelectorAll('.rail-item .nav-icon, .tabbar .nav-icon')].filter((e) => e.getBoundingClientRect().width > 0).map((e) => { const r = e.getBoundingClientRect(); const b = e.getBBox(); const vb = e.viewBox.baseVal; return Math.round(Math.max(b.width / vb.width, b.height / vb.height) * r.width); });
	const xq = [...document.querySelectorAll('.tile-name')].find((e) => e.closest('[data-testid=ladder-xiangqi]'));	const xqWrap = xq ? xq.getBoundingClientRect().height > parseFloat(getComputedStyle(xq).fontSize) * 2 : false;
	return JSON.stringify({ rows, overflow, badges, ladderOverflow, icons, xqWrap, mode: document.documentElement.dataset.resolvedMode });
})()`;

br('close');
for (const [vp, w, h] of [
	['desktop', 1280, 800],
	['phone', 390, 844]
]) {
	br('open', base + '/progress?lang=vi');
	br('set', 'viewport', String(w), String(h));
	for (const mode of ['light', 'dark']) {
		br('set', 'media', mode);
		for (const path of ['/progress?lang=vi', '/library?lang=vi', '/settings?lang=vi']) {
			br('open', base + path);
			br('wait', '1200');
			const r = ev(probe);
			const tag = vp + ' ' + mode + ' ' + path.split('?')[0];
			if (!r || !r.rows) {
				check(tag + ' probe', false, String(r).slice(0, 120));
				continue;
			}
			const colors = new Set(r.rows.map((x) => x.color));
			check(
				tag + ' nav items colored distinctly',
				r.rows.length === 5 && colors.size === 5,
				colors.size + ' colors'
			);
			const low = r.rows.filter((x) => x.ratio < 4.5);
			check(
				tag + ' nav contrast >= 4.5',
				low.length === 0,
				low.map((x) => x.label + ' ' + x.ratio).join(', ') ||
					'min ' + Math.min(...r.rows.map((x) => x.ratio))
			);
			check(tag + ' no horizontal overflow', !r.overflow && !r.ladderOverflow);
			const want = vp === 'desktop' ? 26 : 24;
			check(
				tag + ' nav icons drawn ~' + want + 'px',
				r.icons.length === 5 && r.icons.every((v) => v >= want - 2),
				r.icons.join(',')
			);
			if (vp === 'desktop' && path.startsWith('/progress'))
				check(tag + ' Co Tuong label on one line', !r.xqWrap);
			if (path.startsWith('/progress') && r.badges.length)
				check(
					tag + ' level faces >= 40px',
					r.badges.every((b) => b >= 40),
					r.badges.join(',')
				);
		}
	}
}
br('close');
console.log(fails ? 'FAIL ' + fails : 'PASS all');
process.exit(fails ? 1 : 0);
