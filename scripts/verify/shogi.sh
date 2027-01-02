# Shogi (Cờ Shogi): choose the game, move, Fairy-Stockfish reply, undo, reload,
# promote a capturing piece, drop a captured piece from hand, reload keeps drops.
# Run with: ./scripts/verify.sh shogi
# shellcheck shell=bash

browser_start shogi
PLIES="document.querySelectorAll('[data-testid^=move-ply-]').length"
CANVAS="document.querySelector('[data-testid=board-canvas]')"

tap_sq() {
	local js xy
	js="(() => { const SQ = '$1'; const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell, files=+d.files, ranks=+d.ranks, flip=d.flipped==='true', mir=d.mirrored==='true'; const f='abcdefghi'.indexOf(SQ[0]); const rank=+SQ.slice(1)-1; const sf=(flip!==mir)?files-1-f:f; const sr=flip?rank:ranks-1-rank; return Math.round(r.left+(sf+0.5)*cell)+','+Math.round(r.top+(sr+0.5)*cell); })()"
	xy="$(ab eval "$js" 2>&1 | tail -n 1 | tr -d '"')"
	ab mouse move "${xy%,*}" "${xy#*,}" >/dev/null 2>&1
	ab mouse down >/dev/null 2>&1
	ab mouse up >/dev/null 2>&1
	sleep 0.35
}
wait_plies() {
	for _ in $(seq 1 80); do
		[ "$(ab eval "$PLIES" 2>&1 | tail -n 1)" = "$1" ] && return
		sleep 0.5
	done
}

ab open "$BASE/?lang=vi" >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
sleep 0.6
expect "chooser shows the Shogi card" "!!document.querySelector('[data-testid=choose-shogi]')"
ab click "[data-testid=choose-shogi]" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 2
expect "Shogi card opens the 9×9 board" "location.search.includes('game=shogi') && $CANVAS?.dataset.game === 'shogi' && $CANVAS?.dataset.files === '9' && $CANVAS?.dataset.ranks === '9'"
expect "both hand trays are rendered" "!!document.querySelector('[data-testid=shogi-hand-w]') && !!document.querySelector('[data-testid=shogi-hand-b]')"

tap_sq c3
tap_sq c4
wait_plies 2
expect "a move gets a Fairy-Stockfish reply" "$PLIES === 2"

ab click "[data-testid=undo]" >/dev/null 2>&1
sleep 0.6
expect "undo takes back the move and the reply" "$PLIES === 0"

tap_sq c3
tap_sq c4
wait_plies 2
ab reload >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
expect "reload keeps the Shogi game" "$PLIES === 2"

# Two players: open the bishop diagonal, capture with promotion choice, then drop from hand.
ab open "$BASE/?game=shogi&play=local&lang=en" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
for _ in 1 2; do
	ab click "[data-testid=undo]" >/dev/null 2>&1
	sleep 0.25
done
wait_plies 0

tap_sq c3; tap_sq c4
tap_sq g7; tap_sq g6
tap_sq b2; tap_sq h8
ab wait "[data-testid=promotion]" >/dev/null 2>&1
expect "bishop capture in camp asks whether to promote" "!!document.querySelector('[data-testid=promo-yes]') && !!document.querySelector('[data-testid=promo-keep]')"
ab click "[data-testid=promo-yes]" >/dev/null 2>&1
wait_plies 3
expect "captured bishop appears in Sente's hand" "!!document.querySelector('[data-testid=hand-w-bishop]')"

tap_sq g9; tap_sq h8
wait_plies 4
ab click "[data-testid=hand-w-bishop]" >/dev/null 2>&1
sleep 0.35
tap_sq e5
wait_plies 5
expect "dropping the bishop removes it from hand" "$PLIES === 5 && !document.querySelector('[data-testid=hand-w-bishop]')"

ab reload >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
expect "reload keeps a game with promotions and drops" "$PLIES === 5"
browser_end
