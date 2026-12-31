# shellcheck shell=bash
# Mirror: left-right reflection combined with Flip, for chess, xiangqi and jieqi.
# Run with: ./scripts/verify.sh mirror

browser_start mirror
MH="document.querySelector('[data-testid=move-history]')?.textContent.replace(/\\s+/g,' ').trim() ?? ''"

# Coordinates come from the requested orientation, not from the canvas orientation data.
mirror_xy() { # mirror_xy <square>
	ab eval "(() => { const SQ='$1'; const flip=$MF===1, mirror=$MM===1; const c=document.querySelector('[data-testid=board-canvas]'); const b=c.getBoundingClientRect(); const d=c.dataset; const cell=+d.cell,pad=+d.pad,files=+d.files,ranks=+d.ranks; const xq=d.game!=='chess'; const f='abcdefghi'.indexOf(SQ[0]); const n=+SQ.slice(1); const rank=xq?n:n-1; let col=flip?files-1-f:f; if(mirror) col=files-1-col; const row=flip?rank:ranks-1-rank; const x=xq?pad+col*cell:(col+0.5)*cell; const y=xq?pad+row*cell:(row+0.5)*cell; return Math.round(b.left+x)+','+Math.round(b.top+y); })()" 2>&1 | tail -n 1 | tr -d '"'
}
mirror_tap() {
	local xy
	xy="$(mirror_xy "$1")"
	ab mouse move "${xy%,*}" "${xy#*,}" >/dev/null 2>&1
	ab mouse down >/dev/null 2>&1
	ab mouse up >/dev/null 2>&1
	sleep 0.35
}
mirror_drag() {
	local a b
	a="$(mirror_xy "$1")"; b="$(mirror_xy "$2")"
	ab mouse move "${a%,*}" "${a#*,}" >/dev/null 2>&1
	ab mouse down >/dev/null 2>&1
	ab mouse move "$(( (${a%,*} + ${b%,*}) / 2 ))" "$(( (${a#*,} + ${b#*,}) / 2 ))" >/dev/null 2>&1
	ab mouse move "${b%,*}" "${b#*,}" >/dev/null 2>&1
	ab mouse up >/dev/null 2>&1
	sleep 0.4
}
mirror_orientation() { # flip mirror
	if [ "$MF" != "$1" ]; then ab click "[data-testid=flip]" >/dev/null 2>&1; fi
	if [ "$MM" != "$2" ]; then ab click "[data-testid=mirror]" >/dev/null 2>&1; fi
	MF=$1; MM=$2
	sleep 0.35
}
mirror_new() {
	ab click "[data-testid=new-game]" >/dev/null 2>&1
	confirm_new
	sleep 0.4
}

MF=0; MM=0
ab open "$BASE/?game=chess&play=local&lang=en&flip=0" >/dev/null 2>&1
sleep 0.7; unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 0.6
expect "Mirror starts off and sits next to Flip" "(() => { const f=document.querySelector('[data-testid=flip]'); const m=document.querySelector('[data-testid=mirror]'); return !!f && f.nextElementSibling===m && m.textContent.trim()==='Mirror' && m.getAttribute('aria-pressed')==='false' && document.querySelector('[data-testid=board-canvas]').dataset.mirrored==='false'; })()"
mirror_orientation 0 1
expect "Mirror toggle sets mirror=1" "new URLSearchParams(location.search).get('mirror')==='1' && document.querySelector('[data-testid=board-canvas]').dataset.mirrored==='true'"
ab reload >/dev/null 2>&1
sleep 0.7; unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 0.5
expect "Mirror survives a reload" "document.querySelector('[data-testid=board-canvas]').dataset.mirrored==='true'"

for game in chess xiangqi jieqi; do
	MF=0; MM=1
	ab open "$BASE/?game=$game&play=local&lang=en&flip=0&mirror=1&annotate=0&threats=1" >/dev/null 2>&1
	sleep 0.7; unlock
	ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
	sleep 0.6
	mirror_new
	case "$game" in
		chess) from_sq=a2; b=a4; c=h7; d=h5; mark=b5; notation='a4' ;;
		xiangqi) from_sq=h2; b=e2; c=a6; d=a5; mark=b5; notation='炮二平五' ;;
		jieqi) from_sq=c3; b=c4; c=a6; d=a5; mark=b5; notation='' ;;
	esac
	expect "$game: URL opens a mirrored board" "(() => { const d=document.querySelector('[data-testid=board-canvas]').dataset; return d.game==='$game' && d.mirrored==='true' && d.flipped==='false'; })()"

	mirror_tap "$from_sq"
	expect "$game: tap selects the piece on the mirrored square" "document.querySelector('[data-testid=board-canvas]').dataset.selected==='$from_sq'"
	mirror_tap "$b"
	if [ -n "$notation" ]; then
		expect "$game: mirrored tap move keeps its notation" "($MH).includes('$notation')"
	else
		expect "$game: mirrored tap move reveals the piece" "/（.+）/.test($MH)"
	fi

	mirror_orientation 1 1
	mirror_drag "$c" "$d"
	expect "$game: drag moves on a flipped and mirrored board" "document.querySelectorAll('[data-testid^=move-ply-]').length===2"
	ab click "[data-testid=undo]" >/dev/null 2>&1
	sleep 0.4
	expect "$game: undo restores the first move only" "document.querySelectorAll('[data-testid^=move-ply-]').length===1"

	mirror_orientation 0 1
	ab click "[data-testid=annotate-toggle]" >/dev/null 2>&1
	ab wait "[data-testid=note-tools]" >/dev/null 2>&1
	sleep 0.3
	ab eval "(() => { const clear=document.querySelector('[data-testid=note-tools] .actions button:last-child'); if(clear && !clear.disabled) clear.click(); return true; })()" >/dev/null 2>&1
	mirror_drag "$from_sq" "$mark"
	ab click "[data-testid=note-mark-circle]" >/dev/null 2>&1
	mirror_tap "$mark"
	ab click "[data-testid=note-mark-circle]" >/dev/null 2>&1
	ab click "[data-testid=annotate-toggle]" >/dev/null 2>&1
	sleep 0.3


	for combo in 00 01 11 10; do
		mirror_orientation "${combo:0:1}" "${combo:1:1}"
		check="$(sed -e "s/@@MF/$MF/g" -e "s/@@MM/$MM/g" -e "s/@@MARK/$mark/g" -e "s/@@A/$from_sq/g" <<'CHECK_JS'
