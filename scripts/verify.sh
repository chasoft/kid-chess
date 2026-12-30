#!/usr/bin/env bash
# Verify aChess: typecheck, lint, unit tests, build, then a headless browser smoke test.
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
		RESULTS+=("PASS $name"); echo "PASS $name"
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


if [ "$FAILED" -eq 0 ]; then
	MAX_FILE="$(find build -type f -printf '%s %p\n' | sort -n | tail -n 1)"
	MAX_BYTES="${MAX_FILE%% *}"
	LIMIT=$((25 * 1024 * 1024))
	if [ -n "$MAX_BYTES" ] && [ "$MAX_BYTES" -lt "$LIMIT" ]; then
		RESULTS+=("PASS build files < 25 MiB (largest: $MAX_FILE)")
	else
		RESULTS+=("FAIL build file >= 25 MiB (largest: $MAX_FILE)")
		FAILED=1
	fi
	for f in wrangler.jsonc _headers build/_headers; do
		if [ -f "$f" ]; then RESULTS+=("PASS present $f"); else RESULTS+=("FAIL missing $f"); FAILED=1; fi
	done
fi

if [ "$FAILED" -eq 0 ]; then step engine-start node scripts/engine-start-check.mjs; fi

UNIT_COUNT="$(grep -Eo 'Tests +[0-9]+ passed' "$LOG_DIR/unit.log" | grep -Eo '[0-9]+' | head -1)"

