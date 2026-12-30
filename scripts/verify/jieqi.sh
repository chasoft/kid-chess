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
expect "a face-down move is revealed in the move list" "/（.+）/.test($HIST)"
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

# Save a finished Cờ Úp game and replay it from Progress.
# Seed a fixed ongoing game one move before mate, then play that one move.
ab click ".rail a[href='/profiles'], .rail a[href^='/profiles?']" >/dev/null 2>&1
ab wait "[data-testid=new-profile]" >/dev/null 2>&1
ab click "[data-testid=new-profile]" >/dev/null 2>&1
ab fill "[data-testid=profile-name]" "Alex" >/dev/null 2>&1
ab click "[data-testid=save-profile]" >/dev/null 2>&1
ab wait "[data-testid=profile-Alex]" >/dev/null 2>&1
SETUP='{"pieces":{"e0":{"side":"w","role":"king"},"d7":{"side":"w","role":"rook"},"d5":{"side":"w","role":"rook"},"b0":{"side":"w","role":"horse"},"b2":{"side":"w","role":"horse"},"c0":{"side":"w","role":"elephant"},"c3":{"side":"w","role":"elephant"},"d0":{"side":"w","role":"advisor"},"e3":{"side":"w","role":"advisor"},"f0":{"side":"w","role":"cannon"},"g0":{"side":"w","role":"cannon"},"g3":{"side":"w","role":"pawn"},"h0":{"side":"w","role":"pawn"},"h2":{"side":"w","role":"pawn"},"i0":{"side":"w","role":"pawn"},"i3":{"side":"w","role":"pawn"},"e9":{"side":"b","role":"king"},"d9":{"side":"b","role":"advisor"},"f9":{"side":"b","role":"advisor"},"e8":{"side":"b","role":"elephant"},"a9":{"side":"b","role":"rook"},"b7":{"side":"b","role":"rook"},"b9":{"side":"b","role":"horse"},"c6":{"side":"b","role":"horse"},"c9":{"side":"b","role":"elephant"},"e6":{"side":"b","role":"cannon"},"g6":{"side":"b","role":"cannon"},"g9":{"side":"b","role":"pawn"},"h7":{"side":"b","role":"pawn"},"h9":{"side":"b","role":"pawn"},"i6":{"side":"b","role":"pawn"},"i9":{"side":"b","role":"pawn"}}}'
ab eval "(async () => { const open = indexedDB.open('kid-chess'); const db = await new Promise((res, rej) => { open.onsuccess = () => res(open.result); open.onerror = () => rej(open.error); }); const pid = await new Promise((res) => { const r = db.transaction('profiles').objectStore('profiles').getAll(); r.onsuccess = () => res(r.result[0].id); }); await new Promise((res, rej) => { const tx = db.transaction('ongoing', 'readwrite'); tx.objectStore('ongoing').put({ id: pid + ':jieqi', profileId: pid, gameType: 'jieqi', startFen: '', moves: ['b0c2', 'c6c5'], evals: [], judgements: [], mode: 'local', level: 1, side: 'w', updatedAt: new Date().toISOString(), notes: { m0: [{ kind: 'mark', square: 'a0', mark: 'circle', color: 'green' }] }, setup: $SETUP }); tx.oncomplete = () => res(true); tx.onerror = () => rej(tx.error); }); db.close(); return 'seeded'; })()" >/dev/null 2>&1
ab open "$BASE/?game=jieqi&play=local" >/dev/null 2>&1
unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.2
play_move d7 d9
for _ in $(seq 1 20); do
	[ "$(ab eval "!!document.querySelector('[data-testid=post-game]')" 2>&1 | tail -n 1)" = "true" ] && break
	sleep 0.4
done
expect "the mating move ends the Cờ Úp game" "!!document.querySelector('[data-testid=post-game]')"
PLAYED="$(ab eval "$HIST" 2>&1 | tail -n 1)"
ab click ".rail a[href='/progress'], .rail a[href^='/progress?']" >/dev/null 2>&1
ab wait "[data-testid=saved-games]" >/dev/null 2>&1
sleep 0.6
expect "progress lists the saved Cờ Úp game" "[...document.querySelectorAll('[data-testid=saved-game] .g-main')].some(e => e.textContent.includes('Cờ Úp'))"
ab click "[data-testid=filter-jieqi]" >/dev/null 2>&1; sleep 0.3
expect "the Cờ Úp filter keeps the Cờ Úp game" "document.querySelectorAll('[data-testid=saved-game]').length === 1"
ab click "[data-testid=replay-game]" >/dev/null 2>&1
ab wait "[data-testid=replay]" >/dev/null 2>&1
sleep 1
ab click "[data-testid=replay-last]" >/dev/null 2>&1; sleep 0.5
REPLAY="$(ab eval "[...document.querySelectorAll('[data-testid=replay-moves] button')].map(e => e.textContent.trim()).join(' ')" 2>&1 | tail -n 1)"
echo "info: played $PLAYED"
echo "info: replay $REPLAY"
MOVE="$(ab eval "[...document.querySelectorAll('[data-testid^=replay-ply-]')].at(-1)?.querySelector('span:last-child')?.textContent.trim() ?? ''" 2>&1 | tail -n 1 | tr -d '"')"
if [ -n "$MOVE" ] && [[ "$PLAYED" == *"$MOVE"* ]]; then
	echo "PASS browser: replay shows the same Cờ Úp move"
else
	echo "FAIL browser: replay shows the same Cờ Úp move (played: $PLAYED, replay: $MOVE)"
	FAILED=1
fi
browser_end
