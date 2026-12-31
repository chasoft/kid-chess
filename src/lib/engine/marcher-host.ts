// Classic host worker for Marcher (8×8 English checkers). A classic worker can importScripts()
// the emscripten build, which declares `var createMarcher` at worker global scope.

export const MARCHER_HOST_SOURCE = String.raw`
let mod = null;
function load(base, simd) {
  if (!mod) {
    importScripts(base + (simd ? 'marcher.js' : 'marcher-scalar.js'));
    mod = createMarcher({ locateFile: function (p) { return base + p; } });
  }
  return mod;
}
self.addEventListener('message', function (event) {
  const m = event.data;
  load(m.base, m.simd).then(function (M) {
    M._wasm_search(BigInt(m.p1), BigInt(m.p2), BigInt(m.p1k), BigInt(m.p2k), m.player, m.time, m.depth, m.forced);
    const ptr = M._wasm_result_ptr() >> 2;
    self.postMessage({ id: m.id, from: M.HEAP32[ptr], to: M.HEAP32[ptr + 1], eval: M.HEAP32[ptr + 2], depth: M.HEAP32[ptr + 3] });
  }).catch(function (err) {
    self.postMessage({ id: m.id, error: String(err && err.message || err) });
  });
});
`;
