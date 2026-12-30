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


	axe_pages "progress|/progress?lang=vi"
	browser_end
