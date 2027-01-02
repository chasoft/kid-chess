# aChess

**Chess for Everyone.**

aChess is a free, open-source web app that helps kids play and learn board games. It runs in the browser, can be installed as an app (PWA) and works offline. There is no login and no app server: profiles, games and settings stay on your device.

## Games

| Game               | Board                                 | Computer opponent                                                                |
| ------------------ | ------------------------------------- | -------------------------------------------------------------------------------- |
| Chess              | 8×8                                   | [Stockfish 19 Lite](https://github.com/official-stockfish/Stockfish)             |
| Xiangqi (Cờ Tướng) | 9×10                                  | [Pikafish](https://github.com/official-pikafish/Pikafish)                        |
| Dark Chess (Cờ Úp) | 9×10, pieces flip on their first move | [PikaJieQi](https://github.com/brianhliou/pikafish-jieqi-wasm)                   |
| Gomoku (Cờ ca rô)  | 15×15                                 | [Rapfi](https://github.com/dhbloo/rapfi)                                         |
| Checkers (Cờ Đam)  | 8×8 English or 10×10 International    | [Marcher](https://github.com/Stermere/Checkers-Engine) (8×8), own search (10×10) |
| Go (Cờ Vây)        | 9×9 or 13×13                          | [KataGo](https://github.com/lightvector/KataGo)                                  |
| Reversi (Cờ Lật)   | 8×8                                   | [Edax](https://github.com/othelloclub/edax-reversi-OC)                           |
| Shogi (Cờ Shogi)   | 9×9                                   | [Fairy-Stockfish](https://github.com/fairy-stockfish/Fairy-Stockfish)            |
| Backgammon         | 24 points + bar + bear-off            | Built-in expectiminimax (no download)                                            |

All engines run on your device.

## Features

- **Play** against the computer at six levels, from Tiny Chick to Grandmaster, or with two players on one device
- **Learn** with hints, undo, threats, the computer's idea, move feedback and board annotations (availability depends on the game)
- **Review** finished games with replay, and follow results, accuracy and the "Road to Dad" level ladder on the Progress page
- **Profiles** with an optional 4-digit PIN
- **Backup**: export and import local data as a `.kidchess.json` file to move it between browsers and computers
- **Library** reader for chess and xiangqi books
- **Looks**: five themes, light and dark mode, piece and board styles
- **Languages**: Vietnamese (default) and English

Settings can also be set in the URL, for example `/?game=xiangqi&lang=en`.

## Develop

You need Node.js 24.

```sh
npm install
npm run dev
```

The first run of `dev`, `build` or `test` downloads the engine files into `static/engines/` (not committed), so it needs internet access. To fetch them on their own, run `npm run engines:fetch`.

The app is built with SvelteKit (Svelte 5), Tailwind CSS, PixiJS for the boards and Dexie for local storage.

| Path              | Contents                                          |
| ----------------- | ------------------------------------------------- |
| `src/routes/`     | Play, Library, Progress, Profiles, Settings pages |
| `src/lib/game/`   | Rules for each game                               |
| `src/lib/engine/` | Engine adapters, download and recovery            |
| `src/lib/board/`  | Board renderer and piece art                      |
| `src/lib/i18n/`   | English and Vietnamese text                       |
| `scripts/`        | Engine fetch and production-build checks          |

When you ship a feature, update `release-notes.json` with 2–3 short kid-friendly highlights in English and Vietnamese. The update popover shows the notes from the new version.

## Library books

The library ships empty. Books live in `static/books/` and are listed in `static/books/catalog.json`. To add one, drop the file there (chess `.pgn`, xiangqi `.cbl`, under 25 MiB) and add an entry:

```json
{
	"books": [
		{
			"id": "my-book",
			"game": "chess",
			"shelf": "opening",
			"title": "My book",
			"file": "my-book.pgn",
			"kind": "puzzle",
			"topics": ["missedMate", "backRank"]
		}
	]
}
```

`shelf` is one of `opening`, `middle`, `endgame`, `selected`. `author`, `level` (`beginner`, `improver`, `advanced`), `kind` (`book` or `puzzle` — puzzle packs open in interactive solve mode by default), and `topics` (weakness tags such as `missedMate`, `hangingPiece`, `backRank`, `rookEndgame`, `pawnEndgame`, `endgameSlip`, `missedTactic`, `kingSafety`, `openingSlip`, `conversionSlip` used to recommend Library packs on the Progress page) are optional. `npm run dev` and `npm run build` write the search index and game counts from these files. A book is downloaded only when it is opened, then stays readable offline.

## Themes

Besides the five classic themes, the colour palettes in `scripts/theme-palettes.json` (copied from [han-tu](https://github.com/chasoft/han-tu)) become themes. After changing that file run `node scripts/build-themes.mjs`.

## Check

```sh
npm run check   # svelte-check
npm run lint    # prettier, eslint and CSS guard
npm test        # vitest
npm run build   # static build in build/
```

CI runs these four on pull requests and on pushes to `main`.

`scripts/verify.sh` checks the production build by area. Run the areas for the changed section and what it impacts:

```sh
./scripts/verify.sh --list          # show areas
./scripts/verify.sh play settings   # only these areas
./scripts/verify.sh all             # everything: only before a real production release or a shared-core change
```

With no arguments it prints usage and exits. Each area builds once per run when needed and sets up its own browser state. The browser checks need [agent-browser](https://github.com/vercel-labs/agent-browser), and `play` also needs Python 3 with Pillow.

## Deploy

The app is fully static (`build/`). `_headers` (copied into `build/_headers` on build) sets the cross-origin isolation headers needed for multi-threaded WebAssembly engines, and `wrangler.jsonc` configures static-asset deployment on Cloudflare Workers. On another static host, send the same headers and serve `index.html` for unknown paths.

The app version is `YYYY.MM.N-HH:MM`, where `N` counts that month's commits, so builds need the Git history (a shallow clone is completed automatically when possible).

## License

Copyright (C) 2026 Brian Cao

aChess is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License, either version 3 of the License, or (at your option) any later version. It comes with no warranty. The full text is in [LICENSE](LICENSE). Versions published before this change remain available under the MIT license.

Engines, libraries and piece art keep their own copyright and licenses. `scripts/third-party-licenses.mjs` collects their notices into `third-party-licenses.txt`, which the app links from Settings → About. The Pikafish xiangqi network is [free for non-commercial use only](licenses/pikafish-network.txt).
