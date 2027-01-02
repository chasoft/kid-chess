# Edax for Kid Chess (Othello / Cờ Lật)

Edax 4.x from https://github.com/othelloclub/edax-reversi-OC at commit
`0be7e9b36421e789df10c79317bff091c524037d`, licensed GPL-3.0 (see LICENSE).

The app downloads `edax.mjs`, `edax.wasm` and `eval.dat` from the
[edax-wasm-0be7e9b release](https://github.com/chasoft/kid-chess/releases/tag/edax-wasm-0be7e9b);
they are not committed. They are built from that source with one change,
`yield.patch`: the Asyncify yield `emscripten_sleep(0)` in `edax_yield_to_host` is removed,
so a search runs synchronously inside the worker.

Rebuild (output in /tmp/kc92/out):

```sh
docker run --rm -v /path/to/edax-reversi-OC:/src/oc -v /path/to/kid-chess:/src/kid-chess \
  -v /tmp/kc92:/src emscripten/emsdk:3.1.74 bash /src/kid-chess/vendor/edax/build.sh
```

`eval.dat` is Edax's evaluation file (13,952,436 bytes).

After a rebuild, publish a new release and update the URL and hashes in `scripts/fetch-engines.mjs`.