(() => { const c=document.querySelector('[data-testid=board-canvas]');
 const d=c.dataset, layer=document.querySelector('[data-testid=note-layer]');
 const flip=@@MF===1, mirror=@@MM===1, xq=d.game!=='chess';
 if(!layer || d.flipped!==String(flip) || d.mirrored!==String(mirror)) return false;
 const pos=s=>{
   const f='abcdefghi'.indexOf(s[0]); const n=+s.slice(1); const r=xq?n:n-1;
   let col=flip?+d.files-1-f:f; if(mirror) col=+d.files-1-col;
   const row=flip?r:+d.ranks-1-r;
   return xq?[+d.pad+col*+d.cell,+d.pad+row*+d.cell]:[(col+.5)*+d.cell,(row+.5)*+d.cell];
 };
 const ring=layer.querySelector('[data-testid=note-mark] circle');
 const line=layer.querySelector('[data-testid=note-arrow] line');
 if(!ring || !line || layer.querySelectorAll('[data-testid=note-mark]').length!==1 || layer.querySelectorAll('[data-testid=note-arrow]').length!==1) return false;
 const m=pos('@@MARK'), p=pos('@@A');
 const x1=+line.getAttribute('x1'), y1=+line.getAttribute('y1');
 const len=Math.hypot(m[0]-p[0],m[1]-p[1]);
 const sx=p[0]+(m[0]-p[0])*.2*+d.cell/len, sy=p[1]+(m[1]-p[1])*.2*+d.cell/len;
 return Math.abs(+ring.getAttribute('cx')-m[0])<2 && Math.abs(+ring.getAttribute('cy')-m[1])<2 &&
   Math.abs(x1-sx)<2 && Math.abs(y1-sy)<2;
})()
CHECK_JS
)"
		expect "$game: annotations follow flip=$MF mirror=$MM" "$check"

		simulate_desktop_hover
		ab click "[data-testid=annotate-toggle]" >/dev/null 2>&1
		ab wait "[data-testid=note-tools]" >/dev/null 2>&1
		ab click "[data-testid=note-mark-star]" >/dev/null 2>&1
		hover_xy="$(mirror_xy b3)"
		ab mouse move "${hover_xy%,*}" "${hover_xy#*,}" >/dev/null 2>&1
		sleep 0.2
		expect "$game: hover target follows flip=$MF mirror=$MM" "(() => {
			const h=document.querySelector('[data-testid=note-hover]');
			const r=h?.querySelector('rect');
			const c=document.querySelector('[data-testid=board-canvas]');
			if(!h || !r || h.dataset.square!=='b3') return false;
			const xy='$hover_xy'.split(',').map(Number), b=h.querySelector('rect').getBoundingClientRect();
			return Math.abs(b.left+b.width/2-xy[0])<2 && Math.abs(b.top+b.height/2-xy[1])<2 && c.dataset.flipped===String($MF===1);
		})()"
		ab click "[data-testid=note-mark-star]" >/dev/null 2>&1
		ab click "[data-testid=annotate-toggle]" >/dev/null 2>&1
		if [ "$combo" = 11 ] || [ "$combo" = 10 ]; then
			case "$game" in chess) king=e8 ;; *) king=e9 ;; esac
			mirror_tap "$king"
			expect "$game: tap selects the same piece with flip=$MF mirror=$MM" "document.querySelector('[data-testid=board-canvas]').dataset.selected==='$king'"
			mirror_tap "$king"
		fi
	done
done

MF=0; MM=1
ab open "$BASE/?game=chess&play=local&lang=vi&flip=0&mirror=1&annotate=0" >/dev/null 2>&1
sleep 0.7; unlock
ab wait "[data-testid=board-canvas]" >/dev/null 2>&1
sleep 0.5
expect "Vietnamese label is Lật bàn" "document.querySelector('[data-testid=mirror]').textContent.trim()==='Lật bàn'"
mirror_orientation 0 0
expect "turning Mirror off removes mirror=1" "!new URLSearchParams(location.search).has('mirror') && document.querySelector('[data-testid=board-canvas]').dataset.mirrored==='false'"
browser_end
