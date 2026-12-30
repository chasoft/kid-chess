# shellcheck shell=bash
# Annotation mode: draw arrows and marks on the chess and xiangqi boards, keep them per move,
# and normal moves still work with the mode off.
# Run with: ./scripts/verify.sh annotate

browser_start annotate

count_notes() { # prints arrows:marks on the board
	ab eval "(() => { const l=document.querySelector('[data-testid=note-layer]'); if (!l) return 'none'; return l.querySelectorAll('[data-testid=note-arrow]').length + ':' + l.querySelectorAll('[data-testid=note-mark]').length; })()" 2>&1 | tail -n 1 | tr -d '"'
}
NOTES_JS="(() => { const l=document.querySelector('[data-testid=note-layer]'); if (!l) return 'none'; return l.querySelectorAll('[data-testid=note-arrow]').length + ':' + l.querySelectorAll('[data-testid=note-mark]').length; })()"
HIST="document.querySelector('[data-testid=move-history]').textContent.replace(/\\s+/g,' ').trim()"
NOSCROLL="document.documentElement.scrollHeight <= window.innerHeight && document.documentElement.scrollWidth <= window.innerWidth"

ab click "[data-testid=game-chess]" >/dev/null 2>&1
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 0.8
ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
confirm_new
sleep 0.4

expect "annotation layer is not loaded before use" "!document.querySelector('[data-testid=note-layer]')"
ab click "[data-testid=annotate-toggle]" >/dev/null 2>&1
ab wait "[data-testid=note-tools]" >/dev/null 2>&1
sleep 0.5
expect "toggle puts annotate=1 in the URL" "new URLSearchParams(location.search).get('annotate') === '1'"
expect "toolbar shows 4 colors, 9 marks, undo and clear" "document.querySelectorAll('[data-testid^=note-color-]').length === 4 && document.querySelectorAll('[data-testid^=note-mark-]').length === 9 && !!document.querySelector('[data-testid=note-undo]') && !!document.querySelector('[data-testid=note-clear]')"
expect "no page scroll with the toolbar (desktop)" "$NOSCROLL"

drag_move e2 e4
sleep 0.3
echo "chess notes after drag: $(count_notes)"
expect "chess: drag draws an arrow" "$NOTES_JS === '1:0'"
expect "chess: annotation drag does not move the piece" "$HIST === '' || !!document.querySelector('[data-testid=empty-moves]')"

ab click "[data-testid=note-color-red]" >/dev/null 2>&1
ab click "[data-testid=note-mark-star]" >/dev/null 2>&1
tap_square d5
sleep 0.3
echo "chess notes after mark: $(count_notes)"
expect "chess: tap with a mark places it" "$NOTES_JS === '1:1'"
tap_square d5
sleep 0.3
expect "chess: same mark again removes it" "$NOTES_JS === '1:0'"
tap_square d5
sleep 0.3
ab click "[data-testid=note-undo]" >/dev/null 2>&1
sleep 0.3
expect "chess: undo drawing removes the last mark" "$NOTES_JS === '1:0'"

# Shortcuts: right click cycles colors; double click or double tap removes one annotation.
COLOR_JS="document.querySelector('[data-testid^=note-color-][aria-pressed=true]').dataset.color"
ab click "[data-testid=note-color-yellow]" >/dev/null 2>&1
ab eval "window.noteMenuPrevented=null; window.addEventListener('contextmenu', e => { setTimeout(() => { window.noteMenuPrevented=e.defaultPrevented; }, 0); }, {capture:true, once:true}); true" >/dev/null 2>&1
xy="$(square_xy b5)"
ab mouse move "$(echo "$xy" | cut -d, -f1)" "$(echo "$xy" | cut -d, -f2)" >/dev/null 2>&1
ab mouse down right >/dev/null 2>&1
ab mouse up right >/dev/null 2>&1
sleep 0.2
expect "chess: right click wraps to the next color without drawing" "$COLOR_JS === 'green' && $NOTES_JS === '1:0'"
expect "chess: right click suppresses the context menu" "window.noteMenuPrevented === true"

tap_square f5
ab click "[data-testid=note-mark-cross]" >/dev/null 2>&1
expect "chess: shortcut check starts with an arrow and an icon" "$NOTES_JS === '1:1'"

