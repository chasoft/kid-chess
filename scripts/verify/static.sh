# shellcheck shell=bash
# Static checks: typecheck, lint (prettier, eslint, css guard), unit tests, build, file size and deploy files.
# Run with: ./scripts/verify.sh static

step typecheck npm run check
step lint npm run lint
step unit npm test
build_once

if [ "$BUILD_OK" -eq 1 ]; then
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
