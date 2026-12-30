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
const jieqiOut = join(root, 'static/engines/jieqi');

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
await mkdir(jieqiOut, { recursive: true });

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

// PikaJieQi browser build (GPL-3.0) for Cờ Úp, from the pinned release tarball.
const JIEQI_URL =
	'https://github.com/brianhliou/pikafish-jieqi-wasm/releases/download/mistboard-2026-09-20/pikajieqi-wasm.tar.gz';
const JIEQI_TAR_SHA = 'dfcc6c5b2d3ffed424b536ec54b3a7a1e36501412293e38816be3ff37c4c4bae';
const JIEQI = {
	'worker.js': 'bc9941543e507d6ee5418b8211a9acb670b7765d5cf211d63cf5beac2a6b8061',
	'pikajieqi.js': 'ccde2ff4a842c4f5a6d0b867b57875f5614728cf558852a1857b153563a81c5d',
	'pikajieqi.wasm': 'dfb31ea18d8b435ef49cf2f2631ed9d6f80e70513e6a70eda1e25a72acf07d19',
	'COPYING.txt': '0b383d5a63da644f628d99c33976ea6487ed89aaa59f0b3257992deac1171e6b'
};

async function jieqiReady() {
	for (const [name, hash] of Object.entries(JIEQI))
		if (!(await matches(join(jieqiOut, name), hash))) return false;
	return true;
}

if (!(await jieqiReady())) {
	const res = await fetch(JIEQI_URL);
	if (!res.ok) throw new Error(`Could not download PikaJieQi (${res.status})`);
	const tar = Buffer.from(await res.arrayBuffer());
	if (sha256(tar) !== JIEQI_TAR_SHA) throw new Error('Checksum mismatch for pikajieqi-wasm.tar.gz');
	const archive = join(jieqiOut, 'pikajieqi-wasm.tar.gz');
	await writeFile(archive, tar);
	const { execFileSync } = await import('node:child_process');
	execFileSync('tar', ['-xzf', archive, '-C', jieqiOut, '--exclude=._*', ...Object.keys(JIEQI)]);
	const { rm } = await import('node:fs/promises');
	await rm(archive);
	if (!(await jieqiReady())) throw new Error('PikaJieQi files do not match their checksums');
}

console.log('engine assets ready in static/engines');
