import { engineManifest } from 'virtual:engine-manifest';
import type { GameType } from '#lib/types.js';
import { isAppleWebKit } from './platform.js';

export interface PackFile {
	url: string;
	name: string;
	size: number;
	sha256: string;
}

/** The files of one engine build, stored together in OPFS. */
export interface Pack {
	game: GameType | 'jieqi';
	/** Folder name in OPFS, one per build. */
	id: string;
	/** Changes when any file of the build changes. */
	version: string;
	files: PackFile[];
	/** Index of the NNUE file, for Pikafish. */
	net?: number;
}

const SF = '/engines/stockfish/stockfish-19-lite';
const PK = '/engines/pikafish/';

function pack(game: Pack['game'], id: string, urls: string[], net?: number): Pack {
	const files = urls.map((url) => ({ url, name: url.split('/').pop()!, ...engineManifest[url] }));
	const version = files
		.map((f) => f.sha256.slice(0, 8))
		.join('')
		.slice(0, 12);
	return { game, id, version, files, net };
}

export function stockfishPack(threads: boolean): Pack {
	const base = threads ? SF : SF + '-single';
	return pack('chess', threads ? 'stockfish-threads' : 'stockfish-single', [
		base + '.js',
		base + '.wasm'
	]);
}

export type PikafishBuild = 'threads-simd' | 'single-simd' | 'single-nosimd';

export function pikafishPack(build: PikafishBuild): Pack {
	return pack(
		'xiangqi',
		'pikafish-' + build,
		[
			PK + 'w256-' + build + '.pikafish.js',
			PK + 'w256-' + build + '.pikafish.wasm',
			PK + 'pikafish-w256.nnue'
		],
		2
	);
}

function isolated(): boolean {
	return globalThis.crossOriginIsolated === true && typeof SharedArrayBuffer !== 'undefined';
}

/** Every folder this engine may have saved files in, whichever build this device picked. */
export function storeIds(game: Pack['game']): string[] {
	if (game === 'chess') return ['stockfish-threads', 'stockfish-single'];
	if (game === 'xiangqi')
		return ['pikafish-threads-simd', 'pikafish-single-simd', 'pikafish-single-nosimd'];
	if (game === 'jieqi') return ['pikajieqi'];
	if (game === 'gomoku') return ['rapfi'];
	if (game === 'go') return ['katago'];
	if (game === 'othello') return ['edax'];
	if (game === 'shogi') return ['fairy-shogi'];
	return [];
}

/** The Stockfish builds to try on this device, best first. Apple devices skip the threaded build. */
export function stockfishPacks(): Pack[] {
	const threads = isolated() && !isAppleWebKit();
	return threads ? [stockfishPack(true), stockfishPack(false)] : [stockfishPack(false)];
}

/** The Pikafish build this device uses. Apple devices use the single-threaded build. */
export function pikafishPackForDevice(): Pack {
	return pikafishPack(isAppleWebKit() ? 'single-simd' : 'threads-simd');
}

export function devicePack(game: GameType): Pack {
	return game === 'chess' ? stockfishPacks()[0] : pikafishPackForDevice();
}

/** Rapfi browser builds for Cờ ca rô (GPL-3.0), with the freestyle network (CC0). */
export function rapfiPack(): Pack {
	const base = '/engines/gomoku/';
	return pack('gomoku', 'rapfi', [
		base + 'rapfi.js',
		base + 'rapfi.wasm',
		base + 'rapfi-nosimd.js',
		base + 'rapfi-nosimd.wasm',
		base + 'config.data',
		base + 'model210901.data',
		base + 'freestyle.net.data',
		base + 'unxz.wasm'
	]);
}

/** Whether this browser can run the SIMD build. */
export function rapfiSimd(): boolean {
	try {
		return WebAssembly.validate(
			new Uint8Array([
				0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0,
				253, 15, 253, 98, 11
			])
		);
	} catch {
		return false;
	}
}

/** PikaJieQi browser build for Cờ Úp (GPL-3.0). Needs a cross-origin-isolated page. */
export function jieqiPack(): Pack {
	const base = '/engines/jieqi/';
	return pack('jieqi', 'pikajieqi', [
		base + 'worker.js',
		base + 'pikajieqi.js',
		base + 'pikajieqi.wasm'
	]);
}

/** KataGo browser builds (MIT) for Cờ Vây, with the small b6c96 network (MIT). */
export function katagoPack(): Pack {
	const base = '/engines/go/';
	return pack('go', 'katago', [
		base + 'katago.mjs',
		base + 'katago.wasm',
		base + 'katago-relaxed.wasm',
		base + 'model.bin.gz'
	]);
}

/** Edax (GPL-3.0) for Cờ Lật, built to WebAssembly, with its evaluation file. */
export function edaxPack(): Pack {
	const base = '/engines/othello/';
	return pack('othello', 'edax', [base + 'edax.mjs', base + 'edax.wasm', base + 'eval.dat']);
}

/** Fairy-Stockfish (GPL-3.0) for Shogi. Needs a cross-origin-isolated page. */
export function fairyPack(): Pack {
	const base = '/engines/shogi/';
	return pack('shogi', 'fairy-shogi', [
		base + 'stockfish.js',
		base + 'stockfish.wasm',
		base + 'stockfish.worker.js'
	]);
}
