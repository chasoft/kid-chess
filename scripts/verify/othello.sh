# Othello (Cờ Lật): choose the game, place a disc, Edax reply, undo, reload,
# disc counter, play a local game to the end, game-over dialog shows the disc count.
# Run with: ./scripts/verify.sh othello
# shellcheck shell=bash

browser_start othello
PLIES="document.querySelectorAll('[data-testid^=move-ply-]').length"
CANVAS="document.querySelector('[data-testid=board-canvas]')"

tap_point() {
	local js xy
	js="(() => { const SQ = '$1'; const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell, files=+d.files, ranks=+d.ranks, flip=d.flipped==='true', mir=d.mirrored==='true'; const f='abcdefghij'.indexOf(SQ[0]); const rank=+SQ.slice(1)-1; const sf=(flip!==mir)?files-1-f:f; const sr=flip?rank:ranks-1-rank; return Math.round(r.left+(sf+0.5)*cell)+','+Math.round(r.top+(sr+0.5)*cell); })()"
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
expect "chooser shows the Othello card" "!!document.querySelector('[data-testid=choose-othello]')"
ab click "[data-testid=choose-othello]" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 2
expect "Othello card opens the 8×8 board" "location.search.includes('game=othello') && $CANVAS?.dataset.game === 'othello' && $CANVAS?.dataset.files === '8'"
expect "Black moves first" "document.querySelector('[data-testid=turn]')?.textContent.includes('Đen')"
expect "disc counter shows 2 and 2" "document.querySelector('[data-testid=othello-count-top]')?.textContent.includes('2')"

tap_point d3
expect "Edax waits before replying" "$PLIES === 1 && $CANVAS?.dataset.lastMoveBy === 'player'"
wait_plies 2
expect "a disc gets an Edax reply" "$PLIES === 2"
expect "the reply is marked as the computer's" "$CANVAS?.dataset.lastMoveBy === 'engine'"

# The inspector board follows the chosen engine variation.
PREVIEW="document.querySelectorAll('[data-testid=board-canvas]')[1]?.dataset"
ab click "[data-testid=inspect-move-2]" >/dev/null 2>&1
ab wait "[data-testid=variant-line-0]" >/dev/null 2>&1
sleep 1
expect "the inspector rings the best move" "$PREVIEW.pieces === '5' && $PREVIEW.hint.length === 4"
ab click "[data-testid=variant-line-0]" >/dev/null 2>&1
sleep 0.8
expect "choosing a variation plays it on the inspector board" "+$PREVIEW.pieces === 6"
ab press Escape >/dev/null 2>&1
sleep 0.5

ab click "[data-testid=undo]" >/dev/null 2>&1
sleep 0.6
expect "undo takes back the disc and the reply" "$PLIES === 0"

tap_point f5
wait_plies 2
ab reload >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
expect "reload keeps the Othello game" "$PLIES === 2"

# A forced pass is made for the player, and a game holding one survives a reload.
ab open "$BASE/?game=othello&play=local&lang=en" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
# The game against the computer above is still saved: take it back first.
for _ in 1 2; do
	ab click "[data-testid=undo]" >/dev/null 2>&1
	sleep 0.2
done
wait_plies 0
for sq in d3 c3 b3 b2 f5 a3 a1 c1; do tap_point "$sq"; done
wait_plies 9
expect "the stuck side passes by itself" "$PLIES === 9 && document.querySelector('[data-testid=turn]')?.textContent.includes('passes')"
ab reload >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 2
expect "reload keeps a game with a pass" "$PLIES === 9"
ab click "[data-testid=undo]" >/dev/null 2>&1
sleep 1.5
expect "undo takes back the pass and the disc before it" "$PLIES === 7"

# Two players: the shortest game there is, where White loses every disc in nine moves.
for _ in $(seq 1 7); do
	ab click "[data-testid=undo]" >/dev/null 2>&1
	sleep 0.2
done
wait_plies 0
for sq in f5 d6 c5 f4 e3 f6 g5 e6 e7; do tap_point "$sq"; done
sleep 1.5
expect "a local game reaches the game-over dialog" "!!document.querySelector('[role=dialog]')"
expect "the game-over dialog shows the final disc count" "/Black 13 · White 0/.test(document.querySelector('[role=dialog]')?.textContent ?? '')"
ab click "[data-testid=post-game-hide]" >/dev/null 2>&1
sleep 0.3

# Opponent modal shows Black and White (not two Blacks) for Reversi.
ab click "[data-testid=choose-opponent]" >/dev/null 2>&1
ab wait "[data-testid=modal-tab-bot]" >/dev/null 2>&1
ab click "[data-testid=modal-tab-bot]" >/dev/null 2>&1
ab wait "[data-testid=modal-side-w]" >/dev/null 2>&1
expect "opponent modal lists Black and White for Reversi" "document.querySelector('[data-testid=modal-side-w]')?.textContent.includes('Black') && document.querySelector('[data-testid=modal-side-b]')?.textContent.includes('White')"
ab press Escape >/dev/null 2>&1
sleep 0.4

# With an active profile, a finished Reversi game is saved and reviewable in Progress.
ab click ".rail a[href='/profiles'], .rail a[href^='/profiles?']" >/dev/null 2>&1
ab wait "[data-testid=new-profile]" >/dev/null 2>&1
ab click "[data-testid=new-profile]" >/dev/null 2>&1
ab fill "[data-testid=profile-name]" "Alex" >/dev/null 2>&1
ab click "[data-testid=save-profile]" >/dev/null 2>&1
ab wait "[data-testid=profile-Alex]" >/dev/null 2>&1

ab open "$BASE/?game=othello&play=local&lang=en" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.2
for sq in f5 d6 c5 f4 e3 f6 g5 e6 e7; do tap_point "$sq"; done
for _ in $(seq 1 30); do
	[ "$(ab eval "!!document.querySelector('[data-testid=post-game]')" 2>&1 | tail -n 1)" = "true" ] && break
	sleep 0.4
done
expect "finished Reversi game shows result dialog with profile" "!!document.querySelector('[data-testid=post-game]')"
ab click "[data-testid=post-game-hide]" >/dev/null 2>&1
sleep 0.3
ab click ".rail a[href='/progress'], .rail a[href^='/progress?']" >/dev/null 2>&1
ab wait "[data-testid=saved-games]" >/dev/null 2>&1
sleep 0.6
expect "Progress lists the saved Reversi game" "[...document.querySelectorAll('[data-testid=saved-game] .g-main')].some(e => e.textContent.includes('Reversi'))"
ab click "[data-testid=filter-othello]" >/dev/null 2>&1
sleep 0.3
expect "Reversi filter shows the saved game" "document.querySelectorAll('[data-testid=saved-game]').length === 1"
ab click "[data-testid=replay-game]" >/dev/null 2>&1
ab wait "[data-testid=replay]" >/dev/null 2>&1
sleep 0.8
ab click "[data-testid=replay-last]" >/dev/null 2>&1
sleep 0.4
expect "Replay opens the saved Reversi game with disc count" "document.querySelector('[data-testid=replay] canvas')?.dataset.game === 'othello' && /Black 13 · White 0/.test(document.querySelector('[data-testid=replay-othello-counts]')?.textContent ?? '')"
browser_end
