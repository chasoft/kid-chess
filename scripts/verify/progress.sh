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
	expect "progress shows Beat Dad ladder badges" "document.querySelectorAll('[data-testid=beat-dad] .badge-lvl').length === 36"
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
	ab click "[data-testid=replay-ply-1]" >/dev/null 2>&1; sleep 0.3
	expect "clicking a move jumps to that ply" "document.querySelector('[data-testid=replay]')?.dataset.ply === '1'"
	ab click "[data-testid=replay-prev]" >/dev/null 2>&1; sleep 0.3
	expect "replay prev steps back" "document.querySelector('[data-testid=replay]')?.dataset.ply === '0'"
	expect "replay keyboard navigation respects focused controls and dialogs" '(async () => { const r=document.querySelector('"'"'[data-testid=replay]'"'"'), list=document.querySelector('"'"'[data-testid=replay-moves]'"'"'), close=document.querySelector('"'"'[data-testid=replay-close]'"'"'); const send=async(el,key,opts={})=>{const e=new KeyboardEvent('"'"'keydown'"'"',{key,bubbles:true,cancelable:true,...opts});el.dispatchEvent(e);await new Promise(r=>setTimeout(r,30));return e.defaultPrevented;}; let ok=true; list.focus({preventScroll:true}); for(const [el,key,ply] of [[close,'"'"'End'"'"','"'"'4'"'"'],[close,'"'"'ArrowLeft'"'"','"'"'3'"'"'],[list,'"'"'Home'"'"','"'"'0'"'"'],[list,'"'"'ArrowRight'"'"','"'"'1'"'"'],[list.querySelector('"'"'button'"'"'),'"'"'ArrowRight'"'"','"'"'2'"'"'],[list,'"'"'ArrowLeft'"'"','"'"'1'"'"']]) ok=(await send(el,key)) && r.dataset.ply===ply && ok; const ignore=async(el,key='"'"'ArrowRight'"'"',opts={})=>{ok=!(await send(el,key,opts)) && r.dataset.ply==='"'"'1'"'"' && ok;}; await ignore(list,'"'"'ArrowRight'"'"',{shiftKey:true}); await ignore(close,'"'"'a'"'"'); for(const tag of ['"'"'input'"'"','"'"'textarea'"'"','"'"'div'"'"']){const el=document.createElement(tag);if(tag==='"'"'div'"'"')el.setAttribute('"'"'contenteditable'"'"','"'"'true'"'"');r.append(el);el.focus({preventScroll:true});await ignore(el);el.remove();} const d=document.createElement('"'"'div'"'"');d.setAttribute('"'"'role'"'"','"'"'dialog'"'"');d.textContent='"'"'Test'"'"';r.append(d);await ignore(close);d.remove(); list.focus({preventScroll:true}); const a=list.querySelector('"'"'[aria-current=step]'"'"').getBoundingClientRect(),l=list.getBoundingClientRect(); return ok && a.top>=l.top-1 && a.bottom<=l.bottom+1; })()'
	expect "review renders eval graph with quality dots" "document.querySelectorAll('[data-testid=replay] [data-testid=eval-graph] [data-quality]').length >= 3"
	# Tapping a quality count lists those moves; Fool's mate always has at least one.
	ab eval "document.querySelector('[data-testid^=replay-quality-]:not(:disabled)').click()" >/dev/null 2>&1; sleep 0.4
	expect "quality count lists its moves and jumps to one" "(() => { const pill=document.querySelector('[data-testid^=replay-quality-][aria-pressed=true]'), moves=[...document.querySelectorAll('[data-testid=replay-quality-moves] button')]; return !!pill && moves.length === Number(pill.textContent.match(/\d+/)[0]) && moves.some(m => m.dataset.ply === document.querySelector('[data-testid=replay]').dataset.ply) && document.querySelectorAll('[data-testid=replay] [data-testid=eval-graph] [data-quality]').length === moves.length; })()"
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
	# Five games no longer fit the segmented filter on desktop, so it becomes the game picker.
	if [ "$(ab eval "!!document.querySelector('[data-testid=filter-xiangqi]')" 2>&1 | tail -n 1)" = "true" ]; then
		ab click "[data-testid=filter-xiangqi]" >/dev/null 2>&1
	else
		ab click "[data-testid=progress-filter-picker]" >/dev/null 2>&1; sleep 0.3
		ab click "[data-testid=game-xiangqi]" >/dev/null 2>&1
	fi
	sleep 0.3
	expect "xiangqi filter hides the chess game" "document.querySelectorAll('[data-testid=saved-game]').length === 0"
	if [ "$(ab eval "!!document.querySelector('[data-testid=filter-all]')" 2>&1 | tail -n 1)" = "true" ]; then
		ab click "[data-testid=filter-all]" >/dev/null 2>&1
	else
		ab click "[data-testid=progress-filter-picker]" >/dev/null 2>&1; sleep 0.3
		ab click "[data-testid=game-all]" >/dev/null 2>&1
	fi
	sleep 0.3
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



	# Narrow Progress: each section is a tab, and ?section= survives reload.
	ab set viewport 390 844 >/dev/null 2>&1; sleep 0.6
	ab open "$BASE/progress" >/dev/null 2>&1
	ab wait "[data-testid=progress-tabs]" >/dev/null 2>&1
	sleep 0.6
	expect "narrow progress shows section tabs" "getComputedStyle(document.querySelector('[data-testid=progress-tabs]')).display !== 'none' && document.querySelectorAll('[data-testid=progress-tabs] [role=tab]').length === 4"
	expect "narrow progress starts on training" "document.querySelector('[data-testid=progress-page]').dataset.section === 'training' && getComputedStyle(document.querySelector('[data-testid=progress-stats]')).display !== 'none' && getComputedStyle(document.querySelector('[data-testid=beat-dad]')).display === 'none'"
	ab click "[data-testid=progress-tab-road]" >/dev/null 2>&1; sleep 0.4
	expect "road tab shows only Road to Dad" "location.search.includes('section=road') && document.querySelector('[data-testid=progress-page]').dataset.section === 'road' && getComputedStyle(document.querySelector('[data-testid=beat-dad]')).display !== 'none' && getComputedStyle(document.querySelector('[data-testid=progress-stats]')).display === 'none'"
	ab click "[data-testid=progress-tab-chart]" >/dev/null 2>&1; sleep 0.4
	expect "chart tab shows only the progress chart" "location.search.includes('section=chart') && getComputedStyle(document.querySelector('[data-testid=progress-chart]')).display !== 'none' && getComputedStyle(document.querySelector('[data-testid=beat-dad]')).display === 'none'"
	ab click "[data-testid=progress-tab-recent]" >/dev/null 2>&1; sleep 0.4
	expect "recent tab shows only recent games" "location.search.includes('section=recent') && getComputedStyle(document.querySelector('[data-testid=saved-games]')).display !== 'none' && getComputedStyle(document.querySelector('[data-testid=progress-chart]')).display === 'none'"
	ab click "[data-testid=progress-tab-road]" >/dev/null 2>&1; sleep 0.4
	ab reload >/dev/null 2>&1
	ab wait "[data-testid=progress-tabs]" >/dev/null 2>&1
	sleep 0.6
	expect "section=road persists across reload" "location.search.includes('section=road') && document.querySelector('[data-testid=progress-page]').dataset.section === 'road' && getComputedStyle(document.querySelector('[data-testid=beat-dad]')).display !== 'none'"

	# Long tab content must scroll inside the selected panel, with the tab bar staying put.
	for vp in "390 844" "360 740"; do
		ab set viewport $vp >/dev/null 2>&1; sleep 0.5
		ab click "[data-testid=progress-tab-road]" >/dev/null 2>&1; sleep 0.4
		expect "road tab overflows and is the scroll container (${vp% *})" "(() => { const road=document.querySelector('[data-testid=beat-dad]'); const tabs=document.querySelector('[data-testid=progress-tabs]'); const oy=getComputedStyle(road).overflowY; return road.scrollHeight > road.clientHeight && (oy === 'auto' || oy === 'scroll') && tabs.getBoundingClientRect().bottom <= road.getBoundingClientRect().top + 1; })()"
		ab eval "document.querySelector('[data-testid=beat-dad]').scrollTop = 0" >/dev/null 2>&1
		ab eval "document.querySelector('[data-testid=beat-dad]').scrollTop = 9999" >/dev/null 2>&1
		sleep 0.2
		expect "road tab scrolls and reveals the Go row (${vp% *})" "(() => { const road=document.querySelector('[data-testid=beat-dad]'); const go=document.querySelector('[data-testid=ladder-go]'); const rr=road.getBoundingClientRect(); const gr=go.getBoundingClientRect(); return road.scrollTop > 0 && gr.top >= rr.top - 1 && gr.bottom <= rr.bottom + 1; })()"
		for tab in training chart recent; do
			ab click "[data-testid=progress-tab-$tab]" >/dev/null 2>&1; sleep 0.3
			expect "$tab tab panel can scroll when content is long (${vp% *})" "(() => { const map={training:'progress-stats',chart:'progress-chart',recent:'saved-games'}; const el=document.querySelector('[data-testid='+map['$tab']+']'); const oy=getComputedStyle(el).overflowY; const before=el.scrollTop; el.scrollTop=9999; const moved=el.scrollHeight <= el.clientHeight || el.scrollTop > before || el.scrollTop > 0; el.scrollTop=0; return (oy === 'auto' || oy === 'scroll') && getComputedStyle(el).minHeight === '0px' && moved; })()"
		done
	done
	ab set viewport 390 844 >/dev/null 2>&1; sleep 0.4
	ab click "[data-testid=progress-tab-road]" >/dev/null 2>&1; sleep 0.3

	expect "no outer page scrollbar on narrow progress tabs" "$NOSCROLL"
	ab set viewport 1280 800 >/dev/null 2>&1; sleep 0.5
	expect "desktop progress hides section tabs" "getComputedStyle(document.querySelector('[data-testid=progress-tabs]')).display === 'none' && getComputedStyle(document.querySelector('[data-testid=beat-dad]')).display !== 'none' && getComputedStyle(document.querySelector('[data-testid=progress-stats]')).display !== 'none'"

	axe_pages "progress|/progress?lang=vi"
	browser_end
