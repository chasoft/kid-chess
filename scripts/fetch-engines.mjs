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
const gomokuOut = join(root, 'static/engines/gomoku');
const checkersOut = join(root, 'static/engines/checkers');
const goOut = join(root, 'static/engines/go');
const othelloOut = join(root, 'static/engines/othello');
const shogiOut = join(root, 'static/engines/shogi');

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
await mkdir(gomokuOut, { recursive: true });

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

// Rapfi 0.44.01 browser builds (GPL-3.0) for Cờ ca rô, from the pinned npm tarball.
const GOMOKU_URL =
	'https://registry.npmjs.org/xiaokuihua-engine-gomoku/-/xiaokuihua-engine-gomoku-1.0.2.tgz';
const GOMOKU_TGZ_SHA = 'd0f948d54ed01daab4007b04e6dd3bdde77704417cb99ec01b5d33fd7b0c805c';
const GOMOKU = {
	'rapfi.js': 'aeb3d62d2c77923852b56aa5411ca918e3c1cf1970afd3d7d962e577ec74e949',
	'rapfi.wasm': 'a279b403b7c981801eaa2abe02f4de4174bc21927c3d9417d35ad87042e3ee48',
	'rapfi-nosimd.js': '4fea23d393be5f0d8a1dc008842f7fd2ab5f9d22e57396305458d346febf8dec',
	'rapfi-nosimd.wasm': 'd614f0319f16fe3aedbd81f66601980e084706ecb0ac49af5b15544f055b874b',
	'config.data': '52a45f9845d5ea26c9243ad79cbe5ab6b39e6fe22d0c0861e4476839c05aa83b',
	'model210901.data': 'b3425ab5dbb73b25aad6f1c816e4700438c1fca265bf7a9c42aa3c2c006444af',
	'freestyle.net.data': '703a71814613a68b7618ce34e8abfb8cbeb5fdd09a1e030f1316c1cd09d9e6ae',
	'unxz.wasm': 'c850ce4a2df7a85cc76d18c5e6763c8eb8f31cc252d6a4d6e001300b9c576e27',
	'LICENSE.md': '857181f2d137388636547fe16063f35666acc494cc18d865440ef94f6fa19f6a',
	'SOURCE.md': 'dcb755451764dcf15f171c29f0f3d69cd1e4c46f0c98a6b42b7e199e2cfa72af'
};

async function gomokuReady() {
	for (const [name, hash] of Object.entries(GOMOKU))
		if (!(await matches(join(gomokuOut, name), hash))) return false;
	return true;
}

if (!(await gomokuReady())) {
	const res = await fetch(GOMOKU_URL);
	if (!res.ok) throw new Error('Could not download Rapfi (' + res.status + ')');
	const tgz = Buffer.from(await res.arrayBuffer());
	if (sha256(tgz) !== GOMOKU_TGZ_SHA) throw new Error('Checksum mismatch for the Rapfi package');
	const archive = join(gomokuOut, 'rapfi.tgz');
	await writeFile(archive, tgz);
	const { execFileSync } = await import('node:child_process');
	execFileSync('tar', [
		'-xzf',
		archive,
		'-C',
		gomokuOut,
		'--strip-components=1',
		...Object.keys(GOMOKU).map((n) => 'package/' + n)
	]);
	const { rm } = await import('node:fs/promises');
	await rm(archive);
	if (!(await gomokuReady())) throw new Error('Rapfi files do not match their checksums');
}

// Marcher browser builds (MIT) for 8×8 English checkers, from the engine's release asset.
const MARCHER_URL =
	'https://github.com/Stermere/Checkers-Engine/releases/download/engine-latest/marcher-wasm.tar.gz';
const MARCHER_TGZ_SHA = '4f615f8a92be7c77c9acb2748bc5ad829b3a98a7a6b7c8a36425d1715e4eaf62';
const MARCHER = {
	'marcher.js': '1833036c5069c26d57ee9f8c889d05e7ae8d56359c8cf982aaf1aa8b18a36500',
	'marcher.wasm': '21b44a3b5724848f420d5c44961aa8c762766a506ab84a7c0123f97ea333ce42',
	'marcher-scalar.js': '27fb33dbd875c35f4301997c56c34777285c8aa0908cb2ab0d7b4614a0fda9c3',
	'marcher-scalar.wasm': '6b3d8ad660e362ced20a394ea39067b96f3a93647eedf5fcfa7025b129c6c45d'
};

async function marcherReady() {
	for (const [name, hash] of Object.entries(MARCHER))
		if (!(await matches(join(checkersOut, name), hash))) return false;
	return true;
}

if (!(await marcherReady())) {
	await mkdir(checkersOut, { recursive: true });
	const res = await fetch(MARCHER_URL);
	if (!res.ok) throw new Error('Could not download Marcher (' + res.status + ')');
	const tgz = Buffer.from(await res.arrayBuffer());
	if (sha256(tgz) !== MARCHER_TGZ_SHA) throw new Error('Checksum mismatch for the Marcher package');
	const archive = join(checkersOut, 'marcher.tgz');
	await writeFile(archive, tgz);
	const { execFileSync } = await import('node:child_process');
	execFileSync('tar', ['-xzf', archive, '-C', checkersOut, ...Object.keys(MARCHER)]);
	const { rm } = await import('node:fs/promises');
	await rm(archive);
	if (!(await marcherReady())) throw new Error('Marcher files do not match their checksums');
}

// KataGo 1.18.2 browser builds (MIT) from web-katrain, plus the small b6c96 network from KataGo's tests.
const WK =
	'https://raw.githubusercontent.com/Sir-Teo/web-katrain/f0b22932552adda150ca7cf9b251934faef580bd/public/native/';
