#!/usr/bin/env node
// Builds the extra themes from scripts/theme-palettes.json (copied from chasoft/han-tu, src/data/themes.json).
// Usage: node scripts/build-themes.mjs
// Writes src/lib/theme-palettes.ts, src/routes/themes.css and the theme list in src/app.html.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import prettier from 'prettier';

const root = join(import.meta.dirname, '..');
const path = (file) => join(root, file);

const BASE_IDS = ['classic-wood', 'sunny-meadow', 'ocean-splash', 'space-explorer', 'dark-neon'];

// Display names for light/dark pairs, keyed by the dark palette id.
const PAIR_NAMES = {
	'han-tu-dark': 'Hán Tự',
	'atelier-cave': 'Atelier Cave',
	'atelier-dune': 'Atelier Dune',
	'atelier-forest': 'Atelier Forest',
	'atelier-heath': 'Atelier Heath',
	'atelier-lakeside': 'Atelier Lakeside',
	'atelier-seaside': 'Atelier Seaside',
	'ayu-dark': 'Ayu',
	'catppuccin-mocha': 'Catppuccin Mocha',
	'classic-dark': 'Classic',
	'everforest-dark-hard': 'Everforest Hard',
	'everforest-dark-soft': 'Everforest Soft',
	'flexoki-dark': 'Flexoki',
	'github-dark': 'GitHub',
	'github-dark-high-contrast': 'GitHub High Contrast',
	'google-dark': 'Google',
	'grayscale-dark': 'Grayscale',
	'gruvbox-dark-hard': 'Gruvbox',
	'gruvbox-material-dark-medium': 'Gruvbox Material',
	'horizon-dark': 'Horizon',
	'material-darker': 'Material',
	'neovim-dark': 'Neovim',
	nord: 'Nord',
	'onedark-dark': 'One',
	'oxocarbon-dark': 'Oxocarbon',
	'papercolor-dark': 'PaperColor',
	'rose-pine': 'Rosé Pine',
	'solarized-dark': 'Solarized',
	'tomorrow-night': 'Tomorrow'
};

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const hex = (channels) =>
	'#' + channels.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => hex(rgb(a).map((c, i) => c + (rgb(b)[i] - c) * t));
