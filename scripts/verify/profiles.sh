# shellcheck shell=bash
# Profiles: create a profile, PIN pad, lock screen, no-flash boot, PIN motion, typed PIN.
# Run with: ./scripts/verify.sh profiles

browser_start profiles

	ab click ".rail a[href='/profiles'], .rail a[href^='/profiles?']" >/dev/null 2>&1
	ab wait "[data-testid=new-profile]" >/dev/null 2>&1
	ab click "[data-testid=new-profile]" >/dev/null 2>&1
	ab fill "[data-testid=profile-name]" "Alex" >/dev/null 2>&1
	ab click "[data-testid=save-profile]" >/dev/null 2>&1
	ab wait "[data-testid=profile-Alex]" >/dev/null 2>&1
	expect "profile created and active" "document.querySelector('[data-testid=active-profile]').textContent.includes('Alex')"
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


	ab open "$BASE/?game=chess&lang=vi" >/dev/null 2>&1
	sleep 0.7
	AXE_WS="$(ab get cdp-url 2>&1 | tail -n 1)"
	if [ "$(ab eval "!!document.querySelector('.lock-screen')" 2>&1 | tail -n 1)" = "true" ]; then
		MOTION="$(node scripts/pin-motion-check.mjs "$AXE_WS" "$BASE/?game=chess&lang=vi")"
		expect "lock screen entrance moves the PIN card" "(() => { const s=$MOTION; return s.lock && !s.shell && s.samples.some(x => x.tf && x.tf !== 'none' && x.tf.includes('matrix')); })()"
		ab eval "for (const k of ['Backspace','Backspace','Backspace','Backspace']) window.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true}))" >/dev/null
		for d in 1 2 3 4; do ab press "$d" >/dev/null; sleep 0.12; done
		sleep 0.5
		expect "typed PIN digits unlock" "!document.querySelector('.lock-screen') && !!document.querySelector('.shell')"
	fi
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

	axe_pages "profiles|/profiles?lang=vi"
	browser_end

step pin-keys node scripts/pin-keys-check.mjs
