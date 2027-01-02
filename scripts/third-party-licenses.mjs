// Write static/third-party-licenses.txt: the notices and license texts that must ship with aChess.
// Library texts come from node_modules; the rest are kept in licenses/.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const read = async (path) =>
	(await readFile(join(root, path), 'utf8')).replaceAll('\r\n', '\n').trim();
const json = async (path) => JSON.parse(await read(path));

// These are dev dependencies, but their runtime code or CSS ends up in the built app.
const SHIPPED_DEV = ['svelte', '@sveltejs/kit', 'devalue', 'tailwindcss'];

const ENGINES = `Engines and networks
- Stockfish 19 Lite (chess), GPL-3.0. Built by stockfish.js: https://github.com/nmrugg/stockfish.js
  Upstream: https://github.com/official-stockfish/Stockfish
- Pikafish (xiangqi), GPL-3.0: https://github.com/official-pikafish/Pikafish
  Browser build and wrapper by pikafish-js, AGPL-3.0-or-later: https://github.com/Maicarons/pikafish-js
- Pikafish NNUE network (xiangqi), its own terms, no commercial use without permission (see below).
- PikaJieQi (Cờ Úp), GPL-3.0: https://github.com/brianhliou/pikafish-jieqi-wasm
- Rapfi (gomoku), GPL-3.0: https://github.com/dhbloo/rapfi
  Build recipe and patch: /engines/gomoku/SOURCE.md
  Networks from rapfi-networks, CC0 1.0: https://github.com/dhbloo/rapfi-networks
  xz-embedded, 0BSD: https://github.com/tukaani-project/xz-embedded
- Marcher (checkers), MIT: https://github.com/Stermere/Checkers-Engine
- KataGo (go) and its b6c96 network, MIT: https://github.com/lightvector/KataGo
  Browser build by web-katrain: https://github.com/Sir-Teo/web-katrain
  Includes Eigen, MPL 2.0.
- Edax (Reversi), GPL-3.0: https://github.com/othelloclub/edax-reversi-OC
  Build script and patch: https://github.com/chasoft/kid-chess/tree/main/vendor/edax
- Fairy-Stockfish (Shogi), GPL-3.0: https://github.com/fairy-stockfish/Fairy-Stockfish
  WebAssembly build by fairy-stockfish.wasm: https://github.com/fairy-stockfish/fairy-stockfish.wasm`;

const ART = `Chess piece art, from https://github.com/lichess-org/lila (public/piece)
Changed for aChess: each SVG is embedded in the app with a "color-scheme" style added.
- cburnett by Colin M.L. Burnett, GPLv2 or later, used here under GPL-3.0
- Merida by Armando Hernandez Marroquin, GPLv2 or later, used here under GPL-3.0
- Chessnut by Alexis Luengas, Apache 2.0: https://github.com/LexLuengas/chessnut-pieces
- Totoy by Kosal Sen, CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
- Fantasy by Maurizio Monge, MIT: https://github.com/maurimo/chess-art`;

/** Runtime dependencies and everything they pull in. */
async function packages() {
	const queue = [...Object.keys((await json('package.json')).dependencies), ...SHIPPED_DEV];
	const found = new Map();
	while (queue.length) {
		const name = queue.shift();
		if (found.has(name)) continue;
		const pkg = await json(`node_modules/${name}/package.json`);
		found.set(name, pkg);
		// Svelte's dependencies are mostly compiler tools; its shipped one is in SHIPPED_DEV.
		if (!SHIPPED_DEV.includes(name)) queue.push(...Object.keys(pkg.dependencies ?? {}));
	}
	return [...found].sort(([a], [b]) => a.localeCompare(b));
}

async function packageSection([name, pkg]) {
	const dir = `node_modules/${name}`;
	const files = (await readdir(join(root, dir)))
		.filter((file) => /^(licen[cs]e|copying|notice)/i.test(file))
		.sort();
	const head = `${name} ${pkg.version} (${pkg.license ?? 'see text'})`;
	// Full GPL and AGPL texts are printed once below, not for every package.
	const texts = [];
	for (const file of files) {
		const text = await read(`${dir}/${file}`);
		if (!/^\s*GNU (AFFERO )?GENERAL PUBLIC LICENSE/.test(text)) texts.push(text);
	}
	return [head, ...texts].join('\n\n');
}

const rule = '\n\n' + '='.repeat(78) + '\n\n';
const sections = [
	`Third-party software and art in aChess

aChess itself is Copyright (C) 2026 Brian Cao, AGPL-3.0-or-later.
Source code: https://github.com/chasoft/kid-chess
The parts below keep their own copyright and licenses.`,
	ENGINES,
	ART,
	'Pikafish network terms\n\n' + (await read('licenses/pikafish-network.txt')),
	...(await Promise.all((await packages()).map(packageSection))),
	'Marcher\n\n' + (await read('licenses/marcher-MIT.txt')),
	'Fantasy piece art\n\n' + (await read('licenses/chess-art-MIT.txt')),
	'KataGo and web-katrain\n\n' + (await read('licenses/katago-NOTICE.txt')),
	'Apache License 2.0\n\n' + (await read('node_modules/dexie/LICENSE')),
	'Mozilla Public License 2.0\n\n' + (await read('licenses/MPL-2.0.txt')),
	await read('node_modules/stockfish/Copying.txt'),
	await read('LICENSE')
];

await writeFile(join(root, 'static/third-party-licenses.txt'), sections.join(rule) + '\n');
console.log('third-party licenses written to static/third-party-licenses.txt');
