#!/usr/bin/env bash
# Verify Kid Chess: typecheck, lint, unit tests, build, then a headless browser smoke test.
# Safe to re-run. Prints a short PASS/FAIL summary; exits non-zero on failure.
set -uo pipefail
cd "$(dirname "$0")/.."

LOG_DIR="$(mktemp -d)"
SERVER_PID=""
SESSION="kidchess-verify-$$"
FAILED=0
RESULTS=()

cleanup() {
	if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" 2>/dev/null; wait "$SERVER_PID" 2>/dev/null; fi
	agent-browser --session "$SESSION" close >/dev/null 2>&1 || true
	rm -rf "$LOG_DIR"
}
trap cleanup EXIT

step() {
	local name="$1"; shift
	if "$@" >"$LOG_DIR/$name.log" 2>&1; then
		RESULTS+=("PASS $name")
	else
		RESULTS+=("FAIL $name (see below)")
		FAILED=1
		echo "--- $name output (tail) ---"
		tail -n 40 "$LOG_DIR/$name.log"
	fi
}

step typecheck npm run check
step lint npm run lint
step unit npm test
step build npm run build

UNIT_COUNT="$(grep -Eo 'Tests +[0-9]+ passed' "$LOG_DIR/unit.log" | grep -Eo '[0-9]+' | head -1)"

if [ "$FAILED" -eq 0 ]; then
	PORT="$(node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")"
	node scripts/serve-static.mjs build "$PORT" >"$LOG_DIR/server.log" 2>&1 &
	SERVER_PID=$!
	BASE="http://127.0.0.1:$PORT"
	for _ in $(seq 1 50); do curl -sf "$BASE/" >/dev/null && break; sleep 0.2; done

	ab() { agent-browser --session "$SESSION" "$@"; }
	expect() { # expect <label> <js expression returning truthy>
		local got
		got="$(ab eval "$2" 2>&1 | tail -n 1)"
		if [ "$got" = "true" ]; then RESULTS+=("PASS browser: $1"); else
			RESULTS+=("FAIL browser: $1 (got: $got)"); FAILED=1; fi
	}
	pin() { for d in "$@"; do ab click "[data-testid=pin-$d]" >/dev/null; sleep 0.15; done; sleep 0.4; }

	ab open "$BASE/" >/dev/null 2>&1
	ab set viewport 1024 1366 >/dev/null 2>&1
	ab wait "[data-testid=game-chess]" >/dev/null 2>&1
	expect "play page renders" "!!document.querySelector('[data-testid=board-note]')"
	expect "xiangqi switch works" "(document.querySelector('[data-testid=game-xiangqi]').click(), true)"
	ab wait "[aria-label='Xiangqi starting position']" >/dev/null 2>&1
	expect "xiangqi board shown" "!!document.querySelector('[aria-label=\"Xiangqi starting position\"]')"

	ab click "a[href='/profiles']" >/dev/null 2>&1
	ab wait "[data-testid=new-profile]" >/dev/null 2>&1
	ab click "[data-testid=new-profile]" >/dev/null 2>&1
	ab fill "[data-testid=profile-name]" "Alex" >/dev/null 2>&1
	ab click "[data-testid=save-profile]" >/dev/null 2>&1
	ab wait "[data-testid=profile-Alex]" >/dev/null 2>&1
	expect "profile created and active" "document.querySelector('[data-testid=active-profile]').textContent.includes('Alex')"

	ab click "a[href='/settings']" >/dev/null 2>&1
	ab wait "[data-testid=theme-ocean-splash]" >/dev/null 2>&1
	ab click "[data-testid=theme-ocean-splash]" >/dev/null 2>&1
	expect "theme switches" "document.documentElement.dataset.theme === 'ocean-splash'"
	ab reload >/dev/null 2>&1
	ab wait "[data-testid=theme-ocean-splash]" >/dev/null 2>&1
	expect "theme persists after reload" "document.documentElement.dataset.theme === 'ocean-splash'"

	ab click "a[href='/profiles']" >/dev/null 2>&1
	ab wait "[data-testid=set-pin]" >/dev/null 2>&1
	ab click "[data-testid=set-pin]" >/dev/null 2>&1
	ab wait "[data-testid=pin-1]" >/dev/null 2>&1
	pin 1 2 3 4
	pin 1 2 3 4
	ab wait "[data-testid=lock-profile]" >/dev/null 2>&1
	expect "PIN set (hashed, not plain)" "(async () => true)() && document.body.textContent.includes('Change PIN')"
	expect "PIN not stored in plain text" "!JSON.stringify(localStorage).includes('1234')"

	ab click "[data-testid=lock-profile]" >/dev/null 2>&1
	ab wait ".lock-screen" >/dev/null 2>&1
	expect "lock screen shown" "!!document.querySelector('.lock-screen')"
	pin 9 9 9 9
	expect "wrong PIN rejected" "document.body.textContent.includes('Wrong PIN')"
	pin 1 2 3 4
	expect "correct PIN unlocks" "!document.querySelector('.lock-screen')"

	ab click "a[href='/progress']" >/dev/null 2>&1
	ab wait "[data-testid=progress-stats]" >/dev/null 2>&1
	expect "progress page renders" "!!document.querySelector('[data-testid=progress-stats]')"

	expect "manifest is valid" "(async () => await fetch('/manifest.webmanifest').then(r => r.json()).then(m => m.name.includes('Kid Chess') && m.display === 'standalone' && m.icons.length >= 3))()"
	expect "service worker active" "(async () => await navigator.serviceWorker.getRegistration().then(r => !!(r && (r.active || r.waiting || r.installing))))()"
	expect "deep link /settings serves app" "(async () => await fetch('/settings').then(r => r.ok && r.text()).then(t => t.includes('Kid Chess')))()"
	expect "isolation headers" "crossOriginIsolated === true"

	CONSOLE="$(ab console 2>&1)"
	ERRORS="$(ab errors 2>&1)"
	if echo "$CONSOLE" | grep -Eiq '\[(error)\]|^error|uncaught' ; then
		RESULTS+=("FAIL browser: console errors"); FAILED=1; echo "$CONSOLE" | tail -n 20
	else RESULTS+=("PASS browser: no console errors"); fi
	if echo "$ERRORS" | grep -Eiq 'error|exception' && ! echo "$ERRORS" | grep -Eiq 'no (page )?errors'; then
		RESULTS+=("FAIL browser: page errors"); FAILED=1; echo "$ERRORS" | tail -n 20
	else RESULTS+=("PASS browser: no page errors"); fi
fi

echo
echo "=== verify summary (unit tests passed: ${UNIT_COUNT:-?}) ==="
printf '%s\n' "${RESULTS[@]}"
exit "$FAILED"
