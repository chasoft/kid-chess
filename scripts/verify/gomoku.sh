# shellcheck shell=bash
# Cờ ca rô (Gomoku): choose the game, place stones, Rapfi replies, undo, hint, reload keeps the game,
# five in a row wins and is saved to Progress, iPad portrait layout.
# Run with: ./scripts/verify.sh gomoku

browser_start gomoku
HIST="document.querySelector('[data-testid=move-history]')?.textContent.replace(/\\s+/g,' ').trim() ?? ''"
PLIES="document.querySelectorAll('[data-testid^=move-ply-]').length"

tap_point() { # tap_point <square> — one tap places a Gomoku stone
	local js xy
	js="(() => { const SQ = '$1'; const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell, pad=+d.pad, files=+d.files, ranks=+d.ranks, flip=d.flipped==='true'; const f='abcdefghijklmno'.indexOf(SQ[0]); const rank=+SQ.slice(1); const sf=flip?files-1-f:f; const sr=flip?rank:ranks-1-rank; return Math.round(r.left+pad+sf*cell)+','+Math.round(r.top+pad+sr*cell); })()"
	xy="$(ab eval "$js" 2>&1 | tail -n 1 | tr -d '"')"
	ab mouse move "${xy%,*}" "${xy#*,}" >/dev/null 2>&1
	ab mouse down >/dev/null 2>&1
	ab mouse up >/dev/null 2>&1
	sleep 0.4
}
wait_plies() { # wait_plies <n>
	for _ in $(seq 1 40); do
		[ "$(ab eval "$PLIES" 2>&1 | tail -n 1)" = "$1" ] && return
		sleep 0.5
	done
}

ab open "$BASE/" >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
sleep 0.6
expect "chooser shows the Cờ ca rô card" "!!document.querySelector('[data-testid=choose-gomoku]')"
mkdir -p /tmp/kc59/shots
ab screenshot "/tmp/kc59/shots/chooser-desktop.png" >/dev/null 2>&1 || true
ab click "[data-testid=choose-gomoku]" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
expect "Cờ ca rô card opens the 15×15 Gomoku board" "location.search.includes('game=gomoku') && document.querySelector('[data-testid=board-canvas]')?.dataset.game === 'gomoku' && document.querySelector('[data-testid=board-canvas]')?.dataset.files === '15'"
expect "Gomoku hides the eval bar, threats and think" "!document.querySelector('[data-testid=eval-bar]') && !document.querySelector('[data-testid=threats]') && !document.querySelector('[data-testid=toggle-thinking-arrow]')"
expect "Gomoku hides the xiangqi piece guide" "!document.querySelector('[data-testid=xiangqi-legend]')"
expect "the kid plays Black first" "document.querySelector('[data-testid=turn]')?.textContent.includes('Đen')"

hover_point() { # hover an unflipped Gomoku intersection
	local kind=mouse
	if [ "$#" -ge 2 ]; then kind="$2"; fi
	ab eval "(() => { const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(),d=c.dataset; const sq='$1'; const f='abcdefghijklmno'.indexOf(sq[0]),rank=+sq.slice(1); const size=+d.pad*2+14*+d.cell; c.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'$kind',clientX:r.left+(+d.pad+f*+d.cell)*r.width/size,clientY:r.top+(+d.pad+(14-rank)*+d.cell)*r.height/size})); })()" >/dev/null 2>&1
}
hover_point h7
expect "mouse hover previews the current black stone" "document.querySelector('[data-testid=board-canvas]').dataset.stoneGhost === 'h7:w'"
hover_point i7
expect "hover preview follows the mouse" "document.querySelector('[data-testid=board-canvas]').dataset.stoneGhost === 'i7:w'"
hover_point i7 touch
expect "touch does not show a hover preview" "!document.querySelector('[data-testid=board-canvas]').dataset.stoneGhost"
hover_point h7
ab eval "document.querySelector('[data-testid=board-canvas]').dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse'}))" >/dev/null 2>&1
expect "leaving the board hides the hover preview" "!document.querySelector('[data-testid=board-canvas]').dataset.stoneGhost"
expect "Gomoku coordinates are off by default" "document.querySelector('[data-testid=board-canvas]').dataset.stoneLabels === 'false'"
expect "Gomoku wooden background is on by default" "document.querySelector('[data-testid=board-canvas]').dataset.boardBackground === 'true'"
ab click ".rail a[href='/settings'], .rail a[href^='/settings?']" >/dev/null 2>&1
ab click "[data-testid=settings-nav-board]" >/dev/null 2>&1
ab wait "[data-testid=toggle-coords]" >/dev/null 2>&1
ab click "[data-testid=toggle-coords]" >/dev/null 2>&1
sleep 0.3
expect "settings enables Gomoku coordinates in the URL" "new URLSearchParams(location.search).get('coords') === '1'"
ab click ".rail-item[href='/'], .rail-item[href^='/?']" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1
unlock
expect "Gomoku coordinates follow the cell size threshold" "(() => { const d=document.querySelector('[data-testid=board-canvas]').dataset; return d.game === 'gomoku' && (d.stoneLabels === 'true') === (+d.cell >= 34); })()"

