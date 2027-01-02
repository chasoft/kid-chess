# shellcheck shell=bash
# Progress: empty dashboard, finished game summary, replay, saved games, progress replay.
# Run with: ./scripts/verify.sh progress

browser_start progress
	# Progress needs an active profile; a fresh browser has none.
	ab click ".rail a[href='/profiles'], .rail a[href^='/profiles?']" >/dev/null 2>&1
	ab wait "[data-testid=new-profile]" >/dev/null 2>&1
	ab click "[data-testid=new-profile]" >/dev/null 2>&1
	ab fill "[data-testid=profile-name]" "Alex" >/dev/null 2>&1
	ab click "[data-testid=save-profile]" >/dev/null 2>&1
	ab wait "[data-testid=profile-Alex]" >/dev/null 2>&1
	ab click ".rail a[href='/progress'], .rail a[href^='/progress?']" >/dev/null 2>&1
	ab wait "[data-testid=progress-stats]" >/dev/null 2>&1
	expect "progress page renders" "!!document.querySelector('[data-testid=progress-stats]')"

	NOSCROLL="document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"
	expect "progress shows a Road to Dad tile for each game" "document.querySelectorAll('[data-testid=ladders] .tile').length === 8"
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
	pick_game chess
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
	expect "result dialog offers Review game and New game" "!!document.querySelector('[data-testid=post-game] [data-testid=review-game]') && !!document.querySelector('[data-testid=post-game] [data-testid=summary-new]')"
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
	ab click "[data-testid=replay-first]" >/dev/null 2>&1; sleep 0.3
	ab click "[data-testid=replay-next]" >/dev/null 2>&1; sleep 0.3
	expect "replay first then next reaches ply 1" "document.querySelector('[data-testid=replay]')?.dataset.ply === '1'"
	ab click "[data-testid=replay-prev]" >/dev/null 2>&1; sleep 0.3
	expect "replay prev steps back" "document.querySelector('[data-testid=replay]')?.dataset.ply === '0'"
	expect "replay keyboard navigation respects focused controls and dialogs" '(async () => { const r=document.querySelector('"'"'[data-testid=replay]'"'"'), close=document.querySelector('"'"'[data-testid=replay-close]'"'"'); const send=async(el,key,opts={})=>{const e=new KeyboardEvent('"'"'keydown'"'"',{key,bubbles:true,cancelable:true,...opts});el.dispatchEvent(e);await new Promise(r=>setTimeout(r,30));return e.defaultPrevented;}; let ok=true; close.focus({preventScroll:true}); for(const [el,key,ply] of [[close,'"'"'End'"'"','"'"'4'"'"'],[close,'"'"'ArrowLeft'"'"','"'"'3'"'"'],[close,'"'"'Home'"'"','"'"'0'"'"'],[close,'"'"'ArrowRight'"'"','"'"'1'"'"'],[r.querySelector('"'"'[data-testid=replay-next]'"'"'),'"'"'ArrowRight'"'"','"'"'2'"'"'],[close,'"'"'ArrowLeft'"'"','"'"'1'"'"']]) ok=(await send(el,key)) && r.dataset.ply===ply && ok; const ignore=async(el,key='"'"'ArrowRight'"'"',opts={})=>{ok=!(await send(el,key,opts)) && r.dataset.ply==='"'"'1'"'"' && ok;}; await ignore(close,'"'"'ArrowRight'"'"',{shiftKey:true}); await ignore(close,'"'"'a'"'"'); for(const tag of ['"'"'input'"'"','"'"'textarea'"'"','"'"'div'"'"']){const el=document.createElement(tag);if(tag==='"'"'div'"'"')el.setAttribute('"'"'contenteditable'"'"','"'"'true'"'"');r.append(el);el.focus({preventScroll:true});await ignore(el);el.remove();} const d=document.createElement('"'"'div'"'"');d.setAttribute('"'"'role'"'"','"'"'dialog'"'"');d.textContent='"'"'Test'"'"';r.append(d);await ignore(close);d.remove(); return ok; })()'
	expect "review renders eval graph with quality dots" "document.querySelectorAll('[data-testid=replay] [data-testid=eval-graph] [data-quality]').length >= 3"
	# Tapping a quality count lists those moves; Fool's mate always has at least one.
	ab eval "document.querySelector('[data-testid^=replay-quality-]:not(:disabled)').click()" >/dev/null 2>&1; sleep 0.4
	expect "quality count lists its moves and jumps to one" "(() => { const pill=document.querySelector('[data-testid^=replay-quality-][aria-pressed=true]'), moves=[...document.querySelectorAll('[data-testid=replay-quality-moves] button')]; return !!pill && moves.length === Number(pill.textContent.match(/\d+/)[0]) && moves.some(m => m.dataset.ply === document.querySelector('[data-testid=replay]').dataset.ply) && document.querySelectorAll('[data-testid=replay] [data-testid=eval-graph] [data-quality]').length === moves.length; })()"
	expect "no outer page scrollbar in review (1280x800)" "$NOSCROLL"
	ab set viewport 390 844 >/dev/null 2>&1; sleep 0.6
	expect "no outer page scrollbar in review (phone)" "$NOSCROLL"
	ab set viewport 1280 800 >/dev/null 2>&1; sleep 0.4
	ab click "[data-testid=replay-close]" >/dev/null 2>&1; sleep 0.4
	# The result card floats over every page until it is dismissed.
	ab click "[data-testid=post-game-hide]" >/dev/null 2>&1; sleep 0.3

	ab click ".rail a[href='/progress'], .rail a[href^='/progress?']" >/dev/null 2>&1
	ab wait "[data-testid=saved-game]" >/dev/null 2>&1
	expect "saved game listed with result and accuracy" "(() => { const r=document.querySelector('[data-testid=saved-game]'); return !!r && !!r.querySelector('.res-badge') && r.dataset.mode === 'local'; })()"
	expect "progress counts the finished game" "document.querySelector('[data-testid=progress-stats]').textContent.replace(/\s+/g,' ').includes('1')"
	expect "accuracy trend renders" "!!document.querySelector('[data-testid=accuracy-trend]')"
	expect "challenge card shows the game played last with its six levels" "document.querySelector('[data-testid=beat-dad]').dataset.game === 'chess' && document.querySelectorAll('[data-testid=beat-dad] .badge-lvl').length === 6 && !!document.querySelector('[data-testid=ladder-play-chess]')"
	ab click "[data-testid=filter-xiangqi]" >/dev/null 2>&1; sleep 0.3
	expect "xiangqi chip scopes the challenge, stats and games" "document.querySelector('[data-testid=beat-dad]').dataset.game === 'xiangqi' && document.querySelector('[data-testid=kpi-games] b').textContent === '0' && document.querySelectorAll('[data-testid=saved-game]').length === 0 && !document.querySelector('[data-testid=ladders]')"
	ab click "[data-testid=filter-all]" >/dev/null 2>&1; sleep 0.3
	ab click "[data-testid=ladders] [data-testid=ladder-go]" >/dev/null 2>&1; sleep 0.3
	expect "a Road to Dad tile selects its game" "document.querySelector('[data-testid=filter-go]').getAttribute('aria-pressed') === 'true' && document.querySelector('[data-testid=beat-dad]').dataset.game === 'go'"
	ab click "[data-testid=filter-all]" >/dev/null 2>&1; sleep 0.3
	ab click "[data-testid=replay-game]" >/dev/null 2>&1
	ab wait "[data-testid=replay] [data-testid=board-canvas]" >/dev/null 2>&1
	sleep 1
	ab click "[data-testid=replay-next]" >/dev/null 2>&1; sleep 0.4
	expect "progress replay steps on the PixiJS board" "document.querySelector('[data-testid=replay]')?.dataset.ply === '1' && !!document.querySelector('[data-testid=replay] [data-testid=board-canvas]')"
	expect "progress replay renders eval graph" "!!document.querySelector('[data-testid=replay] [data-testid=eval-graph] svg')"
	expect "game review sums up the game in one sentence" "!!document.querySelector('[data-testid=replay-story]')?.textContent.trim()"
	for vp in "1280 800" "820 1180" "390 844"; do
		ab set viewport $vp >/dev/null 2>&1; sleep 0.6
		expect "no outer page scrollbar in replay (${vp% *})" "$NOSCROLL"
	done
	ab set viewport 1280 800 >/dev/null 2>&1
	ab click "[data-testid=replay-close]" >/dev/null 2>&1; sleep 0.4
	expect "closing replay returns to the dashboard" "!!document.querySelector('[data-testid=saved-games]')"



	# One page scroll at every size: Play is in view, and the last card can be reached.
	for vp in "390 844" "360 740" "820 1180" "1024 768" "1280 800"; do
		ab set viewport $vp >/dev/null 2>&1; sleep 0.5
		ab eval "document.querySelector('[data-testid=progress-page]').scrollTop = 0" >/dev/null 2>&1
		expect "Play is visible without scrolling ($vp)" "(() => { const r=document.querySelector('[data-testid^=ladder-play-]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()"
		expect "the whole page scrolls to the last card ($vp)" "(() => { const p=document.querySelector('[data-testid=progress-page]'); p.scrollTop=1e5; const bottom=Math.max(...[...p.querySelectorAll('.card')].filter(c=>c.getClientRects().length).map(c=>c.getBoundingClientRect().bottom)); const ok=bottom <= p.getBoundingClientRect().bottom + 1; p.scrollTop=0; return ok; })()"
		expect "no sideways or outer page scroll ($vp)" "(() => { const p=document.querySelector('[data-testid=progress-page]'); return p.scrollWidth <= p.clientWidth && $NOSCROLL; })()"
	done

	axe_pages "progress|/progress" "progress-vi|/progress?lang=vi"
	browser_end
