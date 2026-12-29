// Fails on CSS that makes the browser redo layout or blur pixels every frame:
// backdrop-filter, transition: all, and transitions/keyframes on layout properties.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const LAYOUT_PROP = /^(width|height|top|left|right|bottom|margin|padding)(-|$)/;
const problems = [];

function files(dir) {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return files(path);
		return /\.(css|svelte|html)$/.test(name) ? [path] : [];
	});
}

for (const file of files('src')) {
	const text = readFileSync(file, 'utf8');
	const lineOf = (index) => text.slice(0, index).split('\n').length;
	for (const m of text.matchAll(/backdrop-filter\s*:/g))
		problems.push(`${file}:${lineOf(m.index)} backdrop-filter`);
	for (const m of text.matchAll(/transition\s*:\s*([^;]+);/g)) {
		for (const part of m[1].split(',')) {
			const p = part.trim().split(/\s+/)[0];
			if (p === 'all') problems.push(`${file}:${lineOf(m.index)} transition: all`);
			else if (LAYOUT_PROP.test(p))
				problems.push(`${file}:${lineOf(m.index)} transition of layout property ${p}`);
		}
	}
	for (const m of text.matchAll(/@keyframes[^{]+\{/g)) {
		let depth = 1;
		let i = m.index + m[0].length;
		while (i < text.length && depth > 0) {
			if (text[i] === '{') depth++;
			else if (text[i] === '}') depth--;
			i++;
		}
		const body = text.slice(m.index, i);
		for (const d of body.matchAll(
			/[;{\s](width|height|top|left|right|bottom|margin|padding)(-[a-z]+)?\s*:/g
		))
			problems.push(`${file}:${lineOf(m.index)} keyframes animate layout property ${d[1]}`);
	}
}

if (problems.length) {
	console.log(problems.join('\n'));
	process.exit(1);
}
console.log('css guard ok');
