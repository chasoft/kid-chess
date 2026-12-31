# shellcheck shell=bash
# Chooser: grid/list, language toggle and flags, columns, hover dim, remember choice.
# Run with: ./scripts/verify.sh chooser

browser_start chooser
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




	browser_end
