# Backgammon: choose the game, 24-point board, dice, move, within-turn undo,
# complete turn & bot reply, undo locked across turns, reload preserves state.
# Run with: ./scripts/verify.sh backgammon
# shellcheck shell=bash

browser_start backgammon
PLIES="document.querySelectorAll('[data-testid^=move-ply-]').length"
CANVAS="document.querySelector('[data-testid=board-canvas]')"

# Click a movable source point, then click one of its highlighted target points.
play_one_step() {
	ab eval "(() => {
		const src = document.querySelector('g.pt.clickable[data-testid^=bg-point-]');
		if (!src) return false;
		src.dispatchEvent(new MouseEvent('click', { bubbles: true }));
		return true;
	})()" >/dev/null 2>&1
	sleep 0.25
	ab eval "(() => {
		const dots = [...document.querySelectorAll('g.pt.clickable')].filter(g => g.querySelector('circle[r=\"8\"]'));
		if (!dots.length) return false;
		dots[0].dispatchEvent(new MouseEvent('click', { bubbles: true }));
		return true;
	})()" >/dev/null 2>&1
	sleep 0.35
}

ab open "$BASE/?lang=en" >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab wait "[data-testid=game-chooser]" >/dev/null 2>&1
sleep 0.6
expect "chooser shows the Backgammon card" "!!document.querySelector('[data-testid=choose-backgammon]')"
ab click "[data-testid=choose-backgammon]" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.2
expect "Backgammon card opens the 24-point board with dice" "location.search.includes('game=backgammon') && $CANVAS?.dataset.game === 'backgammon' && document.querySelectorAll('[data-testid^=bg-point-]').length === 24 && !!document.querySelector('[data-testid=bg-dice]')"
expect "pip counters start at 167" "document.querySelector('[data-testid=bg-pips-top]')?.textContent.includes('167') && document.querySelector('[data-testid=bg-pips-bottom]')?.textContent.includes('167')"

# First step of opening turn: undo should be enabled within the turn.
play_one_step
expect "first checker step updates history and enables within-turn undo" "$PLIES === 1 && !document.querySelector('[data-testid=undo]')?.disabled"

ab click "[data-testid=undo]" >/dev/null 2>&1
sleep 0.4
expect "within-turn undo restores the step" "$PLIES === 0"

# Play both dice of the opening turn, then wait for the computer's reply.
play_one_step
play_one_step
for _ in $(seq 1 40); do
	if [ "$(ab eval "$PLIES >= 4 && document.querySelector('[data-testid=turn]')?.textContent.includes('White')" 2>&1 | tail -n 1)" = "true" ]; then
		break
	fi
	sleep 0.3
done
expect "computer completes its turn and returns turn to White" "$PLIES >= 4 && document.querySelector('[data-testid=turn]')?.textContent.includes('White')"
expect "undo is disabled once a new roll has started" "document.querySelector('[data-testid=undo]')?.disabled === true"

BEFORE_PLIES="$(ab eval "$PLIES" 2>&1 | tail -n 1)"
ab reload >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 1.2
expect "reload preserves the Backgammon game and move count" "$PLIES === $BEFORE_PLIES"
browser_end
