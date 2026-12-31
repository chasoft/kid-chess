# shellcheck shell=bash
# Play: board layout, moves, undo, vs bot, hints, variations, inspector, capture highlights, mobile top bar, game chooser, keyboard and touch, keep game.
# Run with: ./scripts/verify.sh play

browser_start play
NOSCROLL="document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	pick_game chess >/dev/null 2>&1
	sleep 0.6
	expect "pixi canvas mounts with size" "(() => { const c=document.querySelector('[data-testid=board-canvas]'); return !!c && c.clientWidth > 200 && c.clientHeight > 200; })()"
	expect "no outer page scrollbar (1280x800)" "document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	expect "left rail is flush at x=0" "(() => { const r=document.querySelector('.rail'); return !!r && Math.abs(r.getBoundingClientRect().left) <= 1; })()"
	expect "chess board fills stage efficiently (1280x800)" "(() => { const c=document.querySelector('[data-testid=board-canvas]'); const s=document.querySelector('[data-testid=board-stage]').getBoundingClientRect(); return c.clientHeight >= 0.88 * s.height && c.clientHeight >= 600 && Math.abs(c.clientWidth - c.clientHeight) <= 2; })()"
	expect "eval bar matches chess board height and top" "(() => { const c=document.querySelector('[data-testid=board-canvas]').getBoundingClientRect(); const e=document.querySelector('[data-testid=eval-bar]').getBoundingClientRect(); return Math.abs(e.height - c.height) <= 2 && Math.abs(e.top - c.top) <= 2; })()"
	expect "play controls form three compact rows without board display options" '(() => { const f=document.querySelector(".action-footer"); if(!f)return false; const ids=["hint","undo","focus-toggle","new-game","annotate-toggle","flip","mirror"]; const b=ids.map(id=>f.querySelector("[data-testid="+id+"]")); if(b.some(x=>!x))return false; const r=b.map(x=>x.getBoundingClientRect()); const same=(a,c)=>Math.abs(a-c)<1; return same(r[0].top,r[1].top)&&same(r[2].top,r[3].top)&&same(r[4].top,r[5].top)&&same(r[5].top,r[6].top)&&r[2].top>r[0].top&&r[4].top>r[2].top&&r.every(x=>same(x.height,r[0].height)&&x.height>=40)&&document.querySelectorAll("[data-testid=hint]").length===1&&!document.querySelector("[data-testid=threats],[data-testid=toggle-thinking-arrow]"); })()'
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

	pick_game xiangqi >/dev/null 2>&1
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
	expect "phone Choose profile fits beside the turn pill without overlap" "(() => { const a=document.querySelector('[data-testid=choose-profile]'); const t=document.querySelector('[data-testid=turn]'); if (!a || !t) return false; const r=a.getBoundingClientRect(); const q=t.getBoundingClientRect(); const overlap = !(r.right <= q.left + 1 || r.left >= q.right - 1 || r.bottom <= q.top + 1 || r.top >= q.bottom - 1); return !overlap && r.width > 30 && r.right <= window.innerWidth && a.scrollWidth <= a.clientWidth + 1 && ['Chọn hồ sơ','Choose profile'].includes(a.getAttribute('aria-label') || '') && a.getAttribute('title') === a.getAttribute('aria-label') && !!a.querySelector('svg') && a.textContent.trim() === '' && Math.abs(r.width - r.height) < 1 && Math.abs(r.height - document.querySelector('[data-testid=player-bar]').getBoundingClientRect().height) < 1; })()"
	ab set viewport 1024 1366 >/dev/null 2>&1
	pick_game chess >/dev/null 2>&1
	sleep 0.5


	ab set viewport 1280 800 >/dev/null 2>&1
	pick_game chess >/dev/null 2>&1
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
	expect "desktop keeps game picker, mode switch and opponent card" "$(visible '[data-testid=game-picker-trigger]') && $(visible '[data-testid=mode-bot]') && $(visible '[data-testid=choose-opponent]')"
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
	ab wait "[data-testid=game-picker]" >/dev/null 2>&1
	sleep 0.5
	expect "phone game picker opens full screen with every game tile" "(() => { const p=document.querySelector('[data-testid=game-picker]'); if (!p) return false; const r=p.getBoundingClientRect(); const tiles=[...p.querySelectorAll('.tile')]; return p.classList.contains('sheet') && Math.abs(r.left) <= 1 && Math.abs(r.top) <= 1 && Math.abs(r.width - window.innerWidth) <= 1 && Math.abs(r.height - window.innerHeight) <= 1 && tiles.map(t => t.dataset.testid).join(',') === 'game-chess,game-xiangqi,game-jieqi,game-gomoku,game-checkers,game-go' && tiles.every(t => t.getClientRects().length > 0); })()"
	ab click "[data-testid=game-xiangqi]" >/dev/null 2>&1
	sleep 0.9
	expect "picking a tile in the phone picker switches the game" "document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi' && !document.querySelector('[data-testid=game-picker]')"
	ab click "[data-testid=mobile-game-toggle]" >/dev/null 2>&1
	ab wait "[data-testid=game-picker]" >/dev/null 2>&1
	ab click "[data-testid=game-picker] .menu-close" >/dev/null 2>&1
	sleep 0.3
	expect "closing the picker keeps the game" "!document.querySelector('[data-testid=game-picker]') && document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi'"
	pick_game "$G0"
	sleep 0.9
	expect "the picker switches back to the first game" "document.querySelector('[data-testid=board-canvas]').dataset.game === '$G0' && !document.querySelector('[data-testid=game-picker]')"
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
	pick_game chess >/dev/null 2>&1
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

	pick_game xiangqi >/dev/null 2>&1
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
	pick_game chess >/dev/null 2>&1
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
	pick_game xiangqi >/dev/null 2>&1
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


	ab open "$BASE/" >/dev/null 2>&1
	ab set viewport 1280 800 >/dev/null 2>&1
	sleep 0.6
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
	sleep 0.6
	expect "fresh / shows the game chooser" "!!document.querySelector('[data-testid=game-chooser]') && !document.querySelector('[data-testid=board-canvas]') && document.querySelector('[data-testid=choose-chess]').textContent.includes('Cờ Vua') && document.querySelector('[data-testid=choose-xiangqi]').textContent.includes('Cờ Tướng')"
	expect "game chooser shows the app version in view" "(() => { const v=document.querySelector('[data-testid=app-version]'); return / \\d{4}\\.\\d{2}\\.\\d+-\\d{2}:\\d{2}$/.test(v.textContent) && v.getBoundingClientRect().bottom <= innerHeight; })()"
	expect "chooser has no page scrollbar at 1280x800" "document.documentElement.scrollHeight <= window.innerHeight + 1 && document.documentElement.scrollWidth <= window.innerWidth + 1"
	ab click "[data-testid=chooser-lang-en]" >/dev/null 2>&1
	sleep 0.4
	expect "chooser language toggle changes copy and URL lang" "document.querySelector('[data-testid=game-chooser] .lead').textContent.trim() === 'Choose a game' && new URLSearchParams(location.search).get('lang') === 'en' && document.querySelector('[data-testid=chooser-lang-en]').getAttribute('aria-pressed') === 'true'"
	ab click "[data-testid=chooser-lang-vi]" >/dev/null 2>&1
	sleep 0.4
	ab set viewport 1280 800 >/dev/null 2>&1
	sleep 0.3
	ab eval "(() => { const a=document.querySelector('[data-testid=choose-chess]'); const r=a.getBoundingClientRect(); a.dataset.box=[r.x,r.y,r.width,r.height].map(n=>Math.round(n*10)/10).join(','); })()" >/dev/null 2>&1
	ab hover "[data-testid=choose-chess]" >/dev/null 2>&1
	sleep 0.35
	expect "hovering one chooser tile dims the others and keeps its size" "(() => { const a=document.querySelector('[data-testid=choose-chess]'); const b=document.querySelector('[data-testid=choose-xiangqi]'); const r=a.getBoundingClientRect(); const box=[r.x,r.y,r.width,r.height].map(n=>Math.round(n*10)/10).join(','); const dimmed = Number(getComputedStyle(b).opacity) < 1 && Number(getComputedStyle(a).opacity) === 1; const rule = [...document.styleSheets].some(ss => { try { return [...ss.cssRules].some(r => r.cssText.includes('hover: hover') && r.cssText.includes('opacity: 0.7')); } catch { return false; } }); const hoverable = matchMedia('(hover: hover)').matches; return box === a.dataset.box && (hoverable ? dimmed : rule); })()"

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

	ab open "$BASE/?game=xiangqi&play=local&lang=vi" >/dev/null 2>&1
	sleep 0.5
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=board-host]" >/dev/null 2>&1
	play_move a3 a4
	expect "tap moves in xiangqi" "document.querySelector('[data-testid=move-history]').textContent.includes('兵九进一')"


	ab open "$BASE/?game=chess&play=local&lang=vi" >/dev/null 2>&1
	sleep 0.6
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=board-host]" >/dev/null 2>&1
	ab eval "(() => { const b=document.querySelector('[data-testid=board-host]'); const r=b.getBoundingClientRect(); b.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2,clientX:r.left+r.width/2,clientY:r.top+r.height/2})); })()" >/dev/null
	sleep 0.3
	ab click "[data-testid=quick-piece-style-merida]" >/dev/null 2>&1
	sleep 0.4
	expect "right-click opens the board style popover and a piece choice updates the URL" "!!document.querySelector('[data-testid=style-popover]') && !!document.querySelector('[data-testid=quick-chess-pieces]') && !!document.querySelector('[data-testid=quick-theme]') && location.search.includes('pieces=merida')"
	ab press Escape >/dev/null
	sleep 0.3
	expect "Escape closes the board style popover" "!document.querySelector('[data-testid=style-popover]')"

	axe_pages "chess|/?game=chess&play=local&lang=vi" "xiangqi|/?game=xiangqi&play=local&lang=vi" "chooser|/?choose=1&lang=vi"
	browser_end

step keep-game env -u KC_CPU node scripts/keep-game-check.mjs
