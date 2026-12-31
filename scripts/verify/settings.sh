# shellcheck shell=bash
# Settings: language, color mode, theme, piece and board styles, URL config params, settings tabs, fun UI colors.
# Run with: ./scripts/verify.sh settings

browser_start settings
	expect "profile without a PIN loads normally and removes the boot loader" "!document.getElementById('boot-loader') && !!document.querySelector('.shell') && !document.querySelector('.lock-screen')"
	expect "default language is Vietnamese (html lang=vi)" "document.documentElement.lang === 'vi' && localStorage.getItem('kid-chess-locale') !== 'en'"
	expect "default Vietnamese UI labels are visible" "(() => { const rail=[...document.querySelectorAll('.rail-item span')].map(x => x.textContent.trim()).join('|'); const sign=document.querySelector('[data-testid=choose-profile]'); return rail === 'Chơi|Thư viện|Tiến bộ|Hồ sơ|Cài đặt' && (!sign || sign.getAttribute('aria-label') === 'Chọn hồ sơ') && document.querySelector('[data-testid=game-picker-trigger]').textContent.includes('Cờ Vua'); })()"
	expect "default appearance resolves to a light or dark mode" "['light','dark'].includes(document.documentElement.dataset.resolvedMode) && document.documentElement.dataset.colorMode === 'system'"
	ab click ".rail a[href='/settings'], .rail a[href^='/settings?']" >/dev/null 2>&1
	ab click "[data-testid=settings-tab-general]" >/dev/null 2>&1
	ab wait "[data-testid=locale-en]" >/dev/null 2>&1
	sleep 0.4
	expect "settings shows Language picker" "!!document.querySelector('[data-testid=language-section] [data-testid=locale-vi]')"
	expect "settings shows the version from /version.json" "fetch('/version.json').then(r => r.json()).then(b => /^\\d{4}\\.\\d{2}\\.\\d+-\\d{2}:\\d{2}$/.test(b.version) && document.querySelector('[data-testid=app-version]').textContent.endsWith(' ' + b.version))"
	ab click "[data-testid=settings-tab-engines]" >/dev/null 2>&1
	expect "settings shows details for both engines" "['chess','xiangqi'].every(g => { const e=document.querySelector('[data-testid=engine-info-'+g+']'); return !!e && /\\d+\\.\\d+\\.\\d+ /.test(e.textContent) && /\\d MB/.test(e.textContent) && ['threads','single'].includes(e.querySelector('[data-mode]').dataset.mode) && !!e.querySelector('[data-saved]'); })"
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
	expect "dark mode sets data-resolved-scheme=dark and a dark theme-color" "document.documentElement.dataset.resolvedMode === 'dark' && document.documentElement.dataset.colorMode === 'dark' && document.querySelector('meta[name=theme-color]').getAttribute('content') === '#1b202b'"
	ab click "[data-testid=color-mode-light]" >/dev/null 2>&1
	sleep 0.4
	expect "light mode sets data-resolved-mode=light, a light theme-color, and a lighter body than dark" "(() => { const lum = c => { const m = c.match(/\d+/g).map(Number); return m[0] + m[1] + m[2]; }; const light = getComputedStyle(document.body).backgroundColor; const card = getComputedStyle(document.querySelector('.card')).backgroundColor; return document.documentElement.dataset.resolvedMode === 'light' && document.querySelector('meta[name=theme-color]').getAttribute('content') === '#ffffff' && lum(light) > lum('$DARK_BG') && lum(card) > 600; })()"
	ab click "[data-testid=color-mode-dark]" >/dev/null 2>&1
	sleep 0.3
	ab reload >/dev/null 2>&1
	ab wait "[data-testid=color-mode-dark]" >/dev/null 2>&1
	sleep 0.6
	expect "dark mode persists across reload" "document.documentElement.dataset.colorMode === 'dark' && document.documentElement.dataset.resolvedMode === 'dark' && localStorage.getItem('kid-chess-color-mode') === 'dark' && document.querySelector('[data-testid=color-mode-dark]').getAttribute('aria-pressed') === 'true'"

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
	pick_game xiangqi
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


	ab open "$BASE/?game=xiangqi&scheme=dark&lang=en" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.8
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	expect "param URL restores xiangqi, dark mode and English" "document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi' && document.documentElement.dataset.resolvedMode === 'dark' && document.documentElement.lang === 'en' && location.search.includes('game=xiangqi')"
	ab reload >/dev/null 2>&1
	sleep 1
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	expect "reload keeps the param URL config" "document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi' && document.documentElement.dataset.resolvedMode === 'dark' && document.documentElement.lang === 'en' && location.search.includes('game=xiangqi') && location.search.includes('scheme=dark') && location.search.includes('lang=en')"

	ab click ".rail a[href='/settings'], .rail a[href^='/settings?']" >/dev/null 2>&1
	ab click "[data-testid=settings-tab-general]" >/dev/null 2>&1
	ab wait "[data-testid=locale-en]" >/dev/null 2>&1
	sleep 0.4
	expect "nav to Settings keeps config params" "location.pathname === '/settings' && location.search.includes('game=xiangqi') && location.search.includes('scheme=dark') && location.search.includes('lang=en')"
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
	expect "nav to Profiles keeps config params" "location.pathname === '/profiles' && location.search.includes('scheme=dark') && location.search.includes('pieces=merida')"

	ab click ".rail-item[href='/'], .rail-item[href^='/?']" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.5
	expect "nav back to Play keeps config params" "location.pathname === '/' && location.search.includes('game=xiangqi') && document.querySelector('[data-testid=board-canvas]').dataset.game === 'xiangqi'"
	ab click "[data-testid=flip]" >/dev/null 2>&1
	sleep 0.4
	expect "flip writes flip into the URL" "location.search.includes('flip=1') && document.querySelector('[data-testid=board-canvas]').dataset.flipped === 'true'"
	ab open "$BASE/settings?game=chess&lang=en" >/dev/null 2>&1
	ab wait "[data-testid=board-display-setting]" >/dev/null 2>&1
	expect "settings thinking arrow defaults on" "document.querySelector('[data-testid=toggle-thinking-arrow]')?.checked === true"
	ab click "[data-testid=threats]" >/dev/null 2>&1
	sleep 0.3
	expect "threats toggle writes threats into the URL" "location.search.includes('threats=1')"
	ab click "[data-testid=toggle-thinking-arrow]" >/dev/null 2>&1
	sleep 0.3
	expect "thinking arrow toggle writes think into the URL" "location.search.includes('think=0')"
	ab open "$BASE/settings?game=jieqi&lang=en" >/dev/null 2>&1
	ab wait "[data-testid=board-display-setting]" >/dev/null 2>&1
	expect "jieqi settings still list threats, the thinking arrow and coordinates" "!!document.querySelector('[data-testid=threats]') && !!document.querySelector('[data-testid=toggle-thinking-arrow]') && !!document.querySelector('[data-testid=toggle-coords]')"
	ab open "$BASE/settings?game=gomoku&lang=en" >/dev/null 2>&1
	ab wait "[data-testid=language-section]" >/dev/null 2>&1
	expect "gomoku settings list coordinates and which games they apply to" "!!document.querySelector('[data-testid=toggle-coords]') && !!document.querySelector('[data-testid=applies-coords]') && document.querySelector('[data-testid=applies-coords]').textContent.includes('Gomoku')"
	ab wait "[data-testid=toggle-coords]" >/dev/null 2>&1
	expect "gomoku settings default to no coordinates and a board background" "document.querySelector('[data-testid=toggle-coords]')?.checked === false && document.querySelector('[data-testid=board-background-on]')?.checked === true"
	ab click "[data-testid=toggle-coords]" >/dev/null 2>&1
	sleep 0.3
	expect "coordinate setting writes coords into the URL" "new URLSearchParams(location.search).get('coords') === '1'"
	ab click "[data-testid=board-background-off]" >/dev/null 2>&1
	sleep 0.3
	expect "board background setting writes boardbg into the URL" "new URLSearchParams(location.search).get('boardbg') === '0' && document.querySelector('[data-testid=board-background-off]')?.checked === true"
	ab click "[data-testid=toggle-coords]" >/dev/null 2>&1
	sleep 0.3
	ab click "[data-testid=board-background-on]" >/dev/null 2>&1
	sleep 0.3
	expect "gomoku board settings can return to defaults" "!new URLSearchParams(location.search).has('coords') && !new URLSearchParams(location.search).has('boardbg')"
	ab open "$BASE/?game=nope&level=99&lang=zz&scheme=purple" >/dev/null 2>&1
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.6
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then pin 1 2 3 4; fi
	expect "invalid params fall back instead of breaking the app" "!!document.querySelector('[data-testid=board-canvas]') && ['chess','xiangqi'].includes(document.querySelector('[data-testid=board-canvas]').dataset.game) && ['en','vi'].includes(document.documentElement.lang)"



	# Each game chip uses its own catalog colour and meets WCAG AA (4.5) on its tint.
	ab open "$BASE/settings?lang=en&tab=general" >/dev/null 2>&1
	ab wait "[data-testid=applies-coords]" >/dev/null 2>&1
	sleep 0.4
	CHIP_CONTRAST="(() => {
		const parse = (c) => {
			const srgb = c.match(/color\\(srgb\\s+([0-9.]+)\\s+([0-9.]+)\\s+([0-9.]+)/);
			if (srgb) return [+srgb[1]*255, +srgb[2]*255, +srgb[3]*255];
			const m = c.match(/[0-9.]+/g);
			return m ? m.slice(0,3).map(Number) : null;
		};
		const lin = (v) => { v/=255; return v<=0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4; };
		const lum = (rgb) => 0.2126*lin(rgb[0])+0.7152*lin(rgb[1])+0.0722*lin(rgb[2]);
		const ratio = (a,b) => { const L1=lum(a), L2=lum(b); return (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05); };
		const chips = [...document.querySelectorAll('.game-chip')];
		const by = {};
		for (const chip of chips) {
			const game = chip.dataset.game;
			const cs = getComputedStyle(chip);
			const fg = parse(cs.color);
			const bg = parse(cs.backgroundColor);
			if (!game || !fg || !bg) return 'parse ' + game + ' ' + cs.color + ' ' + cs.backgroundColor;
			const key = fg.map(n=>Math.round(n)).join(',');
			if (by[game] && by[game] !== key) return 'mismatch ' + game;
			by[game] = key;
			if (ratio(fg, bg) < 4.5) return game + ' ' + ratio(fg, bg).toFixed(2);
			if (cs.borderRadius !== '4px') return 'radius ' + cs.borderRadius;
		}
		const games = Object.keys(by);
		const colors = new Set(Object.values(by));
		if (games.length !== 6 || colors.size !== 6) return 'games ' + games.join(',') + ' colors ' + colors.size;
		return true;
	})()"
	for combo in "light classic-wood" "light sunny-meadow" "light ocean-splash" "dark classic-wood" "dark space-explorer" "dark dark-neon"; do
		scheme=${combo% *}; theme=${combo#* }
		ab open "$BASE/settings?lang=en&tab=general&scheme=$scheme&theme=$theme" >/dev/null 2>&1
		ab wait "[data-testid=applies-coords]" >/dev/null 2>&1
		sleep 0.4
		expect "game chips have distinct colours and AA contrast ($scheme $theme)" "$CHIP_CONTRAST"
	done


	ab open "$BASE/settings?lang=en&tab=general&scheme=light" >/dev/null 2>&1
	ab wait "[data-testid=applies-idea] .game-chip[data-game=chess]" >/dev/null 2>&1
	sleep 0.4
	ab hover "[data-testid=applies-idea] .game-chip[data-game=chess]" >/dev/null 2>&1
	sleep 0.3
	expect "hovering a Chess chip highlights every Chess chip and dims Go" "(() => { const chess=[...document.querySelectorAll('.game-chip[data-game=chess]')]; const go=document.querySelector('.game-chip[data-game=go]'); if (chess.length < 2 || !go) return false; const lit=chess.every(c => { const cs=getComputedStyle(c); return cs.opacity === '1' && cs.boxShadow !== 'none'; }); return lit && getComputedStyle(go).opacity === '0.5'; })()"

	axe_pages "settings|/settings?lang=vi"
	browser_end

step settings-tabs env -u KC_CPU node scripts/settings-tabs-check.mjs
step fun-ui env -u KC_CPU node scripts/fun-ui-serve.mjs
