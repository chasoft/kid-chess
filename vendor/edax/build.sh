set -e
cd /src/oc
git apply /src/kid-chess/vendor/edax/yield.patch 2>/dev/null || true
CFLAGS="-O3 -DNDEBUG -DEMSCRIPTEN -DUNICODE=1 -DMOVE_GENERATOR=MOVE_GENERATOR_BITSCAN -DCOUNT_LAST_FLIP=COUNT_LAST_FLIP_BITSCAN -I src -s USE_ZLIB=0 -fno-exceptions"
mkdir -p /src/out
objs=""
for f in base bit board move game search book eval opening hash nboard util options ui play root endgame midgame perft stats event ybwc; do
  emcc $CFLAGS -c src/$f.c -o /src/out/$f.o
  objs="$objs /src/out/$f.o"
done
emcc $CFLAGS -c wasm/bridge.c -o /src/out/bridge.o
emcc $CFLAGS -c wasm/shim_log.c -o /src/out/shim_log.o
emcc $CFLAGS -c wasm/shim_main.c -o /src/out/shim_main.o
emcc $objs /src/out/bridge.o /src/out/shim_log.o /src/out/shim_main.o -o /src/out/edax.mjs \
  -s ERROR_ON_UNDEFINED_SYMBOLS=0 -s INITIAL_MEMORY=134217728 -s ALLOW_MEMORY_GROWTH=1 -s STACK_SIZE=8388608 \
  -s EXIT_RUNTIME=0 -s INVOKE_RUN=0 -s MODULARIZE=1 -s EXPORT_ES6=1 -s ENVIRONMENT=web,worker -s FORCE_FILESYSTEM=1 \
  -s EXPORTED_FUNCTIONS="['_main','_flipsight_init','_flipsight_setboard','_flipsight_hint','_flipsight_load_eval','_flipsight_set_depth','_flipsight_last_score','_flipsight_search_stream_run','_flipsight_analyze_game_from_board','_malloc','_free']" \
  -s EXPORTED_RUNTIME_METHODS="['ccall','FS','UTF8ToString']"
ls -l /src/out/edax.*
