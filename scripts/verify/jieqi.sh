# shellcheck shell=bash
# Cờ Úp: choose the game, move and reveal, computer reply, undo, reload keeps the game.
# Run with: ./scripts/verify.sh jieqi

browser_start jieqi
HIST="document.querySelector('[data-testid=move-history]')?.textContent.replace(/\\s+/g,' ').trim() ?? ''"

ab open "$BASE/" >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
sleep 0.6
expect "chooser shows the Cờ Úp card" "!!document.querySelector('[data-testid=choose-jieqi]')"
ab click "[data-testid=choose-jieqi]" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1
expect "Cờ Úp card opens the jieqi board" "location.search.includes('game=jieqi') && document.querySelector('[data-testid=board-canvas]')?.dataset.game === 'jieqi'"
expect "Cờ Úp hides the eval bar and threat view" "!document.querySelector('[data-testid=eval-bar]') && !document.querySelector('[data-testid=threats]')"

play_move c3 c4
sleep 0.8
expect "a face-down move is revealed in the move list" "/=[kabnrcp]/.test($HIST)"
for _ in $(seq 1 30); do
	n="$(ab eval "document.querySelectorAll('[data-testid^=move-ply-]').length" 2>&1 | tail -n 1)"
	[ "$n" = "2" ] && break
	sleep 0.5
done
expect "computer replies" "document.querySelectorAll('[data-testid^=move-ply-]').length === 2"
BEFORE="$(ab eval "$HIST" 2>&1 | tail -n 1)"

ab click "[data-testid=undo]" >/dev/null 2>&1
sleep 0.8
expect "undo takes back the move and the reply" "document.querySelectorAll('[data-testid^=move-ply-]').length === 0"

play_move c3 c4
for _ in $(seq 1 30); do
	n="$(ab eval "document.querySelectorAll('[data-testid^=move-ply-]').length" 2>&1 | tail -n 1)"
	[ "$n" = "2" ] && break
	sleep 0.5
done
SAVED="$(ab eval "$HIST" 2>&1 | tail -n 1)"
sleep 0.8
ab reload >/dev/null 2>&1 || ab open "$BASE/?game=jieqi" >/dev/null 2>&1
unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.2
AFTER="$(ab eval "$HIST" 2>&1 | tail -n 1)"
if [ -n "$SAVED" ] && [ "$SAVED" = "$AFTER" ]; then
	echo "PASS browser: reload keeps the Cờ Úp game"
else
	echo "FAIL browser: reload keeps the Cờ Úp game (saved: $SAVED, after: $AFTER)"
	FAILED=1
fi
echo "info: first reveal line $BEFORE"
browser_end
