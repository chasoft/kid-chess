#!/usr/bin/env node
// Regression check for startup: size budget, loader markup, cached shell, engine cache, limits.
// Runs the production build in build/. Prints PASS/FAIL lines and exits non-zero on failure.
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let failed = 0;
const check = (name, ok, detail = '') => {
	console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ' (' + detail + ')' : ''}`);
	if (!ok) failed = 1;
};

const html = readFileSync('build/index.html', 'utf8');
const files = [...new Set(html.match(/_app\/immutable\/[^"' ]+?\.(?:js|css)/g) ?? [])];
const bytes = files.reduce((n, f) => n + statSync(join('build', f)).size, 0);
const BUDGET = 360 * 1024;
check(
	'startup JS/CSS referenced by index.html within budget',
	bytes <= BUDGET,
	`${Math.round(bytes / 1024)} KB of ${BUDGET / 1024} KB`
);

check(
	'loader markup has progress, status role and retry',
	/id="boot-loader"/.test(html) &&
		/role="status"/.test(html) &&
		/boot-retry/.test(html) &&
		/boot-progress/.test(html)
);

const sw = readdirSync('build')
	.filter((f) => f === 'service-worker.js')
	.map((f) => readFileSync(join('build', f), 'utf8'))
	.join('');
check('service worker leaves engine files to OPFS', !/kid-chess-engines-/.test(sw));

// Limits sit above the measured numbers with headroom; they catch regressions, not the goals.
const LIMITS = {
	slow: {
		'first-visit': { usable: 5500, longest: 900 },
		'second-visit': { usable: 1600, longest: 600 },
		'second-visit-stalled-network': { usable: 2500, longest: 700 }
	},
	normal: {
		'first-visit': { usable: 2000, longest: 800 },
		'second-visit': { usable: 900, longest: 500 },
		'second-visit-stalled-network': { usable: 1200, longest: 500 }
	}
};

for (const [mode, env] of [
	['slow', {}],
	['normal', { KC_CPU: '1', KC_NET: 'none' }]
]) {
	const run = spawnSync(process.execPath, ['scripts/startup-measure.mjs', 'verify-' + mode], {
		env: { ...process.env, KC_CPU: undefined, KC_NET: undefined, ...env },
		encoding: 'utf8',
		timeout: 240000
	});
	const cacheLine = (run.stdout || '').split('\n').find((l) => l.startsWith('CACHES '));
	if (mode === 'slow') {
		const caches = cacheLine ? JSON.parse(cacheLine.slice(7)) : [];
		const copies = caches.filter(
			([k]) => k.startsWith('kid-chess-engines-') || k === 'pikafish-net-v1'
		);
		check(
			'no duplicate engine copies in Cache Storage',
			copies.length === 0,
			JSON.stringify(caches)
		);
		const opfsLine = (run.stdout || '').split('\n').find((l) => l.startsWith('OPFS '));
		const opfs = opfsLine ? JSON.parse(opfsLine.slice(5)) : [];
		const stored = opfs.filter(([n]) => n.startsWith('kid-chess-engines/'));
		check('engine files are stored in OPFS', stored.length > 0, JSON.stringify(stored));
	}
	const rows = (run.stdout || '')
		.split('\n')
		.filter((l) => l.startsWith('{'))
		.map((l) => JSON.parse(l));
	for (const [scenario, limit] of Object.entries(LIMITS[mode])) {
		const row = rows.find((r) => r.scenario === scenario);
		const usable = row?.boardUsableMs;
		const longest = row?.longestTaskMs;
		const opened = row && !row.openedWithinMs;
		check(
			`${mode} ${scenario}: board usable <= ${limit.usable} ms, longest task <= ${limit.longest} ms`,
			!!row && opened && usable != null && usable <= limit.usable && longest <= limit.longest,
			row
				? `usable ${usable}, longest ${longest}${row.openedWithinMs ? ', did not open' : ''}`
				: 'no result'
		);
	}
}
process.exit(failed);
