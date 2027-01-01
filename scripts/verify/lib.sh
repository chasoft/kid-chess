# shellcheck shell=bash
# Shared helpers for scripts/verify.sh and scripts/verify/<area>.sh.
# Sourced, never run directly. Expects the repo root as the working directory.

export AGENT_BROWSER_ARGS="${AGENT_BROWSER_ARGS---no-sandbox}"

LOG_DIR="$(mktemp -d)"
SERVER_PID=""
SESSIONS=()
SESSION=""
FAILED=0
BUILT=0
BUILD_OK=0
RESULTS=()

cleanup() {
	if [ -n "$SERVER_PID" ]; then kill "$SERVER_PID" 2>/dev/null; wait "$SERVER_PID" 2>/dev/null; fi
	for s in "${SESSIONS[@]}"; do agent-browser --session "$s" close >/dev/null 2>&1 || true; done
	rm -rf "$LOG_DIR"
}

step() { # step <name> <command...> — run a check script, PASS/FAIL by exit code
	local name="$1"; shift
	if "$@" >"$LOG_DIR/$name.log" 2>&1; then
		RESULTS+=("PASS $name"); echo "PASS $name"
	else
		RESULTS+=("FAIL $name (see below)")
		FAILED=1
		echo "--- $name output (tail) ---"
		tail -n 40 "$LOG_DIR/$name.log"
		grep -E '^FAIL' "$LOG_DIR/$name.log" | head -n 20
	fi
}

build_once() { # build the production app once per verify run
	[ "$BUILT" -eq 1 ] && return
	BUILT=1
	if npm run build >"$LOG_DIR/build.log" 2>&1; then
		BUILD_OK=1; RESULTS+=("PASS build"); echo "PASS build"
	else
		RESULTS+=("FAIL build (see below)"); FAILED=1
		echo "--- build output (tail) ---"; tail -n 40 "$LOG_DIR/build.log"
	fi
}

start_server() { # serve build/ once per verify run
	[ -n "$SERVER_PID" ] && return
	local port
	port="$(node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")"
	node scripts/serve-static.mjs build "$port" >"$LOG_DIR/server.log" 2>&1 &
	SERVER_PID=$!
	BASE="http://127.0.0.1:$port"
	for _ in $(seq 1 50); do curl -sf "$BASE/" >/dev/null && break; sleep 0.2; done
	export AGENT_BROWSER_DEFAULT_TIMEOUT="${AGENT_BROWSER_DEFAULT_TIMEOUT:-5000}"
}

browser_start() { # browser_start <area> — fresh browser session, desktop viewport, chess board open
	SESSION="kidchess-verify-$1-$$"
	SESSIONS+=("$SESSION")
	start_server
	ab open "$BASE/?game=chess" >/dev/null 2>&1
	ab set viewport 1280 800 >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 1
}

browser_end() { # console and page errors collected in this area's session
	local console errors
	console="$(ab console 2>&1)"
	errors="$(ab errors 2>&1)"
	if echo "$console" | grep -Eiq '\[(error)\]|^error|uncaught' ; then
		RESULTS+=("FAIL browser: console errors"); FAILED=1; echo "$console" | tail -n 20
	else RESULTS+=("PASS browser: no console errors"); echo "PASS browser: no console errors"; fi
	if echo "$errors" | grep -Eiq 'error|exception' && ! echo "$errors" | grep -Eiq 'no (page )?errors'; then
		RESULTS+=("FAIL browser: page errors"); FAILED=1; echo "$errors" | tail -n 20
	else RESULTS+=("PASS browser: no page errors"); echo "PASS browser: no page errors"; fi
	ab close >/dev/null 2>&1 || true
}

unlock() { # unlock the profile if a reload showed the lock screen
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
}

axe_serious() {
	local ws
	ws="$(ab get cdp-url 2>&1 | tail -n 1)"
	node scripts/a11y-audit.mjs "$ws" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const v=JSON.parse(s);console.log(v.filter(x=>x.impact==='serious'||x.impact==='critical').length)})"
}