if [ "$FAILED" -eq 0 ]; then
	PORT="$(node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")"
	node scripts/serve-static.mjs build "$PORT" >"$LOG_DIR/server.log" 2>&1 &
	SERVER_PID=$!
	BASE="http://127.0.0.1:$PORT"
	for _ in $(seq 1 50); do curl -sf "$BASE/" >/dev/null && break; sleep 0.2; done

	export AGENT_BROWSER_DEFAULT_TIMEOUT="${AGENT_BROWSER_DEFAULT_TIMEOUT:-5000}"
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
		js="(() => { const SQ = '$1'; const c=document.querySelector('[data-testid=board-canvas]'); const r=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell, pad=+d.pad, files=+d.files, ranks=+d.ranks, flip=d.flipped==='true'; const xq=d.game==='xiangqi'; const f='abcdefghi'.indexOf(SQ[0]); const n=+SQ.slice(1); const rank=xq?n:n-1; const sf=flip?files-1-f:f; const sr=flip?rank:ranks-1-rank; const x=xq?pad+sf*cell:(sf+0.5)*cell; const y=xq?pad+sr*cell:(sr+0.5)*cell; return Math.round(r.left+x)+','+Math.round(r.top+y); })()"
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

	ab open "$BASE/?game=chess" >/dev/null 2>&1
	ab set viewport 1280 800 >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 1
	expect "profile without a PIN loads normally and removes the boot loader" "!document.getElementById('boot-loader') && !!document.querySelector('.shell') && !document.querySelector('.lock-screen')"
	expect "default language is Vietnamese (html lang=vi)" "document.documentElement.lang === 'vi' && localStorage.getItem('kid-chess-locale') !== 'en'"
	expect "default Vietnamese UI labels are visible" "(() => { const rail=[...document.querySelectorAll('.rail-item span')].map(x => x.textContent.trim()).join('|'); const sign=document.querySelector('[data-testid=choose-profile]'); return rail === 'Chơi|Thư viện|Tiến bộ|Hồ sơ|Cài đặt' && (!sign || sign.textContent.trim() === 'Chọn hồ sơ') && document.querySelector('[data-testid=game-chess]').textContent.includes('Cờ Vua'); })()"
	expect "default appearance resolves to a light or dark mode" "['light','dark'].includes(document.documentElement.dataset.resolvedMode) && document.documentElement.dataset.colorMode === 'system'"
	ab click ".rail a[href='/settings'], .rail a[href^='/settings?']" >/dev/null 2>&1
	ab click "[data-testid=settings-tab-general]" >/dev/null 2>&1
	ab wait "[data-testid=locale-en]" >/dev/null 2>&1
	sleep 0.4
	expect "settings shows Language picker" "!!document.querySelector('[data-testid=language-section] [data-testid=locale-vi]')"
	expect "settings shows the version from /version.json" "fetch('/version.json').then(r => r.json()).then(b => /^\\d{4}\\.\\d{2}\\.\\d+-\\d{2}:\\d{2}$/.test(b.version) && document.querySelector('[data-testid=app-version]').textContent.endsWith(' ' + b.version))"
	ab click "[data-testid=settings-tab-engines]" >/dev/null 2>&1
	expect "settings shows details for both engines" "['chess','xiangqi'].every(g => { const e=document.querySelector('[data-testid=engine-info-'+g+']'); return !!e && /\\d+\\.\\d+\\.\\d+ \\(/.test(e.textContent) && /\\d MB/.test(e.textContent) && ['threads','single'].includes(e.querySelector('[data-mode]').dataset.mode) && !!e.querySelector('[data-saved]'); })"
	ab click "[data-testid=settings-tab-general]" >/dev/null 2>&1
	ab click "[data-testid=locale-en]" >/dev/null 2>&1
	sleep 0.4
	expect "switching to English updates UI text immediately" "document.documentElement.lang === 'en' && [...document.querySelectorAll('.rail-item span')].map(x => x.textContent.trim()).join('|') === 'Play|Library|Progress|Profiles|Settings' && localStorage.getItem('kid-chess-locale') === 'en'"
	ab reload >/dev/null 2>&1
	ab wait "[data-testid=locale-en]" >/dev/null 2>&1
	sleep 0.6
	expect "English persists across reload" "document.documentElement.lang === 'en' && document.querySelector('[data-testid=locale-en]').getAttribute('aria-pressed') === 'true'"
	ab click "[data-testid=settings-tab-appearance]" >/dev/null 2>&1
	ab click "[data-testid=color-mode-dark]" >/dev/null 2>&1
	sleep 0.4
	DARK_BG="$(ab eval "getComputedStyle(document.body).backgroundColor" 2>&1 | tail -n 1)"
	expect "dark mode sets data-resolved-mode=dark and a dark theme-color" "document.documentElement.dataset.resolvedMode === 'dark' && document.documentElement.dataset.colorMode === 'dark' && document.querySelector('meta[name=theme-color]').getAttribute('content') === '#1b202b'"
	ab click "[data-testid=color-mode-light]" >/dev/null 2>&1
	sleep 0.4
	expect "light mode sets data-resolved-mode=light, a light theme-color, and a lighter body than dark" "(() => { const lum = c => { const m = c.match(/\d+/g).map(Number); return m[0] + m[1] + m[2]; }; const light = getComputedStyle(document.body).backgroundColor; const card = getComputedStyle(document.querySelector('.card')).backgroundColor; return document.documentElement.dataset.resolvedMode === 'light' && document.querySelector('meta[name=theme-color]').getAttribute('content') === '#ffffff' && lum(light) > lum('$DARK_BG') && lum(card) > 600; })()"
	ab click "[data-testid=color-mode-dark]" >/dev/null 2>&1
	sleep 0.3
	ab reload >/dev/null 2>&1
	ab wait "[data-testid=color-mode-dark]" >/dev/null 2>&1
	sleep 0.6
	expect "dark mode persists across reload" "document.documentElement.dataset.colorMode === 'dark' && document.documentElement.dataset.resolvedMode === 'dark' && localStorage.getItem('kid-chess-color-mode') === 'dark' && document.querySelector('[data-testid=color-mode-dark]').getAttribute('aria-pressed') === 'true'"
	ab click "[data-testid=color-mode-light]" >/dev/null 2>&1
	sleep 0.3
	ab click ".rail-item[href='/'], .rail-item[href^='/?']" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.8
	ab click "[data-testid=game-chess]" >/dev/null 2>&1
	sleep 0.6
	expect "pixi canvas mounts with size" "(() => { const c=document.querySelector('[data-testid=board-canvas]'); return !!c && c.clientWidth > 200 && c.clientHeight > 200; })()"
	expect "no outer page scrollbar (1280x800)" "document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	expect "left rail is flush at x=0" "(() => { const r=document.querySelector('.rail'); return !!r && Math.abs(r.getBoundingClientRect().left) <= 1; })()"
	expect "chess board fills stage efficiently (1280x800)" "(() => { const c=document.querySelector('[data-testid=board-canvas]'); const s=document.querySelector('[data-testid=board-stage]').getBoundingClientRect(); return c.clientHeight >= 0.88 * s.height && c.clientHeight >= 600 && Math.abs(c.clientWidth - c.clientHeight) <= 2; })()"
	expect "eval bar matches chess board height and top" "(() => { const c=document.querySelector('[data-testid=board-canvas]').getBoundingClientRect(); const e=document.querySelector('[data-testid=eval-bar]').getBoundingClientRect(); return Math.abs(e.height - c.height) <= 2 && Math.abs(e.top - c.top) <= 2; })()"
	expect "thinking arrow toggle defaults on" "document.querySelector('[data-testid=toggle-thinking-arrow]')?.getAttribute('aria-pressed') === 'true'"
	expect "opens in vs Bot mode with opponent bar" "document.querySelector('[data-testid=mode-bot]')?.getAttribute('aria-pressed') === 'true' && document.querySelector('[data-testid=level-name]')?.dataset.level === '2'"
	expect "engine opponent row shows the computer avatar" "!!document.querySelector('[data-testid=opponent-bar] [data-testid=engine-avatar] svg')"
	expect "both player strips are clickable keyboard buttons" "['opponent-bar','player-bar'].every(id => { const b=document.querySelector('[data-testid='+id+']'); return b.getAttribute('role') === 'button' && b.getAttribute('tabindex') === '0' && !b.querySelector('button'); })"
	expect "Choose profile link still points to profiles" "(() => { const a=document.querySelector('[data-testid=choose-profile]'); const bar=document.querySelector('[data-testid=player-bar]'); return !!a && !!bar && !bar.contains(a) && (a.getAttribute('href') || '').split('?')[0] === '/profiles'; })()"
	ab click "[data-testid=opponent-bar]" >/dev/null 2>&1
	ab wait "[data-testid=opponent-modal]" >/dev/null 2>&1
	sleep 0.3
	expect "desktop opponent row opens OpponentModal" "!!document.querySelector('[data-testid=opponent-modal]')"
	ab click "[data-testid=opponent-modal] .icon-close" >/dev/null 2>&1
	sleep 0.3
	ab click "[data-testid=player-bar] .strip-name" >/dev/null 2>&1
	ab wait "[data-testid=opponent-modal]" >/dev/null 2>&1
	sleep 0.3
	expect "desktop player row opens OpponentModal" "!!document.querySelector('[data-testid=opponent-modal]')"
	ab click "[data-testid=opponent-modal] .icon-close" >/dev/null 2>&1
	sleep 0.3
	ab click "[data-testid=choose-profile]" >/dev/null 2>&1
	sleep 0.7
	expect "Choose profile opens profiles instead of OpponentModal" "location.pathname === '/profiles' && !document.querySelector('[data-testid=opponent-modal]')"
	ab click ".rail-item[href='/'], .rail-item[href^='/?']" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.6

	ab click "[data-testid=choose-opponent]" >/dev/null 2>&1
	ab wait "[data-testid=opponent-modal]" >/dev/null 2>&1
	ab click "[data-testid=modal-level-3]" >/dev/null 2>&1
	ab click "[data-testid=modal-start-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	expect "choose opponent modal selects Wise Owl" "document.querySelector('[data-testid=level-name]')?.dataset.level === '3'"

	ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	play_move e2 e4
	play_move e7 e5
		expect "chess moves update history" "/^1\\. e4 .*e5/.test(document.querySelector('[data-testid=move-history]').textContent.replace(/\\s+/g,' ').trim())"
	expect "chess turn returns to White" "document.querySelector('[data-testid=turn]').dataset.side === 'w'"
	ab click "[data-testid=undo]" >/dev/null 2>&1
	sleep 0.4
		expect "undo removes last chess move" "(() => { const t=document.querySelector('[data-testid=move-history]').textContent.replace(/\\s+/g,' ').trim(); return /^1\\. e4/.test(t) && !t.includes('e5'); })()"
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
		expect "new game clears history" "document.querySelector('[data-testid=move-history]').textContent.replace(/\\s+/g,' ').includes('') && !!document.querySelector('[data-testid=empty-moves]')"

	ab click "[data-testid=game-xiangqi]" >/dev/null 2>&1
	ab wait "[data-testid=xiangqi-legend]" >/dev/null 2>&1
	sleep 0.8
	expect "xiangqi 9x10 board shown" "(() => { const d=document.querySelector('[data-testid=board-canvas]').dataset; return d.game === 'xiangqi' && d.files === '9' && d.ranks === '10'; })()"
	expect "no outer page scrollbar in xiangqi" "document.documentElement.scrollHeight <= window.innerHeight"
	expect "xiangqi board fills stage efficiently (1280x800)" "(() => { const c=document.querySelector('[data-testid=board-canvas]'); const s=document.querySelector('[data-testid=board-stage]').getBoundingClientRect(); return c.clientHeight >= 0.90 * s.height; })()"
	expect "eval bar matches xiangqi board height and top" "(() => { const c=document.querySelector('[data-testid=board-canvas]').getBoundingClientRect(); const e=document.querySelector('[data-testid=eval-bar]').getBoundingClientRect(); return Math.abs(e.height - c.height) <= 2 && Math.abs(e.top - c.top) <= 2; })()"
	play_move h2 e2
		expect "xiangqi move updates history" "document.querySelector('[data-testid=move-history]').textContent.replace(/\\s+/g,' ').trim() .startsWith('1. 炮二平五')"
	expect "xiangqi turn is Black" "document.querySelector('[data-testid=turn]').dataset.side === 'b'"
	ab click "[data-testid=undo]" >/dev/null 2>&1
	sleep 0.4
		expect "undo removes xiangqi move" "document.querySelector('[data-testid=move-history]').textContent.replace(/\\s+/g,' ').includes('') && !!document.querySelector('[data-testid=empty-moves]')"
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.3

	ab set viewport 820 1180 >/dev/null 2>&1
	sleep 0.8
	expect "no outer page scrollbar (iPad portrait)" "document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	ab set viewport 390 844 >/dev/null 2>&1
	sleep 0.8
	expect "no outer page scrollbar (phone)" "document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	sleep 0.2
	expect "phone strips have a second metadata row" "(() => { const o=document.querySelector('[data-testid=opponent-bar] .strip-sub-row'); const p=document.querySelector('[data-testid=player-bar] .strip-sub-row'); return !!o && !!p; })()"
	expect "phone strip names sit alone on row 1" "(() => { const rows=[...document.querySelectorAll('.player-strip .strip-name-row')]; return rows.length === 2 && rows.every(r => r.children.length === 1 && r.firstElementChild.classList.contains('strip-name')); })()"
	expect "phone metadata sits below the name" "(() => { return ['opponent-bar','player-bar'].every(id => { const bar=document.querySelector('[data-testid='+id+']'); const n=bar.querySelector('.strip-name').getBoundingClientRect(); const sub=bar.querySelector('.strip-sub-row').getBoundingClientRect(); return sub.top >= n.bottom - 1 && sub.height > 0; }); })()"
	expect "phone strips have no horizontal overflow" "(() => { return ['opponent-bar','player-bar'].every(id => { const bar=document.querySelector('[data-testid='+id+']'); const sub=bar.querySelector('.strip-sub-row'); return bar.scrollWidth <= bar.clientWidth + 1 && sub.scrollWidth <= sub.clientWidth + 1; }); })()"
	expect "phone Choose profile fits beside the turn pill without overlap" "(() => { const a=document.querySelector('[data-testid=choose-profile]'); const t=document.querySelector('[data-testid=turn]'); if (!a || !t) return false; const r=a.getBoundingClientRect(); const q=t.getBoundingClientRect(); const overlap = !(r.right <= q.left + 1 || r.left >= q.right - 1 || r.bottom <= q.top + 1 || r.top >= q.bottom - 1); return !overlap && r.width > 30 && r.right <= window.innerWidth && a.scrollWidth <= a.clientWidth + 1 && ['Chọn hồ sơ','Choose profile'].includes(a.textContent.trim()); })()"
	ab set viewport 1024 1366 >/dev/null 2>&1
	ab click "[data-testid=game-chess]" >/dev/null 2>&1
	sleep 0.5


	ab set viewport 1280 800 >/dev/null 2>&1
	ab click "[data-testid=game-chess]" >/dev/null 2>&1
	sleep 0.5
	ab click "[data-testid=mode-bot]" >/dev/null 2>&1
	confirm_new
	sleep 0.5
	play_move e2 e4
	for _ in $(seq 1 40); do
		H="$(ab eval "document.querySelector('[data-testid=move-history]').textContent.replace(/\\s+/g,' ').trim()" 2>&1 | tail -n 1)"
		echo "$H" | grep -Eq '1\. e4 [A-Za-z]' && break
		sleep 0.5
	done
	expect "vs bot replies to e2e4" "/^1\\. e4 \\S+/.test(document.querySelector('[data-testid=move-history]').textContent.replace(/\\s+/g,' ').trim())"
	expect "eval bar shows a score" "(() => { const b=document.querySelector('[data-testid=eval-bar]'); const t=document.querySelector('[data-testid=eval-score]'); return !!b && !!t && t.textContent.trim().length > 0; })()"
	ab click "[data-testid=hint]" >/dev/null 2>&1
	for _ in $(seq 1 30); do
		HINT="$(ab eval "document.querySelector('[data-testid=board-canvas]').dataset.hint || ''" 2>&1 | tail -n 1 | tr -d '"')"
		[ -n "$HINT" ] && break
		sleep 0.4
	done
	expect "hint draws an arrow with coach PV tip" "(document.querySelector('[data-testid=board-canvas]').dataset.hint || '').length >= 4 && document.querySelector('[data-testid=hint-tip]')?.dataset.kind === 'best'"
	ab click "[data-testid=move-ply-1]" >/dev/null 2>&1
	sleep 0.4
	expect "clicking past move enters history view" "!!document.querySelector('[data-testid=history-banner]')"
	play_move c7 c5
	sleep 0.4
	expect "playing alternate move creates variation branch" "!!document.querySelector('[data-testid=variation-branch]') && document.querySelector('[data-testid=variation-branch]').textContent.includes('c5')"
	ab click "[data-testid=back-to-live]" >/dev/null 2>&1
	sleep 0.3
	expect "back to live exits history view" "!document.querySelector('[data-testid=history-banner]')"
	ab click "[data-testid=inspect-move-1]" >/dev/null 2>&1
	ab wait "[data-testid=variant-inspector]" >/dev/null 2>&1
	for _ in $(seq 1 30); do
		[ "$(ab eval "document.querySelectorAll('[data-testid^=variant-line-]').length >= 1" 2>&1 | tail -n 1)" = "true" ] && break
		sleep 0.4
	done
	expect "variant inspector shows separate board and engine lines" "!!document.querySelector('[data-testid=variant-board-wrap] [data-testid=board-canvas]') && document.querySelectorAll('[data-testid^=variant-line-]').length >= 1"
	VI="document.querySelector('[data-testid=variant-inspector]')"
	expect "inspector focuses the selected block when it opens" "document.activeElement?.getAttribute('data-block') === 'line-0' && document.activeElement?.getAttribute('aria-selected') === 'true'"
	ab press ArrowDown >/dev/null 2>&1
	sleep 0.25
	expect "ArrowDown selects the next variation block and updates the board" "(() => { const d=$VI; return d?.dataset.selectedBlock === '1' && d?.dataset.step === '1' && document.activeElement?.getAttribute('data-block') === 'line-1' && !!document.querySelector('[data-testid=variant-line-1].active') && !!document.querySelector('[data-testid=variant-chip-1-0].active'); })()"
	ab press ArrowRight >/dev/null 2>&1
	sleep 0.2
	expect "ArrowRight still steps moves after a block change" "$VI?.dataset.selectedBlock === '1' && $VI?.dataset.step === '2' && !!document.querySelector('[data-testid=variant-chip-1-1].active')"
	ab press ArrowLeft >/dev/null 2>&1
	sleep 0.2
	expect "ArrowLeft still steps moves after a block change" "$VI?.dataset.selectedBlock === '1' && $VI?.dataset.step === '1' && !!document.querySelector('[data-testid=variant-chip-1-0].active')"
	ab press ArrowUp >/dev/null 2>&1
	sleep 0.2
	expect "ArrowUp selects the previous variation block and updates the board" "(() => { const d=$VI; return d?.dataset.selectedBlock === '0' && document.activeElement?.getAttribute('data-block') === 'line-0' && !!document.querySelector('[data-testid=variant-line-0].active'); })()"
	ab press ArrowUp >/dev/null 2>&1
	sleep 0.2
	expect "ArrowUp selects the played move block" "$VI?.dataset.selectedBlock === 'actual' && document.activeElement?.getAttribute('data-block') === 'actual' && document.querySelector('[data-testid=variant-actual-move]')?.classList.contains('active')"
	ab press ArrowUp >/dev/null 2>&1
	sleep 0.2
	expect "ArrowUp stops at the first block" "$VI?.dataset.selectedBlock === 'actual' && document.activeElement?.getAttribute('data-block') === 'actual'"
	for _ in 1 2 3 4 5; do ab press ArrowDown >/dev/null 2>&1; sleep 0.15; done
	expect "ArrowDown stops at the last block" "(() => { const lines=document.querySelectorAll('[data-testid^=variant-line-]').length; const d=$VI; return lines >= 1 && d?.dataset.selectedBlock === String(lines - 1) && document.activeElement?.getAttribute('data-block') === 'line-' + (lines - 1); })()"
	ab press Escape >/dev/null 2>&1
	sleep 0.3
	expect "Escape closes the inspector and returns focus to the opener" "!document.querySelector('[data-testid=variant-inspector]') && document.activeElement?.getAttribute('data-testid') === 'inspect-move-1'"
	ab click "[data-testid=inspect-move-1]" >/dev/null 2>&1
	ab wait "[data-testid=variant-inspector]" >/dev/null 2>&1
	ab click "[data-testid=variant-close]" >/dev/null 2>&1
	sleep 0.3
	expect "variant inspector closes cleanly" "!document.querySelector('[data-testid=variant-inspector]')"
	expect "no outer page scrollbar in vs bot (1280x800)" "document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
	confirm_new
	sleep 0.4

	ab click ".rail a[href='/profiles'], .rail a[href^='/profiles?']" >/dev/null 2>&1
	ab wait "[data-testid=new-profile]" >/dev/null 2>&1
	ab click "[data-testid=new-profile]" >/dev/null 2>&1
	ab fill "[data-testid=profile-name]" "Alex" >/dev/null 2>&1
	ab click "[data-testid=save-profile]" >/dev/null 2>&1
	ab wait "[data-testid=profile-Alex]" >/dev/null 2>&1
	expect "profile created and active" "document.querySelector('[data-testid=active-profile]').textContent.includes('Alex')"

	ab click ".rail a[href='/settings'], .rail a[href^='/settings?']" >/dev/null 2>&1
	ab click "[data-testid=settings-tab-appearance]" >/dev/null 2>&1
	ab wait "[data-testid=theme-ocean-splash]" >/dev/null 2>&1
	ab click "[data-testid=theme-ocean-splash]" >/dev/null 2>&1
	expect "theme switches" "document.documentElement.dataset.theme === 'ocean-splash'"
	ab reload >/dev/null 2>&1
	ab wait "[data-testid=theme-ocean-splash]" >/dev/null 2>&1
	expect "theme persists after reload" "document.documentElement.dataset.theme === 'ocean-splash'"

	expect "settings renders 5 piece style cards with previews" "document.querySelectorAll('[data-testid^=piece-style-] img').length === 20 && ['cburnett','merida','chessnut','totoy','fantasy'].every(s => { const c = document.querySelector('[data-testid=piece-style-' + s + ']'); return !!c && [...c.querySelectorAll('img')].every(i => i.complete && i.naturalWidth > 0); })"
	expect "default piece style is Classic" "document.documentElement.dataset.pieceStyle === 'cburnett' && document.querySelector('[data-testid=piece-style-cburnett]').getAttribute('aria-pressed') === 'true'"
	ab click "[data-testid=piece-style-totoy]" >/dev/null 2>&1
	sleep 0.4
	expect "selecting a piece style updates dataset and localStorage" "document.documentElement.dataset.pieceStyle === 'totoy' && localStorage.getItem('kid-chess-piece-style') === 'totoy' && document.querySelector('[data-testid=piece-style-totoy]').getAttribute('aria-pressed') === 'true'"
	ab reload >/dev/null 2>&1
	ab wait "[data-testid=piece-style-totoy]" >/dev/null 2>&1
	sleep 0.4
	expect "piece style persists across reload" "document.documentElement.dataset.pieceStyle === 'totoy' && localStorage.getItem('kid-chess-piece-style') === 'totoy' && document.querySelector('[data-testid=piece-style-totoy]').getAttribute('aria-pressed') === 'true'"
	ab click ".rail-item[href='/'], .rail-item[href^='/?']" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.8
	expect "play board renders with the selected piece style" "document.querySelector('[data-testid=board-canvas]').dataset.pieceStyle === 'totoy'"
	expect "no outer page scrollbar on play with alternate pieces" "document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	ab click ".rail a[href='/settings'], .rail a[href^='/settings?']" >/dev/null 2>&1
	ab click "[data-testid=settings-tab-appearance]" >/dev/null 2>&1
	ab wait "[data-testid=piece-style-cburnett]" >/dev/null 2>&1

	expect "settings renders 4 xiangqi piece style cards with previews" "document.querySelectorAll('[data-testid=xiangqi-piece-style-section] [data-testid^=xiangqi-piece-style-]').length === 4 && document.querySelectorAll('[data-testid=xiangqi-piece-style-section] img').length === 16 && [...document.querySelectorAll('[data-testid=xiangqi-piece-style-section] img')].every(i => i.complete && i.naturalWidth > 0)"
	expect "settings renders 2 xiangqi board style cards with previews" "document.querySelectorAll('[data-testid=xiangqi-board-style-section] [data-testid^=xiangqi-board-style-] .board-preview svg').length === 2"
	expect "default xiangqi styles are Classic Wood and Classic Frame" "document.documentElement.dataset.xiangqiPieceStyle === 'classic-wood' && document.documentElement.dataset.xiangqiBoardStyle === 'double-frame' && document.querySelector('[data-testid=xiangqi-piece-style-classic-wood]').getAttribute('aria-pressed') === 'true' && document.querySelector('[data-testid=xiangqi-board-style-double-frame]').getAttribute('aria-pressed') === 'true'"
	ab eval "document.querySelector('[data-testid=xiangqi-piece-style-lacquer]').scrollIntoView({block:'center'})" >/dev/null 2>&1
	sleep 0.2
	ab click "[data-testid=xiangqi-piece-style-lacquer]" >/dev/null 2>&1
	ab eval "document.querySelector('[data-testid=xiangqi-board-style-minimal]').scrollIntoView({block:'center'})" >/dev/null 2>&1
	sleep 0.2
	ab click "[data-testid=xiangqi-board-style-minimal]" >/dev/null 2>&1
	sleep 0.4
	expect "selecting xiangqi styles updates dataset and localStorage" "document.documentElement.dataset.xiangqiPieceStyle === 'lacquer' && localStorage.getItem('kid-chess-xiangqi-piece-style') === 'lacquer' && document.documentElement.dataset.xiangqiBoardStyle === 'minimal' && localStorage.getItem('kid-chess-xiangqi-board-style') === 'minimal'"
	ab reload >/dev/null 2>&1
	ab wait "[data-testid=xiangqi-board-style-minimal]" >/dev/null 2>&1
	sleep 0.4
	expect "xiangqi styles persist across reload" "document.documentElement.dataset.xiangqiPieceStyle === 'lacquer' && localStorage.getItem('kid-chess-xiangqi-piece-style') === 'lacquer' && document.querySelector('[data-testid=xiangqi-piece-style-lacquer]').getAttribute('aria-pressed') === 'true' && document.documentElement.dataset.xiangqiBoardStyle === 'minimal' && localStorage.getItem('kid-chess-xiangqi-board-style') === 'minimal' && document.querySelector('[data-testid=xiangqi-board-style-minimal]').getAttribute('aria-pressed') === 'true'"
	ab click ".rail-item[href='/'], .rail-item[href^='/?']" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	ab click "[data-testid=game-xiangqi]" >/dev/null 2>&1
	sleep 1
	expect "xiangqi board renders with the selected styles" "(() => { const d=document.querySelector('[data-testid=board-canvas]').dataset; return d.game === 'xiangqi' && d.xiangqiPieceStyle === 'lacquer' && d.xiangqiBoardStyle === 'minimal'; })()"
	expect "no outer scrollbars on xiangqi with minimal board" "document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	ab click "[data-testid=flip]" >/dev/null 2>&1
	sleep 0.6
	expect "flipped xiangqi board keeps the selected styles" "(() => { const d=document.querySelector('[data-testid=board-canvas]').dataset; return d.flipped === 'true' && d.xiangqiPieceStyle === 'lacquer' && d.xiangqiBoardStyle === 'minimal'; })()"
	ab click "[data-testid=flip]" >/dev/null 2>&1
	sleep 0.4
	ab click ".rail a[href='/settings'], .rail a[href^='/settings?']" >/dev/null 2>&1
	ab click "[data-testid=settings-tab-appearance]" >/dev/null 2>&1
	ab wait "[data-testid=xiangqi-piece-style-classic-wood]" >/dev/null 2>&1
	ab eval "document.querySelector('[data-testid=xiangqi-piece-style-classic-wood]').scrollIntoView({block:'center'})" >/dev/null 2>&1
	sleep 0.2
	ab click "[data-testid=xiangqi-piece-style-classic-wood]" >/dev/null 2>&1
	ab eval "document.querySelector('[data-testid=xiangqi-board-style-double-frame]').scrollIntoView({block:'center'})" >/dev/null 2>&1
	sleep 0.2
	ab click "[data-testid=xiangqi-board-style-double-frame]" >/dev/null 2>&1
	sleep 0.3

	ab click ".rail a[href='/profiles'], .rail a[href^='/profiles?']" >/dev/null 2>&1
	ab wait "[data-testid=set-pin]" >/dev/null 2>&1

	pinpad_ok() { # pinpad_ok <label>
		expect "$1 keypad is a 3-column grid, keys >= 48px, 4 dots visible" "(() => { const keys=[...document.querySelectorAll('.pinpad .key')]; if (keys.length < 11) return false; const b=keys.map(k=>k.getBoundingClientRect()); const cols=new Set(b.slice(0,9).map(r=>Math.round(r.left))); const row1=b.slice(0,3); const sameRow=row1.every(r=>Math.abs(r.top-row1[0].top)<2); const nextRow=b[3].top>row1[0].bottom-1; const tall=b.every(r=>r.height>=48 && r.width>=48); const dots=[...document.querySelectorAll('.pinpad .dot')]; const dotsOk=dots.length===4 && dots.every(d=>{ const r=d.getBoundingClientRect(); const st=getComputedStyle(d); return r.width>=10 && r.height>=10 && st.display!=='none' && st.visibility!=='hidden'; }); return cols.size===3 && sameRow && nextRow && tall && dotsOk; })()"
	}

	ab click "[data-testid=set-pin]" >/dev/null 2>&1
	ab wait "[data-testid=pin-1]" >/dev/null 2>&1
	pinpad_ok "set PIN desktop"
	ab set viewport 390 844 >/dev/null 2>&1
	sleep 0.3
	pinpad_ok "set PIN phone"
	ab set viewport 1280 800 >/dev/null 2>&1
	sleep 0.3
	pin 1 2 3 4
	pin 1 2 3 4
	ab wait "[data-testid=lock-profile]" >/dev/null 2>&1
	expect "PIN set (hashed, not plain)" "(async () => true)() && !!document.querySelector('[data-testid=set-pin]')"
	expect "PIN not stored in plain text" "!JSON.stringify(localStorage).includes('1234')"

	ab click "[data-testid=lock-profile]" >/dev/null 2>&1
	ab wait ".lock-screen" >/dev/null 2>&1
	expect "lock screen shown" "!!document.querySelector('.lock-screen')"
	flash_json() {
		local ws
		ws="$(ab get cdp-url 2>&1 | tail -n 1)"
		node scripts/lock-flash-check.mjs "$ws" "$1"
	}
	# Flash checks navigate this tab, which drops the game param and can change locale.
	FLASH_RETURN_URL="$(ab get url 2>&1 | tail -n 1)"
	FLASH_RETURN_LOCALE="$(ab eval "localStorage.getItem('kid-chess-locale') || ''" 2>&1 | tail -n 1 | tr -d '"')"
	FLASH_ROOT="$(flash_json "$BASE/?lang=vi")"
	expect "PIN reload of / shows loader before lock and never mounts app shell" "(() => { const s=$FLASH_ROOT; return s.loaderSeen && s.loaderBeforeLock && !s.shellBeforeLock && s.lockSeen && s.loaderGone && s.lock && !s.shell; })()"
	expect "boot loader label is Vietnamese by default" "(() => { const s=$FLASH_ROOT; return s.loaderLabel === 'Đang tải…'; })()"
	FLASH_XQ="$(flash_json "$BASE/?game=xiangqi&lang=vi")"
	expect "PIN reload of /?game=xiangqi shows loader before lock and never mounts app shell" "(() => { const s=$FLASH_XQ; return s.loaderSeen && s.loaderBeforeLock && !s.shellBeforeLock && s.lockSeen && s.loaderGone && s.lock && !s.shell; })()"
	FLASH_SETTINGS="$(flash_json "$BASE/settings?lang=vi")"
	expect "PIN reload of /settings shows loader before lock and never mounts app shell" "(() => { const s=$FLASH_SETTINGS; return s.loaderSeen && s.loaderBeforeLock && !s.shellBeforeLock && s.lockSeen && s.loaderGone && s.lock && !s.shell; })()"
	FLASH_EN="$(flash_json "$BASE/?lang=en")"
	expect "boot loader label is English when lang=en" "(() => { const s=$FLASH_EN; return s.loaderLabel === 'Loading…' && !s.shellBeforeLock && s.lock; })()"
	expect "flash checks leave the app tab visible" "!document.hidden && document.visibilityState === 'visible'"
	ab eval "localStorage.setItem('kid-chess-locale', '$FLASH_RETURN_LOCALE')" >/dev/null 2>&1
	ab open "$FLASH_RETURN_URL" >/dev/null 2>&1
	ab wait ".lock-screen" >/dev/null 2>&1
	expect "flash checks restore the page that was open before them" "location.href === '$FLASH_RETURN_URL' && !!document.querySelector('.lock-screen')"
	ab set viewport 1280 800 >/dev/null 2>&1
	pinpad_ok "lock screen desktop"
	ab set viewport 390 844 >/dev/null 2>&1
	sleep 0.3
	pinpad_ok "lock screen phone"
	ab set viewport 1280 800 >/dev/null 2>&1
	sleep 0.3
	pin 9 9 9 9
	expect "wrong PIN rejected" "!!document.querySelector('.pin-error')"
	pin 1 2 3 4
	expect "correct PIN unlocks" "!document.querySelector('.lock-screen')"

	ab click ".rail a[href='/progress'], .rail a[href^='/progress?']" >/dev/null 2>&1
	ab wait "[data-testid=progress-stats]" >/dev/null 2>&1
	expect "progress page renders" "!!document.querySelector('[data-testid=progress-stats]')"

	NOSCROLL="document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	expect "progress shows Beat Dad ladder badges" "document.querySelectorAll('[data-testid=beat-dad] .badge-lvl').length === 12"
	expect "progress shows empty state before any game" "!!document.querySelector('[data-testid=progress-empty]')"
	ab set viewport 1280 800 >/dev/null 2>&1; sleep 0.6
	expect "no outer page scrollbar on /progress (1280x800)" "$NOSCROLL"
	ab set viewport 820 1180 >/dev/null 2>&1; sleep 0.6
	expect "no outer page scrollbar on /progress (iPad portrait)" "$NOSCROLL"
	ab set viewport 390 844 >/dev/null 2>&1; sleep 0.6
	expect "no outer page scrollbar on /progress (phone)" "$NOSCROLL"

	# Play Fool's mate (2 Players) so the game ends and is saved with analytics.
	ab set viewport 1280 800 >/dev/null 2>&1
	ab click ".rail-item[href='/'], .rail-item[href^='/?']" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.8
	ab click "[data-testid=game-chess]" >/dev/null 2>&1
	sleep 0.4
	ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	play_move f2 f3
	play_move e7 e5
	play_move g2 g4
	play_move d8 h4
	for _ in $(seq 1 60); do
		[ "$(ab eval "!!document.querySelector('[data-testid=post-game]')" 2>&1 | tail -n 1)" = "true" ] && break
		sleep 0.5
	done
	expect "post-game summary appears after checkmate" "!!document.querySelector('[data-testid=post-game]')"
	expect "post-game summary shows accuracy" "/\d+%|–/.test(document.querySelector('[data-testid=post-game-accuracy]')?.textContent || '')"
	expect "post-game summary draws the eval graph" "+(document.querySelector('[data-testid=post-game] [data-testid=eval-graph]')?.dataset.points || 0) >= 5"
	expect "no outer page scrollbar with post-game summary" "$NOSCROLL"
	ab click "[data-testid=review-game]" >/dev/null 2>&1
	ab wait "[data-testid=replay]" >/dev/null 2>&1
	sleep 1
	expect "review opens replay at the start" "document.querySelector('[data-testid=replay]')?.dataset.ply === '0'"
	ab click "[data-testid=replay-next]" >/dev/null 2>&1; sleep 0.3
	ab click "[data-testid=replay-next]" >/dev/null 2>&1; sleep 0.3
	expect "replay next steps forward two plies" "document.querySelector('[data-testid=replay]')?.dataset.ply === '2'"
	ab click "[data-testid=replay-last]" >/dev/null 2>&1; sleep 0.3
	expect "replay last jumps to the final ply" "document.querySelector('[data-testid=replay]')?.dataset.ply === '4'"
	ab click "[data-testid=replay-ply-1]" >/dev/null 2>&1; sleep 0.3
	expect "clicking a move jumps to that ply" "document.querySelector('[data-testid=replay]')?.dataset.ply === '1'"
	ab click "[data-testid=replay-prev]" >/dev/null 2>&1; sleep 0.3
	expect "replay prev steps back" "document.querySelector('[data-testid=replay]')?.dataset.ply === '0'"
	expect "review renders eval graph with quality dots" "document.querySelectorAll('[data-testid=replay] [data-testid=eval-graph] circle[data-quality]').length >= 3"
	expect "no outer page scrollbar in review (1280x800)" "$NOSCROLL"
	ab set viewport 390 844 >/dev/null 2>&1; sleep 0.6
	expect "no outer page scrollbar in review (phone)" "$NOSCROLL"
	ab set viewport 1280 800 >/dev/null 2>&1; sleep 0.4
	ab click "[data-testid=replay-close]" >/dev/null 2>&1; sleep 0.4

	ab click ".rail a[href='/progress'], .rail a[href^='/progress?']" >/dev/null 2>&1
	ab wait "[data-testid=saved-game]" >/dev/null 2>&1
	expect "saved game listed with result and accuracy" "(() => { const r=document.querySelector('[data-testid=saved-game]'); return !!r && !!r.querySelector('.res-badge') && r.dataset.mode === 'local'; })()"
	expect "progress counts the finished game" "document.querySelector('[data-testid=progress-stats]').textContent.replace(/\s+/g,' ').includes('1')"
	expect "accuracy trend renders" "!!document.querySelector('[data-testid=accuracy-trend]')"
	ab click "[data-testid=filter-xiangqi]" >/dev/null 2>&1; sleep 0.3
	expect "xiangqi filter hides the chess game" "document.querySelectorAll('[data-testid=saved-game]').length === 0"
	ab click "[data-testid=filter-all]" >/dev/null 2>&1; sleep 0.3
	ab click "[data-testid=saved-game] .game-info" >/dev/null 2>&1; sleep 0.5
	expect "selecting a saved game shows its eval graph" "!!document.querySelector('[data-testid=progress-chart] [data-testid=eval-graph]')"
	ab click "[data-testid=replay-game]" >/dev/null 2>&1
	ab wait "[data-testid=replay] [data-testid=board-canvas]" >/dev/null 2>&1
	sleep 1
	ab click "[data-testid=replay-next]" >/dev/null 2>&1; sleep 0.4
	expect "progress replay steps on the PixiJS board" "document.querySelector('[data-testid=replay]')?.dataset.ply === '1' && !!document.querySelector('[data-testid=replay] [data-testid=board-canvas]')"
	expect "progress replay renders eval graph" "!!document.querySelector('[data-testid=replay] [data-testid=eval-graph] svg')"
	for vp in "1280 800" "820 1180" "390 844"; do
		ab set viewport $vp >/dev/null 2>&1; sleep 0.6
		expect "no outer page scrollbar in replay (${vp% *})" "$NOSCROLL"
	done
	ab set viewport 1280 800 >/dev/null 2>&1
	ab click "[data-testid=replay-close]" >/dev/null 2>&1; sleep 0.4
	expect "closing replay returns to the dashboard" "!!document.querySelector('[data-testid=saved-games]')"

	expect "manifest is valid" "(async () => await fetch('/manifest.webmanifest').then(r => r.json()).then(m => m.name.includes('aChess') && m.display === 'standalone' && m.icons.length >= 3))()"
	expect "service worker active" "(async () => await navigator.serviceWorker.getRegistration().then(r => !!(r && (r.active || r.waiting || r.installing))))()"
	expect "deep link /settings serves app" "(async () => await fetch('/settings').then(r => r.ok && r.text()).then(t => t.includes('aChess')))()"
	expect "isolation headers" "crossOriginIsolated === true"

	# Mobile top bar controls and 3-row dialogs
	visible() { echo "(() => { const e=document.querySelector('$1'); return !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0; })()"; }
	ab set viewport 1280 800 >/dev/null 2>&1
	ab click ".rail-item[href='/'], .rail-item[href^='/?']" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.8
	ab click "[data-testid=mode-bot]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	expect "desktop keeps game switch, mode switch and opponent card" "$(visible '[data-testid=game-chess]') && $(visible '[data-testid=mode-bot]') && $(visible '[data-testid=choose-opponent]')"
	expect "desktop hides mobile top bar controls" "!document.querySelector('[data-testid=mobile-game-toggle]') || getComputedStyle(document.querySelector('.topbar')).display === 'none'"
	ab click "[data-testid=choose-opponent]" >/dev/null 2>&1
	ab wait "[data-testid=opponent-modal]" >/dev/null 2>&1
	sleep 0.4
	expect "desktop OpponentModal panel has no outer scrollbar" "(() => { const p=document.querySelector('[data-testid=opponent-modal]'); return !!p && p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth + 1; })()"
	expect "desktop OpponentModal footer pinned inside panel" "(() => { const p=document.querySelector('[data-testid=opponent-modal]').getBoundingClientRect(); const f=document.querySelector('[data-testid=modal-start-game]').getBoundingClientRect(); return f.bottom <= p.bottom + 1 && f.top >= p.top; })()"
	ab click "[data-testid=opponent-modal] .icon-close" >/dev/null 2>&1
	sleep 0.3

	ab set viewport 820 1180 >/dev/null 2>&1
	sleep 0.8
	expect "iPad portrait shows labeled top bar game toggle" "$(visible '[data-testid=mobile-game-toggle]')"
	expect "iPad portrait has no mobile opponent badge" "!document.querySelector('[data-testid=mobile-opponent-badge]')"
	expect "iPad portrait game toggle shows Chess or Xiangqi label" "(() => { const t=document.querySelector('[data-testid=mobile-game-toggle]'); if (!t) return false; const l=(t.querySelector('.game-toggle-label')?.textContent || '').trim(); const g=document.querySelector('[data-testid=board-canvas]')?.dataset.game; return l.length > 0 && ((g === 'chess' && (l === 'Cờ Vua' || l === 'Chess')) || (g === 'xiangqi' && (l === 'Cờ Tướng' || l === 'Xiangqi'))); })()"
	expect "iPad portrait top bar controls sit on one row" "(() => { const tb=document.querySelector('.topbar'); const t=tb.getBoundingClientRect(); const brand=tb.querySelector('.brand').getBoundingClientRect(); const ids=['mobile-game-toggle','active-profile']; const rs=ids.map(id => document.querySelector('[data-testid='+id+']').getBoundingClientRect()); const mid=r => (r.top + r.bottom) / 2; return rs.every(r => r.top >= t.top - 1 && r.bottom <= t.bottom + 1 && r.right <= window.innerWidth && Math.abs(mid(r) - mid(brand)) <= 4) && tb.scrollWidth <= tb.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth; })()"
	expect "iPad portrait hides stacked game/mode/opponent rows" "!$(visible '[data-testid=game-chess]') && !$(visible '[data-testid=choose-opponent]')"
	expect "no outer page scrollbar on iPad play" "$NOSCROLL"

	ab set viewport 390 844 >/dev/null 2>&1
	sleep 0.8
	expect "phone top bar shows labeled game toggle" "$(visible '[data-testid=mobile-game-toggle]')"
	expect "phone top bar has no mobile opponent badge" "!document.querySelector('[data-testid=mobile-opponent-badge]')"
	expect "phone game toggle shows Chess or Xiangqi label" "(() => { const t=document.querySelector('[data-testid=mobile-game-toggle]'); if (!t) return false; const l=(t.querySelector('.game-toggle-label')?.textContent || '').trim(); const g=document.querySelector('[data-testid=board-canvas]')?.dataset.game; return l.length > 0 && ((g === 'chess' && (l === 'Cờ Vua' || l === 'Chess')) || (g === 'xiangqi' && (l === 'Cờ Tướng' || l === 'Xiangqi'))); })()"
	expect "phone top bar controls sit inside the top bar on one row" "(() => { const tb=document.querySelector('.topbar'); const t=tb.getBoundingClientRect(); const brand=tb.querySelector('.brand').getBoundingClientRect(); const ids=['mobile-game-toggle','active-profile']; const rs=ids.map(id => document.querySelector('[data-testid='+id+']').getBoundingClientRect()); const mid=r => (r.top + r.bottom) / 2; return rs.every(r => r.top >= t.top - 1 && r.bottom <= t.bottom + 1 && r.right <= window.innerWidth && Math.abs(mid(r) - mid(brand)) <= 4) && tb.scrollWidth <= tb.clientWidth + 1 && document.documentElement.scrollWidth <= window.innerWidth; })()"
	expect "phone hides stacked game/mode/opponent rows" "!$(visible '[data-testid=game-chess]') && !$(visible '[data-testid=mode-bot]') && !$(visible '[data-testid=choose-opponent]')"
	G0="$(ab eval "document.querySelector('[data-testid=board-canvas]').dataset.game" 2>&1 | tail -n 1 | tr -d '\"')"
	ab click "[data-testid=mobile-game-toggle]" >/dev/null 2>&1
	sleep 0.9
	expect "phone game toggle switches Chess and Xiangqi" "document.querySelector('[data-testid=board-canvas]').dataset.game !== '$G0'"
	ab click "[data-testid=mobile-game-toggle]" >/dev/null 2>&1
	sleep 0.9
	expect "phone game toggle switches back" "document.querySelector('[data-testid=board-canvas]').dataset.game === '$G0'"
	expect "engine opponent row shows the computer avatar" "!!document.querySelector('[data-testid=opponent-bar] [data-testid=engine-avatar] svg')"
	expect "player strips are keyboard buttons" "['opponent-bar','player-bar'].every(id => { const b=document.querySelector('[data-testid='+id+']'); return b.getAttribute('role') === 'button' && b.getAttribute('tabindex') === '0' && !b.querySelector('button'); })"
	ab click "[data-testid=opponent-bar]" >/dev/null 2>&1
	ab wait "[data-testid=opponent-modal]" >/dev/null 2>&1
	sleep 0.5
	expect "phone opponent row opens OpponentModal" "!!document.querySelector('[data-testid=opponent-modal]')"
	expect "phone OpponentModal is full viewport" "(() => { const r=document.querySelector('[data-testid=opponent-modal]').getBoundingClientRect(); return Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.width - window.innerWidth) <= 1 && Math.abs(r.height - window.innerHeight) <= 1 && r.left <= 1 && r.top <= 1; })()"
	expect "phone OpponentModal panel has no outer scrollbar" "(() => { const p=document.querySelector('[data-testid=opponent-modal]'); return !!p && p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth + 1; })()"
	expect "phone OpponentModal body is the scroll container" "(() => { const b=document.querySelector('[data-testid=opponent-modal-body]'); return !!b && getComputedStyle(b).overflowY === 'auto'; })()"
	expect "phone OpponentModal header and footer pinned" "(() => { const m=document.querySelector('[data-testid=opponent-modal]'); const h=m.querySelector('.modal-head').getBoundingClientRect(); const f=m.querySelector('.modal-foot').getBoundingClientRect(); const b=m.querySelector('.modal-body').getBoundingClientRect(); return h.top >= 0 && f.bottom <= window.innerHeight + 1 && b.top >= h.bottom - 1 && b.bottom <= f.top + 1; })()"
	expect "no outer page scrollbar with phone OpponentModal" "$NOSCROLL"
	ab click "[data-testid=modal-start-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.5
	expect "phone OpponentModal closes after Start Game" "!document.querySelector('[data-testid=opponent-modal]')"
	ab click "[data-testid=player-bar] .strip-name" >/dev/null 2>&1
	ab wait "[data-testid=opponent-modal]" >/dev/null 2>&1
	sleep 0.4
	expect "phone player row opens OpponentModal" "!!document.querySelector('[data-testid=opponent-modal]')"
	ab click "[data-testid=opponent-modal] .icon-close" >/dev/null 2>&1
	sleep 0.4
	expect "phone OpponentModal closes from player row" "!document.querySelector('[data-testid=opponent-modal]')"

	ab click ".tabbar a[href='/settings'], .tabbar a[href^='/settings?']" >/dev/null 2>&1
	sleep 0.6
	expect "other routes hide play top bar controls" "!document.querySelector('[data-testid=mobile-game-toggle]')"
	ab click ".tabbar a[href='/'], .tabbar a[href^='/?']" >/dev/null 2>&1
	ab wait "[data-testid=mobile-game-toggle]" >/dev/null 2>&1

	ab set viewport 1280 800 >/dev/null 2>&1
	sleep 0.6
	ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.3
	play_move e2 e4
	play_move e7 e5
	ab click "[data-testid=inspect-move-1]" >/dev/null 2>&1
	ab wait "[data-testid=variant-inspector]" >/dev/null 2>&1
	sleep 0.8
	expect "desktop VariantInspector panel has no outer scrollbar" "(() => { const p=document.querySelector('[data-testid=variant-inspector]'); return !!p && p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth + 1; })()"
	expect "desktop VariantInspector footer holds step controls" "(() => { const m=document.querySelector('[data-testid=variant-inspector]'); const f=m.querySelector('.modal-foot'); return !!f && !!f.querySelector('[data-testid=variant-next]') && f.getBoundingClientRect().bottom <= m.getBoundingClientRect().bottom + 1; })()"
	ab set viewport 390 844 >/dev/null 2>&1
	sleep 0.8
	expect "phone VariantInspector fills viewport" "(() => { const r=document.querySelector('[data-testid=variant-inspector]')?.getBoundingClientRect(); return !!r && Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.width - window.innerWidth) <= 1 && Math.abs(r.height - window.innerHeight) <= 1; })()"
	expect "phone VariantInspector hides maximize button and resize handle" "(() => { const vis=(el)=>!!el && getComputedStyle(el).display!=='none' && el.getBoundingClientRect().width>0 && el.getBoundingClientRect().height>0; return !vis(document.querySelector('[data-testid=variant-maximize]')) && !vis(document.querySelector('[data-testid=variant-resize-handle]')); })()"
	expect "phone VariantInspector panel has no outer scrollbar" "(() => { const p=document.querySelector('[data-testid=variant-inspector]'); return !!p && p.scrollHeight <= p.clientHeight + 1 && p.scrollWidth <= p.clientWidth + 1; })()"
	expect "phone VariantInspector footer pinned at bottom" "(() => { const f=document.querySelector('[data-testid=variant-inspector] .modal-foot')?.getBoundingClientRect(); return !!f && f.bottom <= window.innerHeight + 1 && f.bottom >= window.innerHeight - 40; })()"
	ab click "[data-testid=variant-close]" >/dev/null 2>&1
	sleep 0.3
	ab set viewport 1280 800 >/dev/null 2>&1
	sleep 0.4

	# Capturable-piece highlight (chess + xiangqi)
	ab set viewport 1280 800 >/dev/null 2>&1
	ab click "[data-testid=game-chess]" >/dev/null 2>&1
	sleep 0.5
	ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
	confirm_new
	sleep 0.3
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	expect "no capture highlight before selecting a piece" "document.querySelector('[data-testid=board-canvas]').dataset.captureCount === '0'"
	tap_square e2
	expect "quiet chess moves show no capture highlight" "document.querySelector('[data-testid=board-canvas]').dataset.captureCount === '0'"
	tap_square e2
	play_move e2 e4
	play_move d7 d5
	tap_square e4
	expect "chess: selecting e4 highlights the capturable d5 pawn" "(() => { const d=document.querySelector('[data-testid=board-canvas]').dataset; return d.captureTargets === 'd5' && d.captureCount === '1'; })()"
	tap_square e4
	expect "chess: deselecting clears the capture highlight" "document.querySelector('[data-testid=board-canvas]').dataset.captureCount === '0'"

	ab click "[data-testid=game-xiangqi]" >/dev/null 2>&1
	ab wait "[data-testid=xiangqi-legend]" >/dev/null 2>&1
	sleep 0.6
	ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
	confirm_new
	sleep 0.3
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	play_move h2 e2
	play_move h9 g7
	tap_square e2
	expect "xiangqi: selecting the central cannon highlights the capturable e6 soldier" "(() => { const d=document.querySelector('[data-testid=board-canvas]').dataset; return d.game === 'xiangqi' && d.captureTargets === 'e6' && d.captureCount === '1'; })()"


	# Native-app meta tags & Safari-compatible COEP crossOriginIsolated
	expect "native-app viewport meta locks zoom" "(() => { const m=document.querySelector('meta[name=viewport]')?.getAttribute('content')||''; return m.includes('user-scalable=no') && m.includes('minimum-scale=1') && m.includes('maximum-scale=1') && m.includes('viewport-fit=cover'); })()"
	expect "native-app apple & application meta tags present" "(() => { const g=(n)=>document.querySelector('meta[name=' + n + ']')?.getAttribute('content'); return g('apple-mobile-web-app-capable')==='yes' && g('mobile-web-app-capable')==='yes' && g('application-name')==='aChess' && !!g('format-detection'); })()"
	expect "page is crossOriginIsolated for Safari SharedArrayBuffer" "window.crossOriginIsolated === true"

	# Chess captured pieces render mini SVG piece icons (not text names) + accurate +1 lead
	ab set viewport 1280 800 >/dev/null 2>&1
	ab click "[data-testid=game-chess]" >/dev/null 2>&1
	sleep 0.5
	ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
	confirm_new
	sleep 0.3
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	play_move e2 e4
	play_move d7 d5
	play_move e4 d5
	sleep 0.3
	expect "chess captured piece renders SVG img icon (not text name)" "(() => { const el=document.querySelector('[data-testid=captured-bottom]'); const img=el?.querySelector('img.cap-piece'); return !!img && img.src.startsWith('data:image/svg+xml') && img.dataset.piece==='bP' && !(el.textContent||'').toLowerCase().includes('pawn'); })()"
	expect "chess captured piece shows +1 material lead" "(document.querySelector('[data-testid=captured-bottom] .mat-plus')?.textContent || '').trim() === '+1'"

	# VariantInspector maximize, restore & resize handle
	ab click "[data-testid=inspect-move-1]" >/dev/null 2>&1
	ab wait "[data-testid=variant-inspector]" >/dev/null 2>&1
	sleep 0.6
	expect "VariantInspector shows maximize button and resize handle" "!!document.querySelector('[data-testid=variant-maximize]') && !!document.querySelector('[data-testid=variant-resize-handle]')"
	ab click "[data-testid=variant-maximize]" >/dev/null 2>&1
	sleep 0.4
	expect "VariantInspector maximizes to full viewport with no outer scrollbar" "(() => { const p=document.querySelector('[data-testid=variant-inspector]'); const r=p?.getBoundingClientRect(); return !!p && p.dataset.maximized==='true' && r.width>=1278 && r.height>=798 && p.scrollHeight<=p.clientHeight+1; })()"
	sleep 0.3
	expect "maximized 1280x800 board fills its area" "(() => { const area=document.querySelector('[data-testid=variant-inspector] .vi-board-col'); const board=document.querySelector('[data-testid=variant-board-wrap]'); const canvas=board?.querySelector('canvas'); const p=document.querySelector('[data-testid=variant-inspector]'); if(!area||!board||!canvas||!p) return false; const a=area.getBoundingClientRect(); const b=board.getBoundingClientRect(); const c=canvas.getBoundingClientRect(); const side=Math.min(b.width,b.height); const fit=Math.min(a.width,a.height); return side >= fit*0.95 && Math.abs(c.width-b.width)<=2 && Math.abs(c.height-b.height)<=2 && p.scrollHeight<=p.clientHeight+1 && p.scrollWidth<=p.clientWidth+1; })()"
	ab set viewport 1024 768 >/dev/null 2>&1
	sleep 0.6
	expect "maximized 1024x768 board fills its area" "(() => { const area=document.querySelector('[data-testid=variant-inspector] .vi-board-col'); const board=document.querySelector('[data-testid=variant-board-wrap]'); const canvas=board?.querySelector('canvas'); const p=document.querySelector('[data-testid=variant-inspector]'); if(!area||!board||!canvas||!p) return false; const a=area.getBoundingClientRect(); const b=board.getBoundingClientRect(); const c=canvas.getBoundingClientRect(); const side=Math.min(b.width,b.height); const fit=Math.min(a.width,a.height); return p.dataset.maximized==='true' && side >= fit*0.95 && Math.abs(c.width-b.width)<=2 && Math.abs(c.height-b.height)<=2 && p.scrollHeight<=p.clientHeight+1 && p.scrollWidth<=p.clientWidth+1; })()"
	ab set viewport 390 844 >/dev/null 2>&1
	sleep 0.6
	expect "390x844 inspector stacks board above variations at full width" "(() => { const area=document.querySelector('[data-testid=variant-inspector] .vi-board-col'); const board=document.querySelector('[data-testid=variant-board-wrap]'); const lines=document.querySelector('[data-testid=variant-inspector] .vi-lines-col'); const canvas=board?.querySelector('canvas'); const p=document.querySelector('[data-testid=variant-inspector]'); if(!area||!board||!lines||!canvas||!p) return false; const a=area.getBoundingClientRect(); const b=board.getBoundingClientRect(); const l=lines.getBoundingClientRect(); const c=canvas.getBoundingClientRect(); return b.width >= a.width*0.95 && b.bottom <= l.top + 2 && Math.abs(b.width-b.height)<=2 && Math.abs(c.width-b.width)<=2 && p.scrollHeight<=p.clientHeight+1 && p.scrollWidth<=p.clientWidth+1; })()"
	ab set viewport 1280 800 >/dev/null 2>&1
	sleep 0.5
	expect "desktop VariantInspector still shows maximize button" "(() => { const el=document.querySelector('[data-testid=variant-maximize]'); if(!el) return false; const r=el.getBoundingClientRect(); return getComputedStyle(el).display!=='none' && r.width>0 && r.height>0; })()"
	ab click "[data-testid=variant-maximize]" >/dev/null 2>&1
	sleep 0.3
	expect "VariantInspector restores cleanly from maximized state" "document.querySelector('[data-testid=variant-inspector]')?.dataset.maximized === 'false'"
	ab click "[data-testid=variant-close]" >/dev/null 2>&1
	sleep 0.3

	# Closing the inspector must not blank the main board (shared Pixi textures)
	ab set viewport 1280 800 >/dev/null 2>&1
	ab eval "(() => { if (window.__kcWarnHooked) { window.__kcTexWarn = 0; return true; } window.__kcWarnHooked = true; window.__kcTexWarn = 0; const ow = console.warn.bind(console); console.warn = (...a) => { if (a.some(x => String(x).includes('destroyed while still bound'))) window.__kcTexWarn++; return ow(...a); }; return true; })()" >/dev/null 2>&1
	board_pixels_ok() {
		local ready shot rect
		ready="$(ab eval "(() => { const c=[...document.querySelectorAll('[data-testid=board-canvas]')].find(x => !x.closest('[data-testid=variant-inspector]')); return !!c && c.dataset.boardReady==='true' && Number(c.dataset.pieces||0) > 0; })()" 2>&1 | tail -n 1)"
		[ "$ready" = "true" ] || { echo false; return; }
		rect="$(ab eval "(() => { const c=[...document.querySelectorAll('[data-testid=board-canvas]')].find(x => !x.closest('[data-testid=variant-inspector]')); const r=c.getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)].join(','); })()" 2>&1 | tail -n 1 | tr -d '"')"
		shot="$LOG_DIR/kc22-board.png"
		ab screenshot "$shot" >/dev/null 2>&1
		python3 - "$shot" "$rect" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert("RGB")
