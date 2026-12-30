# shellcheck shell=bash
# Performance: play responsiveness and page-switch timing with the CPU throttled 4x and 6x.
# Run with: ./scripts/verify.sh perf

# Speed numbers only mean something when the CPU can clock up; a nearly empty battery held it at 400 MHz.
LOAD_PIDS=()
for i in 1 2 3 4; do timeout 2 bash -c 'while true; do :; done' & LOAD_PIDS+=("$!"); done
PEAK=0
for s in 1 2 3; do sleep 0.7; F="$(cat /sys/devices/system/cpu/cpu*/cpufreq/scaling_cur_freq 2>/dev/null | sort -n | tail -n 1)"; [ -n "$F" ] && [ "$F" -gt "$PEAK" ] && PEAK="$F"; done
wait "${LOAD_PIDS[@]}"
if [ "$PEAK" -gt 0 ] && [ "$PEAK" -lt 2000000 ]; then
	RESULTS+=("FAIL machine throttled, speed results invalid (peak CPU $((PEAK / 1000)) MHz)"); echo "FAIL machine throttled, speed results invalid (peak CPU $((PEAK / 1000)) MHz)"; FAILED=1
fi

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

# Reruns the keep-game flow, then measures navigation timing.
step keep-game-nav env -u KC_CPU KC_NAV_PERF=1 node scripts/keep-game-check.mjs
