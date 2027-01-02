import type { MessageKey } from '#lib/i18n/index.svelte.js';
import type { GameType } from '#lib/types.js';
import { isAppleWebKit } from './platform.js';
import {
	edaxPack,
	fairyPack,
	jieqiPack,
	katagoPack,
	rapfiPack,
	rapfiSimd,
	stockfishPacks
} from './packs.js';

export type EngineMode = 'threads' | 'single' | 'basic';

export interface EngineInfoCard {
	game: GameType;
	name: string;
	package: string;
	version: string;
	bytes: number;
	mode: EngineMode;
	files: string[];
	license: string;
	source: string;
	/** A license condition worth showing with the engine. */
	note?: MessageKey;
	/** A second project this game's engine relies on. */
	also?: { name: string; source: string };
}

const PIKAFISH = '/engines/pikafish/';
const NETWORK_BYTES = 12646031;

/** What each engine is, and how it runs on this device. */
export function engineCards(): EngineInfoCard[] {
	const isolated = globalThis.crossOriginIsolated === true;
	const chess = stockfishPacks()[0];
	const threads = isolated && !isAppleWebKit();
	const xiangqi = PIKAFISH + (threads ? 'w256-threads-simd' : 'w256-single-simd') + '.pikafish';
	return [
		{
			game: 'chess',
			name: 'Stockfish 19 Lite',
			package: 'stockfish',
			version: __ENGINE_VERSIONS__.stockfish,
			bytes: chess.files.reduce((n, f) => n + f.size, 0),
			mode: threads ? 'threads' : 'single',
			files: chess.files.map((f) => f.url),
			license: 'GPL-3.0',
			source: 'https://github.com/nmrugg/stockfish.js/tree/v' + __ENGINE_VERSIONS__.stockfish,
			also: { name: 'Stockfish', source: 'https://github.com/official-stockfish/Stockfish' }
		},
		{
			game: 'xiangqi',
			name: 'Pikafish',
			package: 'pikafish-js',
			version: __ENGINE_VERSIONS__.pikafish,
			bytes: NETWORK_BYTES + 659630,
			mode: threads ? 'threads' : isolated ? 'single' : 'basic',
			files: [xiangqi + '.js', xiangqi + '.wasm', PIKAFISH + 'pikafish-w256.nnue'],
			license: 'GPL-3.0',
			source: 'https://github.com/official-pikafish/Pikafish',
			also: {
				name: 'pikafish-js (AGPL-3.0)',
				source: 'https://github.com/Maicarons/pikafish-js/tree/v' + __ENGINE_VERSIONS__.pikafish
			},
			note: 'engine.note.pikafishNet'
		},
		{
			game: 'jieqi',
			name: 'PikaJieQi',
			package: 'pikafish-jieqi-wasm',
			version: 'mistboard-2026-09-20',
			bytes: jieqiPack().files.reduce((n, f) => n + f.size, 0),
			mode: 'threads',
			files: jieqiPack().files.map((f) => f.url),
			license: 'GPL-3.0',
			source: 'https://github.com/brianhliou/pikafish-jieqi-wasm/tree/mistboard-2026-09-20'
		},
		{
			game: 'gomoku',
			name: 'Rapfi',
			package: 'xiaokuihua-engine-gomoku',
			version: '0.44.01',
			bytes: rapfiPack().files.reduce((n, f) => n + f.size, 0),
			mode: rapfiSimd() ? 'single' : 'basic',
			files: rapfiPack().files.map((f) => f.url),
			license: 'GPL-3.0',
			source: 'https://github.com/dhbloo/rapfi'
		},
		{
			game: 'checkers',
			name: 'Marcher · rapid-draughts',
			package: 'marcher-wasm + rapid-draughts',
			version: '2026-08-15 · 2.0.1',
			bytes: 201308,
			mode: 'single',
			files: [],
			license: 'MIT',
			source: 'https://github.com/Stermere/Checkers-Engine',
			also: { name: 'rapid-draughts', source: 'https://github.com/loks0n/rapid-draughts' }
		},
		{
			game: 'go',
			name: 'KataGo',
			package: 'katago-wasm + g170-b6c96',
			version: '1.18.2',
			bytes: 7418536,
			mode: 'threads',
			files: katagoPack().files.map((f) => f.url),
			license: 'MIT',
			source: 'https://github.com/lightvector/KataGo',
			also: { name: 'web-katrain', source: 'https://github.com/Sir-Teo/web-katrain' }
		},
		{
			game: 'othello',
			name: 'Edax',
			package: 'edax-reversi-OC (WebAssembly)',
			version: '4.x',
			bytes: 14327181,
			mode: 'single',
			files: edaxPack().files.map((f) => f.url),
			license: 'GPL-3.0',
			source: 'https://github.com/othelloclub/edax-reversi-OC'
		},
		{
			game: 'shogi',
			name: 'Fairy-Stockfish',
			package: 'fairy-stockfish-nnue.wasm',
			version: '1.1.12',
			bytes: fairyPack().files.reduce((n, f) => n + f.size, 0),
			mode: 'threads',
			files: fairyPack().files.map((f) => f.url),
			license: 'GPL-3.0',
			source: 'https://github.com/fairy-stockfish/fairy-stockfish.wasm'
		},
		{
			game: 'backgammon',
			name: 'aChess Backgammon',
			package: 'built-in expectiminimax',
			version: '1.0.0',
			bytes: 0,
			mode: 'single',
			files: [],
			license: 'AGPL-3.0-or-later',
			source: 'https://github.com/chasoft/kid-chess'
		}
	];
}

/** Whether every file is saved on this device, so the engine works without internet. */
export async function savedOffline(files: string[]): Promise<boolean> {
	if (typeof caches === 'undefined') return false;
	const found = await Promise.all(files.map((file) => caches.match(file)));
	return found.every(Boolean);
}