axe_pages() { # axe_pages <name>|<path> ... — 0 serious/critical axe issues per page
	local spec name path count ws
	for spec in "$@"; do
		name="${spec%%|*}"; path="${spec#*|}"
		ab open "$BASE$path" >/dev/null 2>&1
		sleep 0.5
		unlock
		count="$(axe_serious)"
		if [ "$count" = "0" ]; then RESULTS+=("PASS browser: axe $name has 0 serious/critical"); echo "PASS browser: axe $name has 0 serious/critical"; else RESULTS+=("FAIL browser: axe $name serious/critical $count"); echo "FAIL browser: axe $name serious/critical $count"; ws="$(ab get cdp-url 2>&1 | tail -n 1)"; node scripts/a11y-audit.mjs "$ws"; FAILED=1; fi
	done
}

	ab() { agent-browser --session "$SESSION" "$@"; }
	expect() { # expect <label> <js expression returning truthy>
		local got
		got="$(ab eval "$2" 2>&1 | tail -n 1)"
		if [ "$got" = "true" ]; then RESULTS+=("PASS browser: $1"); echo "PASS browser: $1"; else
			RESULTS+=("FAIL browser: $1 (got: $got)"); echo "FAIL browser: $1 (got: $got)"; FAILED=1; fi
	}
	confirm_new() {
		if [ "$(ab eval "!!document.querySelector('[data-testid=confirm-new-ok]')" 2>&1 | tail -n 1)" = "true" ]; then
			ab click "[data-testid=confirm-new-ok]" >/dev/null 2>&1
			sleep 0.3
		fi
	}
	pin() {
		for d in "$@"; do ab click "[data-testid=pin-$d]" >/dev/null; sleep 0.15; done
		# Hidden headless tabs throttle the pad's 120ms submit timer, so wait until it clears.
		for _ in $(seq 1 25); do
			filled="$(ab eval "document.querySelectorAll('.pinpad .dot.filled').length" 2>&1 | tail -n 1 | tr -d '"')"
			[ "$filled" = "0" ] && break
			sleep 0.15
		done
		sleep 0.2
	}

	square_xy() { # square_xy <square> — prints x,y of the square centre
		local js
		js="(() => { const SQ = '$1'; const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell, pad=+d.pad, files=+d.files, ranks=+d.ranks, flip=d.flipped==='true'; const xq=d.game!=='chess'; const f='abcdefghi'.indexOf(SQ[0]); const n=+SQ.slice(1); const rank=xq?n:n-1; const mirror=d.mirrored==='true'; const sf=(flip!==mirror)?files-1-f:f; const sr=flip?rank:ranks-1-rank; const x=xq?pad+sf*cell:(sf+0.5)*cell; const y=xq?pad+sr*cell:(sr+0.5)*cell; return Math.round(r.left+x)+','+Math.round(r.top+y); })()"
		ab eval "$js" 2>&1 | tail -n 1 | tr -d '"'
	}
	tap_square() { # tap_square <square> — real mouse click at the square/intersection centre
		local xy
		xy="$(square_xy "$1")"
		ab mouse move "${xy%,*}" "${xy#*,}" >/dev/null 2>&1
		ab mouse down >/dev/null 2>&1
		ab mouse up >/dev/null 2>&1
		sleep 0.4
	}
	play_move() { tap_square "$1"; tap_square "$2"; }
	drag_move() { # drag_move <from> <to> — press on the piece, drag, release on the target
		local a b
		a="$(square_xy "$1")"; b="$(square_xy "$2")"
		ab mouse move "${a%,*}" "${a#*,}" >/dev/null 2>&1
		ab mouse down >/dev/null 2>&1
		ab mouse move "$(( (${a%,*} + ${b%,*}) / 2 ))" "$(( (${a#*,} + ${b#*,}) / 2 ))" >/dev/null 2>&1
		ab mouse move "${b%,*}" "${b#*,}" >/dev/null 2>&1
		ab mouse up >/dev/null 2>&1
		sleep 0.4
	}

# Headless Chromium reports no fine pointer or hover; simulate a desktop pointer for hover checks.
simulate_desktop_hover() {
	ab eval "$(cat <<'DESKTOP_JS'
(() => {
  if (!window.originalMatchMedia) window.originalMatchMedia = window.matchMedia.bind(window);
  window.matchMedia = (query) => {
    const media = window.originalMatchMedia(query);
    if (query === '(hover: hover) and (pointer: fine)') {
      return {
        matches: true,
        media: query,
        addEventListener: (...args) => media.addEventListener(...args),
        removeEventListener: (...args) => media.removeEventListener(...args)
      };
    }
    return media;
  };
  if (!document.getElementById('desktop-hover-test')) {
    const style = document.createElement('style');
    style.id = 'desktop-hover-test';
    style.textContent = '.note-layer .note-hover { display: inline !important; }';
    document.head.appendChild(style);
  }
  return true;
})()
DESKTOP_JS
)" >/dev/null 2>&1
}

# pick_game <chess|xiangqi|jieqi|gomoku> — open the game picker (sidebar on desktop, top bar
# on iPad and phones) and choose a game tile.
pick_game() {
	ab eval "(() => { const t=[...document.querySelectorAll('[data-testid=game-picker-trigger],[data-testid=mobile-game-toggle]')].find(e => e.getClientRects().length); t?.click(); return !!t; })()" >/dev/null 2>&1
	ab wait "[data-testid=game-picker] [data-testid=game-$1]" >/dev/null 2>&1
	# Clicking while the phone picker slides up can hit a different tile.
	ab wait --fn "!document.querySelector('[data-testid=game-picker]')?.getAnimations({subtree:true}).some(a => a.playState === 'running')" >/dev/null 2>&1
	ab click "[data-testid=game-picker] [data-testid=game-$1]" >/dev/null 2>&1
}
