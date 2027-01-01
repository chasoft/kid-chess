# shellcheck shell=bash
# Checkers (Cờ Đam): choose the game, move, engine reply, forced capture highlight, undo, hint,
# reload keeps the game, 10×10 rules from the URL, Progress filter.
# Run with: ./scripts/verify.sh checkers

browser_start checkers
PLIES="document.querySelectorAll('[data-testid^=move-ply-]').length"
CANVAS="document.querySelector('[data-testid=board-canvas]')"

tap_sq() { # tap_sq <square> — tap a board square such as b3
	local js xy
	js="(() => { const SQ = '$1'; const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell, files=+d.files, ranks=+d.ranks, flip=d.flipped==='true', mir=d.mirrored==='true'; const f='abcdefghij'.indexOf(SQ[0]); const rank=+SQ.slice(1)-1; const sf=(flip!==mir)?files-1-f:f; const sr=flip?rank:ranks-1-rank; return Math.round(r.left+(sf+0.5)*cell)+','+Math.round(r.top+(sr+0.5)*cell); })()"
	xy="$(ab eval "$js" 2>&1 | tail -n 1 | tr -d '"')"
	ab mouse move "${xy%,*}" "${xy#*,}" >/dev/null 2>&1
	ab mouse down >/dev/null 2>&1
	ab mouse up >/dev/null 2>&1
	sleep 0.35
}
move_sq() { tap_sq "$1"; tap_sq "$2"; }
wait_plies() {
	for _ in $(seq 1 60); do
		[ "$(ab eval "$PLIES" 2>&1 | tail -n 1)" = "$1" ] && return
		sleep 0.5
	done
}

ab open "$BASE/" >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
sleep 0.6
expect "chooser shows the Checkers card" "!!document.querySelector('[data-testid=choose-checkers]')"
ab click "[data-testid=choose-checkers]" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 2
expect "Checkers card opens the 8×8 board" "location.search.includes('game=checkers') && $CANVAS?.dataset.game === 'checkers' && $CANVAS?.dataset.files === '8'"
expect "the kid plays the dark pieces first" "document.querySelector('[data-testid=turn]')?.textContent.includes('Đen')"

move_sq b3 c4
wait_plies 2
expect "a move gets an engine reply" "$PLIES === 2"

ab click "[data-testid=hint]" >/dev/null 2>&1
for _ in $(seq 1 40); do
	[ "$(ab eval "document.querySelector('[data-testid=hint-tip]')?.dataset.kind ?? ''" 2>&1 | tail -n 1)" = "best" ] && break
	sleep 0.5
done
expect "hint suggests a move" "document.querySelector('[data-testid=hint-tip]')?.dataset.kind === 'best'"

ab click "[data-testid=undo]" >/dev/null 2>&1
sleep 0.8
expect "undo takes back the move and the reply" "$PLIES === 0"

move_sq f3 e4
wait_plies 2
sleep 0.8
ab reload >/dev/null 2>&1
unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
expect "reload keeps the Checkers game" "$PLIES === 2"

ab open "$BASE/?game=checkers&play=local&rules=10" >/dev/null 2>&1
unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
expect "rules=10 opens the 10×10 board" "$CANVAS?.dataset.files === '10'"

ab open "$BASE/settings?game=checkers&lang=en&tab=rules" >/dev/null 2>&1
unlock
sleep 1.2
expect "settings offer the Checkers rules" "!!document.querySelector('[data-testid=checkers-rules-10]')"
ab click "[data-testid=checkers-rules-10]" >/dev/null 2>&1
sleep 0.6
expect "choosing 10×10 writes rules=10" "location.search.includes('rules=10')"

# Forced capture: seed b3-c4, c6-d5, c4-b5 so Black must jump a6xc4.
ab open "$BASE/?game=checkers&play=local" >/dev/null 2>&1
unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1
move_sq b3 c4
move_sq c6 d5
move_sq c4 b5
sleep 0.5
expect "the piece that must capture is highlighted" "($CANVAS?.dataset.mustCapture ?? '').includes('a6') && $PLIES === 3"
tap_sq a6
sleep 0.4
expect "selecting the jumping piece marks its victim" "($CANVAS?.dataset.checkersVictims ?? '').length > 0"
tap_sq c4
sleep 0.6
expect "the jump captures" "$PLIES === 4"
browser_end