const GO = [
	[
		'katago.mjs',
		WK + 'katago.mjs',
		'33c93aa74f7f660ff032fd2bb45e59b84c4716121b1f9320ceee6b61a24b8911'
	],
	[
		'katago.wasm',
		WK + 'katago.wasm',
		'd91d76b410c87048b8637916cdcd9f91697484b1e846339dd7afef5c412a6876'
	],
	[
		'katago-relaxed.wasm',
		WK + 'katago-relaxed.wasm',
		'a6a7823260d429dd9b96ff93469f17cdb680cece22b1cdf02175495b60ef10bb'
	],
	[
		'NOTICE.txt',
		WK + 'NOTICE.txt',
		'69ec0c63c6d796c86a2c7bf63d27111abf0e93f5e5e92c9e5be9a96122416308'
	],
	[
		'model.bin.gz',
		'https://raw.githubusercontent.com/lightvector/KataGo/05561c53dee2a950c5213c9f3dbd999bc0a69f6a/cpp/tests/models/g170-b6c96-s175395328-d26788732.bin.gz',
		'f5d32604e3675c480c7c8f6aa579a1ea857135628a0afccc8fa56330fbacd38d'
	]
];

await mkdir(goOut, { recursive: true });
for (const [name, url, hash] of GO) {
	const path = join(goOut, name);
	if (await matches(path, hash)) continue;
	const res = await fetch(url);
	if (!res.ok) throw new Error('Could not download ' + name + ' (' + res.status + ')');
	const data = Buffer.from(await res.arrayBuffer());
	if (sha256(data) !== hash) throw new Error('Checksum mismatch for ' + name);
	await writeFile(path, data);
}

// Edax (GPL-3.0) for Cờ Lật, our own WebAssembly build (see vendor/edax), from this repo's release asset.
const EDAX_URL =
	'https://github.com/chasoft/kid-chess/releases/download/edax-wasm-0be7e9b/edax-wasm.tar.gz';
const EDAX_TGZ_SHA = '3884d89f41bad3eb5e95c8d16b6adea5c70ceb12ae52c255c31d1c9b0786ff89';
const EDAX = {
	'edax.mjs': '0541ebd27f19027d6a6028e3bdb54852f27ad48e73dcbdae2407fed99772e5db',
	'edax.wasm': '8ec6a53780b19cb27e4121ab0e125f4924f7a42ec48ff7d65401ea6e4ecb3352',
	'eval.dat': 'f8b2299612d9fa4414157e70e932636e33111c2602d0c2fc382a7d90ef21b792'
};

async function edaxReady() {
	for (const [name, hash] of Object.entries(EDAX))
		if (!(await matches(join(othelloOut, name), hash))) return false;
	return true;
}

if (!(await edaxReady())) {
	await mkdir(othelloOut, { recursive: true });
	const res = await fetch(EDAX_URL);
	if (!res.ok) throw new Error('Could not download Edax (' + res.status + ')');
	const tgz = Buffer.from(await res.arrayBuffer());
	if (sha256(tgz) !== EDAX_TGZ_SHA) throw new Error('Checksum mismatch for the Edax package');
	const archive = join(othelloOut, 'edax.tgz');
	await writeFile(archive, tgz);
	const { execFileSync } = await import('node:child_process');
	execFileSync('tar', ['-xzf', archive, '-C', othelloOut, ...Object.keys(EDAX)]);
	const { rm } = await import('node:fs/promises');
	await rm(archive);
	if (!(await edaxReady())) throw new Error('Edax files do not match their checksums');
}

// Fairy-Stockfish (GPL-3.0) for Shogi, from the pinned npm tarball.
const SHOGI_URL =
	'https://registry.npmjs.org/fairy-stockfish-nnue.wasm/-/fairy-stockfish-nnue.wasm-1.1.12.tgz';
const SHOGI_TGZ_SHA = '4945517be0f7a9d4520b08acadfd736e82b15758935395eb828f8f949b485f41';
const SHOGI = {
	'stockfish.js': '9080a62e3133e50da0c47b88b186d9c29ed37cc5129401bdeed8bffb5b9a4ca9',
	'stockfish.wasm': '7cea742b8ca1a324fbc500f89112f168134cf68eb49475df23be6c42336255c6',
	'stockfish.worker.js': '067be484ac62f728b0dad28496997e5862f3c61f9091f59bb35d9d1b1ed14573',
	'Copying.txt': '0b383d5a63da644f628d99c33976ea6487ed89aaa59f0b3257992deac1171e6b'
};

async function shogiReady() {
	for (const [name, hash] of Object.entries(SHOGI))
		if (!(await matches(join(shogiOut, name), hash))) return false;
	return true;
}

if (!(await shogiReady())) {
	await mkdir(shogiOut, { recursive: true });
	const res = await fetch(SHOGI_URL);
	if (!res.ok) throw new Error('Could not download Fairy-Stockfish (' + res.status + ')');
	const tgz = Buffer.from(await res.arrayBuffer());
	if (sha256(tgz) !== SHOGI_TGZ_SHA) throw new Error('Checksum mismatch for Fairy-Stockfish');
	const archive = join(shogiOut, 'fairy.tgz');
	await writeFile(archive, tgz);
	const { execFileSync } = await import('node:child_process');
	execFileSync('tar', [
		'-xzf',
		archive,
		'-C',
		shogiOut,
		'--strip-components=1',
		...Object.keys(SHOGI).map((n) => 'package/' + n)
	]);
	const { rm } = await import('node:fs/promises');
	await rm(archive);
	if (!(await shogiReady())) throw new Error('Fairy-Stockfish files do not match their checksums');
}

console.log('engine assets ready in static/engines');
