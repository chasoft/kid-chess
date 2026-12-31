# aChess

**Chess for Everyone.**

aChess is a free, open-source web app that helps kids play and learn chess — both International Chess (8×8) and Chinese Chess (Xiangqi, 9×10). It runs entirely in the browser, works offline, and can be installed as an app (PWA). No login, no server.

## Features (in progress)

- 🧒 Local training profiles with an optional 4-digit PIN
- 🔄 Export / import all local data as a `.kidchess.json` file to sync between browsers and computers
- 🎨 Five high-contrast, kid-friendly themes
- 📲 Installable PWA with offline support and a friendly update prompt
- ♟️ Xiangqi / Chess switcher
- Coming next: GPU-rendered board, engine play (Stockfish / Pikafish), hints, and training analytics

## Develop

When you ship a feature, update `release-notes.json` with 2–3 short kid-friendly highlights in English and Vietnamese. The update popover shows the notes from the new version.

```sh
npm install
npm run dev
```

## Library books

Books live in `static/books/` and are listed in `static/books/catalog.json`. To add one, drop the file there (chess `.pgn`, xiangqi `.cbl`, under 25 MiB) and add an entry:

```json
{
	"books": [
		{
			"id": "my-book",
			"game": "chess",
			"shelf": "opening",
			"title": "My book",
			"file": "my-book.pgn"
		}
	]
}
```

`shelf` is one of `opening`, `middle`, `endgame`, `selected`. A book is downloaded only when it is opened, then stays readable offline.

## Check

```sh
npm run check   # svelte-check
npm run lint    # prettier + eslint
npm test        # vitest
npm run build   # static build in build/
```

`scripts/verify.sh` checks the production build by area. Run the areas for the changed section and what it impacts:

```sh
./scripts/verify.sh --list          # show areas
./scripts/verify.sh play settings   # only these areas
./scripts/verify.sh all             # everything: only before a real production release or a shared-core change
```

With no arguments it prints usage and exits. Each area builds once per run when needed and sets up its own browser state.

## Deploy

The app is fully static (`build/`). Any static host works. `_headers` (copied into `build/_headers` on build) sets the cross-origin isolation headers needed for multi-threaded WebAssembly engines, and `wrangler.jsonc` configures static-asset deployment on Cloudflare Workers.

## License

[MIT](LICENSE)