const rgba = (color, alpha) => `rgba(${rgb(color).join(', ')}, ${alpha})`;
const luminance = (color) => {
	const [r, g, b] = rgb(color).map((c) => {
		const s = c / 255;
		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
	const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
	return (hi + 0.05) / (lo + 0.05);
};

/** Move `color` toward `target` until it reads on every background. */
function readable(color, backgrounds, target, ratio = 4.6) {
	for (let t = 0; t <= 1; t += 0.04) {
		const next = mix(color, target, t);
		if (backgrounds.every((bg) => contrast(next, bg) >= ratio)) return next;
	}
	return target;
}

const inkOn = (color) =>
	contrast(color, '#ffffff') >= contrast(color, '#111111') ? '#ffffff' : '#111111';

function hueSat(color) {
	const [r, g, b] = rgb(color).map((c) => c / 255);
	const max = Math.max(r, g, b);
	const d = max - Math.min(r, g, b);
	if (!d) return [0, 0];
	const h = max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
	return [(h * 60) % 360, d / (1 - Math.abs(max + (max - d) - 1))];
}

function hsl(h, s, l) {
	const a = s * Math.min(l, 1 - l);
	return hex(
		[0, 8, 4].map((n) => {
			const k = (n + h / 30) % 12;
			return 255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
		})
	);
}

/** Board colours keep the accent's hue at fixed lightness, so pieces always read. */
function boardVars(accent) {
	const [h, sat] = hueSat(accent);
	const c = (max, l) => hsl(h, Math.min(sat, max), l);
	return {
		'--board-light': c(0.4, 0.87),
		'--board-dark': c(0.36, 0.53),
		'--board-line': c(0.35, 0.23),
		'--board-frame': rgba(c(0.35, 0.23), 0.28),
		'--xq-board': c(0.48, 0.86),
		'--xq-board-2': c(0.46, 0.79),
		'--xq-grain': c(0.4, 0.52),
		'--xq-line': c(0.4, 0.16),
		'--xq-frame': c(0.36, 0.4),
		'--xq-rim': c(0.38, 0.33),
		'--xq-red': '#b51d1d',
		'--xq-black': '#18232c'
	};
}

function accentVars(accent, mode, backgrounds) {
	const color = readable(accent, backgrounds, mode === 'dark' ? '#ffffff' : '#000000');
	const ink = inkOn(color);
	return {
		'--accent': color,
		'--accent-hover': mix(color, ink === '#ffffff' ? '#000000' : '#ffffff', 0.18),
		'--accent-soft': rgba(color, mode === 'dark' ? 0.16 : 0.12),
		'--accent-text': ink
	};
}

function chromeVars(p) {
	const extreme = p.mode === 'dark' ? '#ffffff' : '#000000';
	const text = readable(p.text, [p.bg, p.surface], extreme, 7);
	// Some palettes have a rail colour far from their background; keep it close enough to read on.
	const rail = contrast(p.muted, text) >= 5.5 ? p.muted : mix(p.bg, text, 0.04);
	const surface2 = mix(p.surface, text, 0.05);
	const hover = mix(p.surface, text, 0.1);
	const backgrounds = [p.bg, rail, p.surface, surface2, hover];
	return {
		'--bg': p.bg,
		'--rail': rail,
		'--surface': p.surface,
		'--surface-2': surface2,
		'--surface-hover': hover,
		'--text': text,
		'--muted': readable(p.dimText, backgrounds, text),
		'--border': rgba(text, 0.11),
		'--border-strong': rgba(text, 0.2),
		'--danger': readable(p.danger, [p.bg, p.surface], extreme),
		'--ok': readable(p.jade, [p.bg, p.surface], extreme, 3),
		...accentVars(p.accent, p.mode, [p.bg, p.surface, surface2])
	};
}

/** The surfaces layout.css uses when a palette has no variant for a mode. */
const DEFAULT_SURFACES = {
	light: ['#fbf6ec', '#ffffff', '#f1f3f6'],
	dark: ['#0f172a', '#1b202b', '#242a38']
};

const source = JSON.parse(await readFile(path('scripts/theme-palettes.json'), 'utf8'));
const byId = new Map(source.themes.map((p) => [p.id, p]));
const paired = new Set(source.pairs.flat());
const families = [
	...source.pairs.map(([dark, light]) => {
		const name = PAIR_NAMES[dark];
		if (!name) throw new Error(`no name for the pair ${dark}`);
		const id = dark === 'han-tu-dark' ? 'han-tu' : dark.replace(/-(dark|night|darker)\b/, '');
		return { id, name, light: byId.get(light), dark: byId.get(dark) };
	}),
	...source.themes
		.filter((p) => !paired.has(p.id))
		.map((p) => ({ id: p.id, name: p.name, [p.mode]: p }))
].sort((a, b) => a.name.localeCompare(b.name, 'en'));

const ids = new Set(BASE_IDS);
for (const { id } of families) {
	if (ids.has(id)) throw new Error(`duplicate theme id ${id}`);
	ids.add(id);
}

const block = (selector, vars) =>
	`${selector} {\n${Object.entries(vars)
		.map(([k, v]) => `\t${k}: ${v};`)
		.join('\n')}\n}\n`;

const css = ['/* Generated by scripts/build-themes.mjs. Do not edit. */\n'];
const entries = [];
for (const family of families) {
	const native = family.light ?? family.dark;
	css.push(block(`html[data-theme='${family.id}']`, boardVars(native.accent)));
	const swatches = {};
	for (const mode of ['light', 'dark']) {
		const palette = family[mode];
		const vars = palette
			? chromeVars(palette)
			: accentVars(native.accent, mode, DEFAULT_SURFACES[mode]);
		css.push(block(`html[data-theme='${family.id}'][data-resolved-mode='${mode}']`, vars));
		if (!palette) continue;
		const board = boardVars(native.accent);
		swatches[mode] = [palette.bg, board['--board-light'], board['--board-dark'], vars['--accent']];
	}
	entries.push({ id: family.id, name: family.name, swatches });
}

const ts = `// Generated by scripts/build-themes.mjs. Do not edit.
export const PALETTE_IDS = ${JSON.stringify(families.map((f) => f.id))} as const;

export interface PaletteTheme {
	id: (typeof PALETTE_IDS)[number];
	name: string;
	/** [background, light square, dark square, accent] for each mode the palette has. */
	swatches: {
		light?: [string, string, string, string];
		dark?: [string, string, string, string];
	};
}

export const PALETTE_THEMES: PaletteTheme[] = ${JSON.stringify(entries)};
`;

const html = await readFile(path('src/app.html'), 'utf8');
const list = /var themes = \[[^\]]*\];/;
if (!list.test(html)) throw new Error('theme list not found in src/app.html');

for (const [file, text] of [
	['src/lib/theme-palettes.ts', ts],
	['src/routes/themes.css', css.join('\n')],
	['src/app.html', html.replace(list, `var themes = ${JSON.stringify([...ids])};`)]
]) {
	const options = await prettier.resolveConfig(path(file));
	await writeFile(path(file), await prettier.format(text, { ...options, filepath: path(file) }));
}
console.log(`${ids.size} themes`);
