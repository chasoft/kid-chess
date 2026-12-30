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

/** PikaJieQi browser build for Cờ Úp (GPL-3.0). Needs a cross-origin-isolated page. */
export function jieqiPack(): Pack {
	const base = '/engines/jieqi/';
	return pack('jieqi', 'pikajieqi', [
		base + 'worker.js',
		base + 'pikajieqi.js',
		base + 'pikajieqi.wasm'
	]);
}