tap_point h7
wait_plies 2
expect "a tap places a stone and Rapfi replies" "$PLIES === 2"
echo "info: moves $(ab eval "$HIST" 2>&1 | tail -n 1)"
hover_point h7
expect "occupied intersection has no hover preview" "!document.querySelector('[data-testid=board-canvas]').dataset.stoneGhost"

tap_point h7
sleep 0.4
expect "tapping an occupied intersection does nothing" "$PLIES === 2"

ab click "[data-testid=hint]" >/dev/null 2>&1
for _ in $(seq 1 30); do
	[ "$(ab eval "document.querySelector('[data-testid=hint-tip]')?.dataset.kind ?? ''" 2>&1 | tail -n 1)" = "best" ] && break
	sleep 0.5
done
expect "hint suggests an intersection" "document.querySelector('[data-testid=hint-tip]')?.dataset.kind === 'best'"
echo "info: hint $(ab eval "document.querySelector('[data-testid=hint-tip]')?.textContent.trim()" 2>&1 | tail -n 1)"

ab click "[data-testid=undo]" >/dev/null 2>&1
sleep 0.8
expect "undo takes back the stone and the reply" "$PLIES === 0"

for sq in h7 g8 i8 f6; do
	n="$(ab eval "$PLIES" 2>&1 | tail -n 1)"
	tap_point $sq
	wait_plies $((n + 2))
done
sleep 0.8
ab screenshot "/tmp/kc59/shots/desktop-midgame.png" >/dev/null 2>&1 || true
SAVED="$(ab eval "$HIST" 2>&1 | tail -n 1)"
sleep 0.8
ab reload >/dev/null 2>&1 || ab open "$BASE/?game=gomoku" >/dev/null 2>&1
unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
AFTER="$(ab eval "$HIST" 2>&1 | tail -n 1)"
if [ -n "$SAVED" ] && [ "$SAVED" = "$AFTER" ]; then
	echo "PASS browser: reload keeps the Gomoku game"
else
	echo "FAIL browser: reload keeps the Gomoku game (saved: $SAVED, after: $AFTER)"
	FAILED=1
fi

ab set viewport 820 1180 >/dev/null 2>&1
sleep 1.2
expect "iPad portrait: page does not scroll" "document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1"
ab screenshot "/tmp/kc59/shots/ipad-portrait-midgame.png" >/dev/null 2>&1 || true
ab set viewport 1280 800 >/dev/null 2>&1
sleep 1

ab click ".rail a[href='/profiles'], .rail a[href^='/profiles?']" >/dev/null 2>&1
ab wait "[data-testid=new-profile]" >/dev/null 2>&1
ab click "[data-testid=new-profile]" >/dev/null 2>&1
ab fill "[data-testid=profile-name]" "Alex" >/dev/null 2>&1
ab click "[data-testid=save-profile]" >/dev/null 2>&1
ab wait "[data-testid=profile-Alex]" >/dev/null 2>&1

