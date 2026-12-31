# shellcheck shell=bash
# Go (Cờ Vây): choose the game, place a stone, KataGo reply, undo, reload,
# 13×13 from the URL, two passes open the scoring view, then the game-over dialog, resign.
# Run with: ./scripts/verify.sh go

browser_start go
PLIES="document.querySelectorAll('[data-testid^=move-ply-]').length"
CANVAS="document.querySelector('[data-testid=board-canvas]')"

tap_point() {
	local js xy
	js="(() => { const SQ = '$1'; const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell, pad=+d.pad, files=+d.files, ranks=+d.ranks, flip=d.flipped==='true'; const f='abcdefghijklm'.indexOf(SQ[0]); const rank=+SQ.slice(1); const sf=flip?files-1-f:f; const sr=flip?rank:ranks-1-rank; return Math.round(r.left+pad+sf*cell)+','+Math.round(r.top+pad+sr*cell); })()"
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

ab open "$BASE/" >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
sleep 0.6
expect "chooser shows the Go card" "!!document.querySelector('[data-testid=choose-go]')"
ab click "[data-testid=choose-go]" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 2
expect "Go card opens the 9×9 board" "location.search.includes('game=go') && $CANVAS?.dataset.game === 'go' && $CANVAS?.dataset.files === '9'"
expect "Black moves first" "document.querySelector('[data-testid=turn]')?.textContent.includes('Đen')"
expect "Pass and Resign buttons are shown" "!!document.querySelector('[data-testid=go-pass]') && !!document.querySelector('[data-testid=go-resign]')"

tap_point e4
wait_plies 2
expect "a stone gets a KataGo reply" "$PLIES === 2"

ab click "[data-testid=undo]" >/dev/null 2>&1
sleep 0.6
expect "undo takes back the stone and the reply" "$PLIES === 0"

tap_point e4
wait_plies 2
ab reload >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
expect "reload keeps the Go game" "$PLIES === 2"

ab open "$BASE/?game=go&size=13&lang=en" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
expect "size=13 opens the 13×13 board" "$CANVAS?.dataset.files === '13'"
ab open "$BASE/settings?game=go&lang=en" >/dev/null 2>&1
sleep 1.2
expect "settings offer the Go board sizes" "!!document.querySelector('[data-testid=go-size-9]') && !!document.querySelector('[data-testid=go-size-13]')"
ab click "[data-testid=go-size-13]" >/dev/null 2>&1
sleep 0.4
expect "choosing 13×13 writes size=13" "new URLSearchParams(location.search).get('size') === '13'"

ab open "$BASE/?game=go&play=local&lang=en" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
tap_point c2
sleep 0.4
ab click "[data-testid=go-pass]" >/dev/null 2>&1
sleep 0.4
ab click "[data-testid=go-pass]" >/dev/null 2>&1
for _ in $(seq 1 60); do
	[ "$(ab eval "!!document.querySelector('[data-testid=go-score]')" 2>&1 | tail -n 1)" = "true" ] && break
	sleep 0.5
done
expect "two passes open the scoring view" "!!document.querySelector('[data-testid=go-score]') && document.querySelector('[data-testid=go-score]').textContent.includes('7.5')"
ab click "[data-testid=go-score-done]" >/dev/null 2>&1
sleep 0.8
expect "the shared game-over dialog follows the scoring view" "!!document.querySelector('[role=dialog]')"

ab open "$BASE/?game=go&play=local&lang=en" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.2
tap_point e4
sleep 0.3
ab click "[data-testid=go-resign]" >/dev/null 2>&1
sleep 1
expect "resign ends the game" "$PLIES === 2 && !!document.querySelector('[role=dialog]')"
browser_end