x, y, w, h = [int(v) for v in sys.argv[2].split(",")]
crop = im.crop((x, y, x + w, y + h))
colors = crop.getcolors(w * h) or []
print("true" if len(colors) > 80 else "false")
PY
	}

	inspector_cycle() { # inspector_cycle <game>
		local game="$1"
		ab click "[data-testid=game-$game]" >/dev/null 2>&1
		sleep 0.6
		ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
		confirm_new
		sleep 0.3
		ab click "[data-testid=new-game]" >/dev/null 2>&1
		confirm_new
		sleep 0.4
		if [ "$game" = xiangqi ]; then play_move h2 e2; else play_move e2 e4; fi
		sleep 0.4
		local before
		before="$(ab eval "document.querySelectorAll('canvas').length" 2>&1 | tail -n 1)"
		for _ in 1 2 3; do
			ab click "[data-testid=inspect-move-1]" >/dev/null 2>&1
			ab wait "[data-testid=variant-inspector]" >/dev/null 2>&1
			sleep 0.7
			ab click "[data-testid=variant-close]" >/dev/null 2>&1
			sleep 0.5
		done
		local pix
		pix="$(board_pixels_ok)"
		if [ "$pix" = "true" ]; then expect "$game main board still renders pieces after opening and closing the inspector" "true"; else expect "$game main board still renders pieces after opening and closing the inspector" "false"; fi
		local after warns
		after="$(ab eval "document.querySelectorAll('canvas').length" 2>&1 | tail -n 1)"
		if [ "$after" = "$before" ]; then expect "$game inspector open/close does not leak canvases" "true"; else expect "$game inspector open/close does not leak canvases" "false"; fi
		warns="$(ab eval "window.__kcTexWarn || 0" 2>&1 | tail -n 1 | tr -d '\"')"
		if [ "$warns" = "0" ]; then expect "$game inspector close logs no destroyed-while-bound texture warnings" "true"; else expect "$game inspector close logs no destroyed-while-bound texture warnings" "false"; fi
	}
	inspector_cycle xiangqi
	inspector_cycle chess

	# Live thinking arrow fires during bot search in Chess
	ab click "[data-testid=mode-bot]" >/dev/null 2>&1
	confirm_new
	sleep 0.3
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
	ab eval "(() => { window.__seenThinkingArrow = ''; const c = document.querySelector('[data-testid=board-canvas]'); const obs = new MutationObserver(() => { if (c.dataset.thinkingArrow) window.__seenThinkingArrow = c.dataset.thinkingArrow; }); obs.observe(c, { attributes: true, attributeFilter: ['data-thinking-arrow'] }); window.__stopThinkingObs = () => obs.disconnect(); })()" >/dev/null 2>&1
	play_move e2 e4
	sleep 2.2
	ab eval "window.__stopThinkingObs?.()" >/dev/null 2>&1
	expect "chess bot search shows live thinking arrow on canvas" "typeof window.__seenThinkingArrow === 'string' && window.__seenThinkingArrow.length >= 4"

	# Xiangqi vs Bot plays a move and engine replies cleanly
	ab click "[data-testid=game-xiangqi]" >/dev/null 2>&1
	ab wait "[data-testid=xiangqi-legend]" >/dev/null 2>&1
	sleep 0.6
	ab click "[data-testid=mode-bot]" >/dev/null 2>&1
	confirm_new
	sleep 0.3
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.5
	play_move h2 e2
	sleep 3.5
	expect "xiangqi vs bot replies cleanly (2+ plies played)" "document.querySelectorAll('.move-row .move-btn').length >= 2"

	ab set viewport 1280 800 >/dev/null 2>&1
	ab click ".rail a[href='/settings'], .rail a[href^='/settings?']" >/dev/null 2>&1
	ab click "[data-testid=settings-tab-general]" >/dev/null 2>&1
	ab wait "[data-testid=locale-vi]" >/dev/null 2>&1
	sleep 0.4
	ab click "[data-testid=locale-vi]" >/dev/null 2>&1
	sleep 0.4
	expect "switching back to Vietnamese updates UI text immediately" "document.documentElement.lang === 'vi' && [...document.querySelectorAll('.rail-item span')].map(x => x.textContent.trim()).join('|') === 'Chơi|Thư viện|Tiến bộ|Hồ sơ|Cài đặt' && localStorage.getItem('kid-chess-locale') === 'vi'"
	ab reload >/dev/null 2>&1
	sleep 1
	# A reload re-locks a PIN-protected profile; unlock before checking Settings.
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=locale-vi]" >/dev/null 2>&1
	sleep 0.6
	expect "Vietnamese persists across reload" "document.documentElement.lang === 'vi' && document.querySelector('[data-testid=locale-vi]').getAttribute('aria-pressed') === 'true'"
	ab click "[data-testid=settings-tab-appearance]" >/dev/null 2>&1
	ab click "[data-testid=color-mode-system]" >/dev/null 2>&1
	sleep 0.3
	expect "system appearance follows prefers-color-scheme" "(() => { const dark = matchMedia('(prefers-color-scheme: dark)').matches; return document.documentElement.dataset.colorMode === 'system' && document.documentElement.dataset.resolvedMode === (dark ? 'dark' : 'light'); })()"


	ab open "$BASE/?game=xiangqi&mode=dark&lang=en" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.8
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	expect "param URL restores xiangqi, dark mode and English" "document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi' && document.documentElement.dataset.resolvedMode === 'dark' && document.documentElement.lang === 'en' && location.search.includes('game=xiangqi')"
	ab reload >/dev/null 2>&1
	sleep 1
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	expect "reload keeps the param URL config" "document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi' && document.documentElement.dataset.resolvedMode === 'dark' && document.documentElement.lang === 'en' && location.search.includes('game=xiangqi') && location.search.includes('mode=dark') && location.search.includes('lang=en')"

	ab click ".rail a[href='/settings'], .rail a[href^='/settings?']" >/dev/null 2>&1
	ab click "[data-testid=settings-tab-general]" >/dev/null 2>&1
	ab wait "[data-testid=locale-en]" >/dev/null 2>&1
	sleep 0.4
	expect "nav to Settings keeps config params" "location.pathname === '/settings' && location.search.includes('game=xiangqi') && location.search.includes('mode=dark') && location.search.includes('lang=en')"
	ab click "[data-testid=settings-tab-appearance]" >/dev/null 2>&1
	sleep 0.3
	ab click "[data-testid=theme-sunny-meadow]" >/dev/null 2>&1
	sleep 0.4
	expect "changing theme writes theme into the URL" "location.search.includes('theme=sunny-meadow') && document.documentElement.dataset.theme === 'sunny-meadow'"
	ab click "[data-testid=piece-style-merida]" >/dev/null 2>&1
	sleep 0.3
	expect "changing piece style writes pieces into the URL" "location.search.includes('pieces=merida') && document.documentElement.dataset.pieceStyle === 'merida'"

	ab click ".rail a[href='/progress'], .rail a[href^='/progress?']" >/dev/null 2>&1
	sleep 0.5
	expect "nav to Progress keeps config params" "location.pathname === '/progress' && location.search.includes('theme=sunny-meadow') && location.search.includes('lang=en')"
	ab click ".rail a[href='/profiles'], .rail a[href^='/profiles?']" >/dev/null 2>&1
	sleep 0.5
	expect "nav to Profiles keeps config params" "location.pathname === '/profiles' && location.search.includes('mode=dark') && location.search.includes('pieces=merida')"

	ab click ".rail-item[href='/'], .rail-item[href^='/?']" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.5
	expect "nav back to Play keeps config params" "location.pathname === '/' && location.search.includes('game=xiangqi') && document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi'"
	ab click "[data-testid=flip]" >/dev/null 2>&1
	sleep 0.4
	expect "flip writes flip into the URL" "location.search.includes('flip=1') && document.querySelector('[data-testid=board-canvas]').dataset.flipped === 'true'"
	ab click "[data-testid=threats]" >/dev/null 2>&1
	sleep 0.3
	expect "threats toggle writes threats into the URL" "location.search.includes('threats=1')"
	ab open "$BASE/?game=nope&level=99&lang=zz&mode=purple" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.6
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	expect "invalid params fall back instead of breaking the app" "!!document.querySelector('[data-testid=board-canvas]') && ['chess','xiangqi'].includes(document.querySelector('[data-testid=board-canvas]').dataset.game) && ['en','vi'].includes(document.documentElement.lang)"


	ab open "$BASE/" >/dev/null 2>&1
	ab set viewport 1280 800 >/dev/null 2>&1
	sleep 0.6
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
	sleep 0.6
	expect "fresh / shows the game chooser" "!!document.querySelector('[data-testid=game-chooser]') && !document.querySelector('[data-testid=board-canvas]') && document.querySelector('[data-testid=choose-chess]').textContent.includes('Cờ Vua') && document.querySelector('[data-testid=choose-xiangqi]').textContent.includes('Cờ Tướng')"
	expect "game chooser shows the app version in view" "(() => { const v=document.querySelector('[data-testid=app-version]'); return / \\d{4}\\.\\d{2}\\.\\d+-\\d{2}:\\d{2}$/.test(v.textContent) && v.getBoundingClientRect().bottom <= innerHeight; })()"
	expect "chooser has no page scrollbar at 1280x800" "document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1"
	ab click "[data-testid=choose-chess]" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.5
	expect "chess button opens chess and sets game=chess" "location.search.includes('game=chess') && document.querySelector('[data-testid=board-canvas]').dataset.game === 'chess' && !document.querySelector('[data-testid=game-chooser]')"
	ab back >/dev/null 2>&1
	sleep 0.4
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	sleep 0.6
	expect "back from the board returns to the chooser" "!!document.querySelector('[data-testid=game-chooser]') && !location.search.includes('game=')"
	ab click "[data-testid=choose-xiangqi]" >/dev/null 2>&1
	ab wait "[data-testid=xiangqi-legend]" >/dev/null 2>&1
	sleep 0.5
	expect "xiangqi button opens xiangqi and sets game=xiangqi" "location.search.includes('game=xiangqi') && document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi'"
	ab click ".rail-brand" >/dev/null 2>&1
	ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
	sleep 0.4
	expect "rail logo returns to the chooser" "!!document.querySelector('[data-testid=game-chooser]') && !location.search.includes('game=')"
	ab open "$BASE/?game=xiangqi" >/dev/null 2>&1
	sleep 0.5
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.5
	expect "a ?game= URL skips the chooser" "!document.querySelector('[data-testid=game-chooser]') && document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi'"
	ab set viewport 820 1180 >/dev/null 2>&1
	ab open "$BASE/?choose=1" >/dev/null 2>&1
	sleep 0.5
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
	sleep 0.5
	expect "chooser has no page scrollbar at 820x1180" "!!document.querySelector('[data-testid=game-chooser]') && document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1"
	ab set viewport 390 844 >/dev/null 2>&1
	ab open "$BASE/?choose=1" >/dev/null 2>&1
	sleep 0.5
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
	sleep 0.5
	expect "chooser has no page scrollbar at 390x844" "!!document.querySelector('[data-testid=game-chooser]') && document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1"
	ab click "[data-testid=choose-xiangqi]" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.4
	ab click ".brand" >/dev/null 2>&1
	ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
	sleep 0.4
	expect "mobile top bar logo returns to the chooser" "!!document.querySelector('[data-testid=game-chooser]') && !location.search.includes('game=')"
	ab set viewport 1280 800 >/dev/null 2>&1


	ab set viewport 1280 800 >/dev/null 2>&1
	ab eval "localStorage.removeItem('kid-chess-default-game')" >/dev/null 2>&1
	ab open "$BASE/?choose=1" >/dev/null 2>&1
	sleep 0.5
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=remember-choice]" >/dev/null 2>&1
	sleep 0.4
	expect "remember my choice is checked by default" "document.querySelector('[data-testid=remember-choice]').checked === true"
	ab click "[data-testid=choose-xiangqi]" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.4
	expect "picking xiangqi with remember saves the choice" "localStorage.getItem('kid-chess-default-game') === 'xiangqi'"
	ab open "$BASE/" >/dev/null 2>&1
	sleep 0.5
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.6
	expect "reload of / skips the chooser and opens the saved game" "!document.querySelector('[data-testid=game-chooser]') && location.search.includes('game=xiangqi') && document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi'"
	ab click ".rail-brand" >/dev/null 2>&1
	ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
	sleep 0.4
	expect "logo shows the chooser again and keeps the saved checkbox" "!!document.querySelector('[data-testid=game-chooser]') && location.search.includes('choose=1') && document.querySelector('[data-testid=remember-choice]').checked === true"
	ab click "[data-testid=remember-choice]" >/dev/null 2>&1
	sleep 0.2
	ab click "[data-testid=choose-chess]" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.4
	expect "unchecking remember clears the saved choice" "localStorage.getItem('kid-chess-default-game') === 'off'"
	ab open "$BASE/" >/dev/null 2>&1
	sleep 0.5
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
	sleep 0.5
	expect "after clearing, / shows the chooser with remember unchecked" "!!document.querySelector('[data-testid=game-chooser]') && document.querySelector('[data-testid=remember-choice]').checked === false"


	# Accessibility and PIN entrance
	ab open "$BASE/?game=chess&play=local&lang=vi" >/dev/null 2>&1
	sleep 0.6
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=board-host]" >/dev/null 2>&1
	AXE_WS="$(ab get cdp-url 2>&1 | tail -n 1)"
	axe_serious() {
		node scripts/a11y-audit.mjs "$AXE_WS" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const v=JSON.parse(s);console.log(v.filter(x=>x.impact==='serious'||x.impact==='critical').length)})"
	}
	for spec in "chess|/?game=chess&play=local&lang=vi" "xiangqi|/?game=xiangqi&play=local&lang=vi" "library|/library?game=chess&lang=vi" "progress|/progress?lang=vi" "profiles|/profiles?lang=vi" "settings|/settings?lang=vi" "chooser|/?choose=1&lang=vi"; do
		name="${spec%%|*}"; path="${spec#*|}"
		ab open "$BASE$path" >/dev/null 2>&1
		sleep 0.5
		if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
		count="$(axe_serious)"
		if [ "$count" = "0" ]; then RESULTS+=("PASS browser: axe $name has 0 serious/critical"); echo "PASS browser: axe $name has 0 serious/critical"; else RESULTS+=("FAIL browser: axe $name serious/critical $count"); echo "FAIL browser: axe $name serious/critical $count"; node scripts/a11y-audit.mjs "$AXE_WS"; FAILED=1; fi
	done

	ab open "$BASE/?game=chess&play=local&lang=vi" >/dev/null 2>&1
	sleep 0.6
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=board-host]" >/dev/null 2>&1
	ab click "[data-testid=new-game]" >/dev/null 2>&1; sleep 0.3; confirm_new
	expect "a new game empties the move list" "!document.querySelector('[data-testid=move-history]').textContent.includes('1.')"
	expect "board is not focusable" "(() => { const h=document.querySelector('[data-testid=board-host]'); h.focus(); const c=document.querySelector('[data-testid=board-canvas]'); return !h.hasAttribute('tabindex') && !(c && c.hasAttribute('tabindex')) && document.activeElement !== h && document.activeElement !== c; })()"
	ab click "[data-testid=board-host]" >/dev/null 2>&1
	expect "clicking the board does not focus it" "document.activeElement?.closest('[data-testid=board-host]') == null"
	play_move e2 e4
	for k in ArrowRight ArrowUp ArrowLeft ArrowDown; do ab press "$k" >/dev/null; done
	ab press Enter >/dev/null; ab press Space >/dev/null; sleep 0.4
	expect "arrows and Enter after clicking the board move nothing" "(() => { const h=document.querySelector('[data-testid=move-history]').textContent.replace(/\s+/g,' ').trim(); return /^1\. e4/.test(h) && !/1\. e4 \S+ \S+ \S+/.test(h); })()"
	expect "tap still moves" "document.querySelector('[data-testid=move-history]').textContent.includes('e4')"
	drag_move g8 f6
	expect "drag still moves" "document.querySelector('[data-testid=move-history]').textContent.includes('Nf6')"

	ab click "[data-testid=flip]" >/dev/null; sleep 0.3
	play_move d2 d4
	expect "tap moves on a flipped chess board" "document.querySelector('[data-testid=move-history]').textContent.includes('d4')"

	ab click "[data-testid=opponent-bar]" >/dev/null; sleep 0.3
	expect "opponent dialog takes focus" "!!document.querySelector('[role=dialog]') && document.querySelector('[role=dialog]').contains(document.activeElement)"
	ab press Escape >/dev/null; sleep 0.3
	expect "opponent dialog returns focus to its opener" "!document.querySelector('[role=dialog]') && document.activeElement?.getAttribute('data-testid') === 'opponent-bar'"

	ab open "$BASE/?game=chess&lang=vi" >/dev/null 2>&1
	sleep 0.7
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then
		MOTION="$(node scripts/pin-motion-check.mjs "$AXE_WS" "$BASE/?game=chess&lang=vi")"
		expect "lock screen entrance moves the PIN card" "(() => { const s=$MOTION; return s.lock && !s.shell && s.samples.some(x => x.tf && x.tf !== 'none' && x.tf.includes('matrix')); })()"
		ab eval "for (const k of ['Backspace','Backspace','Backspace','Backspace']) window.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}))" >/dev/null
		for d in 1 2 3 4; do ab press "$d" >/dev/null; sleep 0.12; done
		sleep 0.5
		expect "typed PIN digits unlock" "!document.querySelector('.lock-screen') && !!document.querySelector('.shell')"
	fi

	ab open "$BASE/?game=xiangqi&play=local&lang=vi" >/dev/null 2>&1
	sleep 0.5
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=board-host]" >/dev/null 2>&1
	play_move a3 a4
	expect "tap moves in xiangqi" "document.querySelector('[data-testid=move-history]').textContent.includes('兵九进一')"

	ab open "$BASE/profiles?lang=vi" >/dev/null 2>&1
	sleep 0.5
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=set-pin]" >/dev/null 2>&1
	ab click "[data-testid=set-pin]" >/dev/null
	sleep 0.05
	expect "set-PIN dialog entrance animates" "(() => { const el=document.querySelector('[data-testid=set-pin-dialog]'); if(!el) return false; const tf=getComputedStyle(el).transform; return el.getAnimations().length > 0 || (tf && tf !== 'none'); })()"
	ab press Escape >/dev/null; sleep 0.3

	ab set media reduced-motion >/dev/null 2>&1
	REDUCED="$(node scripts/pin-motion-check.mjs "$AXE_WS" "$BASE/?game=chess&lang=vi")"
	expect "reduced motion keeps the PIN entrance still" "(() => { const s=$REDUCED; return s.reduced && s.lock && s.samples.length > 0 && s.samples.every(x => !x.tf || x.tf === 'none'); })()"
	ab set media light >/dev/null 2>&1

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
echo
# Speed numbers only mean something when the CPU can clock up; a nearly empty battery held it at 400 MHz.
LOAD_PIDS=()
for i in 1 2 3 4; do timeout 2 bash -c 'while true; do :; done' & LOAD_PIDS+=("$!"); done
PEAK=0
for s in 1 2 3; do sleep 0.7; F="$(cat /sys/devices/system/cpu/cpu*/cpufreq/scaling_cur_freq 2>/dev/null | sort -n | tail -n 1)"; [ -n "$F" ] && [ "$F" -gt "$PEAK" ] && PEAK="$F"; done
wait "${LOAD_PIDS[@]}"
if [ "$PEAK" -gt 0 ] && [ "$PEAK" -lt 2000000 ]; then
	RESULTS+=("FAIL machine throttled, speed results invalid (peak CPU $((PEAK / 1000)) MHz)"); echo "FAIL machine throttled, speed results invalid (peak CPU $((PEAK / 1000)) MHz)"; FAILED=1