# Send quick pairs over one connection so timing does not depend on separate CLI calls.
double_note() { # double_note <square> <mouse|touch> <x offset in cells> <y offset in cells>
	local xy ws
	xy="$(square_xy "$1")"
	ws="$(ab get cdp-url 2>&1 | tail -n 1)"
	node - "$ws" "$xy" "$2" "$3" "$4" <<'NODE'
const [wsUrl, xy, type, ox, oy] = process.argv.slice(2);
const ws = new WebSocket(wsUrl);
let id = 0;
const pending = new Map();
ws.onmessage = ({ data }) => {
	const m = JSON.parse(data);
	if (m.id && pending.has(m.id)) {
		pending.get(m.id)(m);
		pending.delete(m.id);
	}
};
const send = (method, params = {}, sessionId) =>
	new Promise((resolve, reject) => {
		const n = ++id;
		pending.set(n, (m) => (m.error ? reject(new Error(JSON.stringify(m.error))) : resolve(m.result)));
		ws.send(JSON.stringify({ id: n, method, params, sessionId }));
	});
ws.onopen = async () => {
	try {
		const { targetInfos } = await send('Target.getTargets');
		const page = targetInfos.find((t) => t.type === 'page' && /^https?:/.test(t.url));
		const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
		const cellResult = await send(
			'Runtime.evaluate',
			{ expression: "+document.querySelector('[data-testid=board-canvas]').dataset.cell", returnByValue: true },
			sessionId
		);
		const cell = cellResult.result.value;
		const [cx, cy] = xy.split(',').map(Number);
		const x = cx + Number(ox) * cell;
		const y = cy + Number(oy) * cell;
		for (let i = 1; i <= 2; i++) {
			if (type === 'touch') {
				await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }, sessionId);
				await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, sessionId);
			} else {
				await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: i }, sessionId);
				await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: i }, sessionId);
			}
			await new Promise((r) => setTimeout(r, 60));
		}
		ws.close();
	} catch (e) {
		console.error(e);
		process.exit(1);
	}
};
NODE
	sleep 0.3
}

double_note f5 mouse 0.3 -0.3
expect "chess: double click removes the icon without leaving another" "$NOTES_JS === '1:0'"
ab click "[data-testid=note-undo]" >/dev/null 2>&1
sleep 0.3
expect "chess: one undo restores the original icon" "$NOTES_JS === '1:1' && document.querySelector('[data-testid=note-mark]').dataset.mark === 'star'"
double_note e3 touch 0.18 0
expect "chess: touch double tap near an arrow removes only that arrow" "$NOTES_JS === '0:1'"
ab click "[data-testid=note-undo]" >/dev/null 2>&1
sleep 0.3
double_note f5 touch 0.3 -0.3
expect "chess: undo restores the arrow; touch double tap removes the icon" "$NOTES_JS === '1:0'"

# Step forward in the game: drawings belong to each position.
ab click "[data-testid=annotate-toggle]" >/dev/null 2>&1
sleep 0.4
expect "drawings stay visible with the mode off" "$NOTES_JS === '1:0'"
play_move e2 e4
sleep 0.3
echo "chess notes at ply 1: $(count_notes)"
expect "chess: normal move works with the mode off" "$HIST.includes('e4')"
expect "chess: next position starts without the start drawings" "$NOTES_JS === 'none' || $NOTES_JS === '0:0'"

# xiangqi
ab click "[data-testid=game-xiangqi]" >/dev/null 2>&1
confirm_new
ab wait "[data-testid=xiangqi-legend]" >/dev/null 2>&1 || true
sleep 0.8
ab click "[data-testid=mode-hotseat]" >/dev/null 2>&1
confirm_new
sleep 0.4
ab click "[data-testid=annotate-toggle]" >/dev/null 2>&1
ab wait "[data-testid=note-tools]" >/dev/null 2>&1
sleep 0.5
drag_move h2 e2
sleep 0.3
echo "xiangqi notes after drag: $(count_notes)"
expect "xiangqi: drag draws an arrow" "$NOTES_JS === '1:0'"
ab click "[data-testid=note-mark-1]" >/dev/null 2>&1
tap_square e3
sleep 0.3
echo "xiangqi notes after mark: $(count_notes)"
expect "xiangqi: tap with a mark places it" "$NOTES_JS === '1:1'"
ab set viewport 1024 768 >/dev/null 2>&1
sleep 0.6
expect "no page scroll with the toolbar (1024x768)" "$NOSCROLL"
ab set viewport 390 844 >/dev/null 2>&1
sleep 0.6
expect "no page scroll with the toolbar (phone)" "$NOSCROLL"
ab set viewport 1280 800 >/dev/null 2>&1
sleep 0.4
ab click "[data-testid=annotate-toggle]" >/dev/null 2>&1
sleep 0.4
play_move h2 e2
sleep 0.3
expect "xiangqi: normal move works with the mode off" "$HIST.includes('炮')"

browser_end
