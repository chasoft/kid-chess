# Kid Chess

**Practice chess to beat your dad.**

Kid Chess is a free, open-source web app that helps kids play and learn chess — both International Chess (8×8) and Chinese Chess (Xiangqi, 9×10). It runs entirely in the browser, works offline, and can be installed as an app (PWA). No login, no server.

## Features (in progress)

- 🧒 Local training profiles with an optional 4-digit PIN
- 🔄 Export / import all local data as a `.kidchess.json` file to sync between browsers and computers
- 🎨 Five high-contrast, kid-friendly themes
- 📲 Installable PWA with offline support and a friendly update prompt
- ♟️ Xiangqi / Chess switcher
- Coming next: GPU-rendered board, engine play (Stockfish / Pikafish), hints, and training analytics

## Develop

```sh
npm install
npm run dev
```

## Check

```sh
npm run check   # svelte-check
npm run lint    # prettier + eslint
npm test        # vitest
npm run build   # static build in build/
```

`scripts/verify.sh` runs all checks plus a headless browser smoke test of the production build.

## Deploy

The app is fully static (`build/`). Any static host works. `_headers` (copied into `build/_headers` on build) sets the cross-origin isolation headers needed for multi-threaded WebAssembly engines, and `wrangler.jsonc` configures static-asset deployment on Cloudflare Workers.

## License

[MIT](LICENSE)