ab eval "(async () => { const open = indexedDB.open('kid-chess'); const db = await new Promise((res, rej) => { open.onsuccess = () => res(open.result); open.onerror = () => rej(open.error); }); const pid = await new Promise((res) => { const r = db.transaction('profiles').objectStore('profiles').getAll(); r.onsuccess = () => res(r.result[0]?.id ?? ''); }); await new Promise((res, rej) => { const tx = db.transaction('ongoing', 'readwrite'); tx.objectStore('ongoing').put({ id: pid + ':gomoku', profileId: pid, gameType: 'gomoku', startFen: 'w', moves: ['e7', 'e8', 'f7', 'f8', 'g7', 'g8', 'h7', 'h8'], evals: [], judgements: [], mode: 'local', level: 1, side: 'w', updatedAt: new Date().toISOString() }); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }); db.close(); return 'seeded'; })()" >/dev/null 2>&1
ab open "$BASE/?game=gomoku&play=local" >/dev/null 2>&1
unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.5
expect "seeded game shows eight stones" "$PLIES === 8"
tap_point i7
for _ in $(seq 1 20); do
	[ "$(ab eval "!!document.querySelector('[data-testid=post-game]')" 2>&1 | tail -n 1)" = "true" ] && break
	sleep 0.4
done
expect "the fifth stone in a row ends the game" "!!document.querySelector('[data-testid=post-game]')"
expect "the result says Black wins with five in a row" "/Đen thắng/.test(document.querySelector('[data-testid=turn]')?.textContent ?? '') && /5 quân liên tiếp/.test(document.querySelector('[data-testid=turn]')?.textContent ?? '')"
sleep 1.5
ab screenshot "/tmp/kc59/shots/desktop-win.png" >/dev/null 2>&1 || true
ab set viewport 820 1180 >/dev/null 2>&1
sleep 1.2
ab screenshot "/tmp/kc59/shots/ipad-portrait-win.png" >/dev/null 2>&1 || true
ab set viewport 1280 800 >/dev/null 2>&1
sleep 0.8

ab click "[data-testid=post-game-hide]" >/dev/null 2>&1
sleep 0.3
ab click ".rail a[href='/progress'], .rail a[href^='/progress?']" >/dev/null 2>&1
ab wait "[data-testid=saved-games]" >/dev/null 2>&1
sleep 0.6
expect "progress lists the saved Gomoku game" "[...document.querySelectorAll('[data-testid=saved-game] .g-main')].some(e => e.textContent.includes('Cờ ca rô'))"
ab click "[data-testid=filter-gomoku]" >/dev/null 2>&1; sleep 0.3
expect "the Gomoku filter keeps the Gomoku game" "document.querySelectorAll('[data-testid=saved-game]').length === 1"
ab click "[data-testid=replay-game]" >/dev/null 2>&1
ab wait "[data-testid=replay]" >/dev/null 2>&1
sleep 1
ab click "[data-testid=replay-last]" >/dev/null 2>&1; sleep 0.6
expect "replay shows the Gomoku board" "document.querySelector('[data-testid=replay] canvas')?.dataset.game === 'gomoku'"
ab screenshot "/tmp/kc59/shots/replay.png" >/dev/null 2>&1 || true

ab open "$BASE/settings?game=gomoku&tab=engines" >/dev/null 2>&1
unlock
sleep 1.5
expect "Settings lists the Rapfi engine" "!!document.querySelector('[data-testid=\"engine-info-gomoku\"]')"
ab open "$BASE/?game=gomoku&play=local&coords=1&boardbg=0&scheme=dark" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1
unlock
expect "Gomoku can show coordinates on a lines-only board" "(() => { const d=document.querySelector('[data-testid=board-canvas]').dataset; return d.boardBackground === 'false' && d.stoneLabels === 'true'; })()"
ab open "$BASE/?game=gomoku&play=local&coords=0&boardbg=1" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1
unlock
expect "Gomoku coordinates can be turned off and background restored" "(() => { const d=document.querySelector('[data-testid=board-canvas]').dataset; return d.boardBackground === 'true' && d.stoneLabels === 'false'; })()"

browser_end
