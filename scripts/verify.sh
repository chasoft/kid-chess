#!/usr/bin/env bash
# Verify aChess by area. Each area sets up its own state and can run alone.
# Usage: ./scripts/verify.sh <area...> | all | --list
set -uo pipefail
cd "$(dirname "$0")/.."

AREAS=(static settings profiles play chooser progress library engine update perf annotate jieqi mirror gomoku checkers go othello shogi backgammon)

describe() {
	case "$1" in
		static) echo "typecheck, lint, unit tests, build, file size" ;;
		settings) echo "language, appearance, styles, URL config, settings sections, fun UI" ;;
		profiles) echo "profiles, PIN, lock screen, PIN motion and keys" ;;
		play) echo "board, moves, bot, inspector, mobile layout, keep game" ;;
		chooser) echo "game chooser: grid/list, language toggle, columns, hover dim, remembered game" ;;
		progress) echo "dashboard, post-game summary, replay, saved games" ;;
		library) echo "shelves, books, reader, offline" ;;
		engine) echo "engine start, doctor, recovery, status bar" ;;
		update) echo "service worker, version switching, deploy safety, startup" ;;
		perf) echo "play responsiveness and page-switch timing at 4x and 6x CPU throttle" ;;
		annotate) echo "annotation mode: arrows and marks on chess and xiangqi boards" ;;
		jieqi) echo "Cờ Úp: choose the game, move and reveal, computer reply, undo, reload keeps the game" ;;
		mirror) echo "Mirror combined with Flip: chess, xiangqi and jieqi moves and annotations" ;;
		gomoku) echo "Cờ ca rô (Gomoku): place stones, Rapfi reply, undo, hint, reload, five in a row, Progress" ;;
		checkers) echo "Checkers (Cờ Đam): move, engine reply, forced capture, undo, hint, reload, 10×10 rules" ;;
		go) echo "Go (Cờ Vây): place a stone, KataGo reply, pass, resign, scoring, 13×13" ;;
		othello) echo "Othello (Cờ Lật): place a disc, Edax reply, undo, reload, disc count, game over" ;;
		shogi) echo "Shogi (Cờ Shogi): move, Fairy-Stockfish reply, undo, reload, promote, drop from hand" ;;
		backgammon) echo "Backgammon: 24-point board, dice, move, bot reply, within-turn undo, reload keeps dice" ;;
	esac
}

usage() {
	echo "Usage: ./scripts/verify.sh <area...> | all | --list"
	echo "Areas:"
	for a in "${AREAS[@]}"; do printf '  %-9s %s\n' "$a" "$(describe "$a")"; done
}

if [ $# -eq 0 ]; then usage >&2; exit 2; fi
if [ "$1" = "--list" ]; then usage; exit 0; fi
if [ "$1" = "-h" ] || [ "$1" = "--help" ]; then usage; exit 0; fi

SELECTED=()
if [ "$1" = "all" ] && [ $# -eq 1 ]; then
	SELECTED=("${AREAS[@]}")
else
	for a in "$@"; do
		ok=0
		for k in "${AREAS[@]}"; do [ "$a" = "$k" ] && ok=1; done
		if [ "$ok" -eq 0 ]; then echo "Unknown area: $a" >&2; usage >&2; exit 2; fi
		SELECTED+=("$a")
	done
fi

source scripts/verify/lib.sh
trap cleanup EXIT
ANY_FAILED=0

for a in "${SELECTED[@]}"; do
	echo "=== $a ==="
	start=$SECONDS
	FAILED=0
	build_once
	if [ "$BUILD_OK" -eq 1 ]; then
		source "scripts/verify/$a.sh"
	else
		echo "SKIP $a (build failed)"
	fi
	if [ "$FAILED" -eq 0 ] && [ "$BUILD_OK" -eq 1 ]; then status=PASS; else status=FAIL; ANY_FAILED=1; fi
	echo "=== $a $status in $((SECONDS - start))s ==="
done

echo
echo "=== verify summary ==="
printf '%s\n' "${RESULTS[@]}"
exit "$ANY_FAILED"
