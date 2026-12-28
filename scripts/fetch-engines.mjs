// Fetch the pinned engine assets into static/engines (git-ignored) before dev/build.
// Stockfish 19 Lite comes from the npm `stockfish` package; Pikafish L1=256 comes from
// the pikafish-js GitHub releases and is checked against pinned SHA-256 hashes.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(new URL(import.meta.url).pathname), '..');
const sfBin = join(dirname(require.resolve('stockfish/package.json')), 'bin');
const sfOut = join(root, 'static/engines/stockfish');
const pikaOut = join(root, 'static/engines/pikafish');

const RELEASE = 'https://github.com/Maicarons/pikafish-js/releases/download/v1.0.0/';
const NETWORKS = 'https://github.com/Maicarons/pikafish-js/releases/download/networks/';
const PIKA = [
	[
		'w256-threads-simd.pikafish.js',
		RELEASE,
		'f7bed4bee1f167271122f523781c7495097a19cc5c5924f42c68c62ae7709cda'
	],
	[
		'w256-threads-simd.pikafish.wasm',
		RELEASE,
		'475717a478f7d4f9b979f2351d79449819b11ea0e442933031d59e9010cbe367'
	],
	[
		'w256-single-simd.pikafish.js',
		RELEASE,
		'f12b9f63b068a0b36f1c8274138f76d1ed09faecdd8b44b4edd17eecb4d321f7'
	],
	[
		'w256-single-simd.pikafish.wasm',
		RELEASE,
		'447f74b6257bf6d148956844044969a74d30a094221391e5cd5304e43a61bc62'
	],
	[
		'w256-single-nosimd.pikafish.js',
		RELEASE,
		'f12b9f63b068a0b36f1c8274138f76d1ed09faecdd8b44b4edd17eecb4d321f7'
	],
	[
		'w256-single-nosimd.pikafish.wasm',
		RELEASE,
		'8143e1f3087ceb082099d18ebc7800dd65cfd9e571333042c087e73369d26825'
	],
	[
		'pikafish-w256.nnue',
		NETWORKS,
		'316da3939d66edacc730a313a1bdddb0619ad1b8158b1dc5bd8244af335c552b'
	]
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

async function matches(path, hash) {
	try {
		return sha256(await readFile(path)) === hash;
	} catch {
		return false;
	}
}

await mkdir(sfOut, { recursive: true });
await mkdir(pikaOut, { recursive: true });

for (const name of [
	'stockfish-19-lite.js',
	'stockfish-19-lite.wasm',
	'stockfish-19-lite-single.js',
	'stockfish-19-lite-single.wasm'
]) {
	await copyFile(join(sfBin, name), join(sfOut, name));
}

for (const [name, base, hash] of PIKA) {
	const out = join(pikaOut, name);
	if (await matches(out, hash)) continue;
	let ok = false;
	for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
		const res = await fetch(base + name);
		if (!res.ok) continue;
		const buf = Buffer.from(await res.arrayBuffer());
		if (sha256(buf) !== hash) throw new Error(`Checksum mismatch for ${name}`);
		await writeFile(out, buf);
		ok = true;
	}
	if (!ok) throw new Error(`Could not download ${name}`);
}

console.log('engine assets ready in static/engines');