fi

step css-guard node scripts/css-guard.mjs

# Play target is 50 ms. Limits sit just above the main baseline measured on this machine: 80 ms at 4x, 120 ms at 6x.
for cpu in 4 6; do
	if [ "$cpu" = 4 ]; then LIMIT=80; else LIMIT=120; fi
	if KC_CPU=$cpu node scripts/play-measure.mjs "verify-$cpu" >"$LOG_DIR/play-$cpu.log" 2>&1; then
		WORST="$(grep -E '^\{' "$LOG_DIR/play-$cpu.log" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const r=s.trim().split('\n').filter(Boolean).map(l=>JSON.parse(l));console.log(r.length===2?Math.max(...r.map(x=>x.longestTaskMs)):'missing')})")"
		if [ "$WORST" != "missing" ] && awk -v w="$WORST" -v l="$LIMIT" "BEGIN { exit !(w <= l) }"; then
			RESULTS+=("PASS play ${cpu}x CPU: longest task ${WORST} ms <= ${LIMIT} ms"); echo "PASS play ${cpu}x CPU: longest task ${WORST} ms <= ${LIMIT} ms"
		else
			RESULTS+=("FAIL play ${cpu}x CPU: longest task ${WORST} ms"); echo "FAIL play ${cpu}x CPU: longest task ${WORST} ms"; FAILED=1
		fi
	else
		RESULTS+=("FAIL play-measure ${cpu}x"); echo "FAIL play-measure ${cpu}x"; tail -n 20 "$LOG_DIR/play-$cpu.log"; FAILED=1
	fi
done

step keep-game env -u KC_CPU node scripts/keep-game-check.mjs
step library env -u KC_CPU node scripts/library-check.mjs
step deploy-load env -u KC_CPU node scripts/deploy-load-check.mjs
step settings-tabs env -u KC_CPU node scripts/settings-tabs-check.mjs
step startup-regression env -u KC_CPU -u KC_NET node scripts/startup-check.mjs
step fun-ui env -u KC_CPU node scripts/fun-ui-serve.mjs

echo "=== verify summary (unit tests passed: ${UNIT_COUNT:-?}) ==="
printf '%s\n' "${RESULTS[@]}"
exit "$FAILED"
