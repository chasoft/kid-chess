<script lang="ts">
	import type { BackgammonBoardState } from '#lib/game/backgammon.js';
	import type { MoveOption, Side } from '#lib/game/types.js';
	import type { BackgammonCheckerStyle, BackgammonDiceSpeed } from '#lib/url-config.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import BackgammonDice3D from './BackgammonDice3D.svelte';

	let {
		state: board,
		legalMoves = [],
		selected = null,
		lastMove = null,
		hint = null,
		flipped = false,
		interactive = true,
		animateDice = true,
		diceSpeed = 'normal',
		checkerStyle = '2d',
		sound = false,
		onselect = () => {},
		onresize = () => {}
	}: {
		state: BackgammonBoardState;
		legalMoves?: MoveOption[];
		selected?: string | null;
		lastMove?: { from: string; to: string } | null;
		hint?: { from: string; to: string } | null;
		flipped?: boolean;
		interactive?: boolean;
		animateDice?: boolean;
		diceSpeed?: BackgammonDiceSpeed;
		checkerStyle?: BackgammonCheckerStyle;
		sound?: boolean;
		onselect?: (square: string) => void;
		onresize?: (size: { width: number; height: number }) => void;
	} = $props();

	const is3dCheckers = $derived(checkerStyle === '3d');

	let wrapEl = $state<HTMLDivElement | null>(null);

	$effect(() => {
		const el = wrapEl;
		if (!el) return;
		const report = () => {
			const r = el.getBoundingClientRect();
			if (r.width > 0 && r.height > 0)
				onresize({ width: Math.round(r.width), height: Math.round(r.height) });
		};
		report();
		const ro = new ResizeObserver(report);
		ro.observe(el);
		return () => ro.disconnect();
	});

	// Handcrafted tournament board geometry (840 × 600, 7:5 aspect ratio)
	const W = 840;
	const H = 600;
	const FRAME = 28;
	const BAR_W = 54;
	const OFF_W = 70;
	const TRAY_GAP = 14;
	const PLAY_W = W - FRAME * 2 - BAR_W - OFF_W - TRAY_GAP;
	const PT_W = PLAY_W / 12; // ~53.83
	const PT_H = 228;
	const TOP_Y = FRAME;
	const BOT_Y = H - FRAME;
	const FIELD_H = H - FRAME * 2;
	const BAR_X = FRAME + PT_W * 6;
	const RIGHT_X = BAR_X + BAR_W;
	const OFF_X = RIGHT_X + PT_W * 6 + TRAY_GAP;
	const CHECKER_R = Math.min(PT_W * 0.435, 23.2);
	const STEP_Y = CHECKER_R * 1.82;

	// Standard layout:
	// Unflipped (White bottom):
	//   Top left->right:    13..18 | BAR | 19..24
	//   Bottom left->right: 12..7  | BAR | 6..1
	// Flipped (Black bottom):
	//   Top left->right:    12..7  | BAR | 6..1
	//   Bottom left->right: 13..18 | BAR | 19..24
	const topPoints = $derived(
		flipped
			? [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
			: [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]
	);
	const botPoints = $derived(
		flipped
			? [13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24]
			: [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]
	);

	function colX(col: number): number {
		return col < 6 ? FRAME + col * PT_W : RIGHT_X + (col - 6) * PT_W;
	}

	/** Softly rounded-tip inlaid point path (far more organic than a razor-sharp polygon). */
	function topPointPath(x: number): string {
		const x1 = x + 2;
		const x2 = x + PT_W - 2;
		const cx = x + PT_W / 2;
		const tipY = TOP_Y + PT_H;
		return `M ${x1} ${TOP_Y} L ${x2} ${TOP_Y} L ${cx + 2.4} ${tipY - 7} Q ${cx} ${tipY + 1} ${cx - 2.4} ${tipY - 7} Z`;
	}

	function botPointPath(x: number): string {
		const x1 = x + 2;
		const x2 = x + PT_W - 2;
		const cx = x + PT_W / 2;
		const tipY = BOT_Y - PT_H;
		return `M ${x1} ${BOT_Y} L ${x2} ${BOT_Y} L ${cx + 2.4} ${tipY + 7} Q ${cx} ${tipY - 1} ${cx - 2.4} ${tipY + 7} Z`;
	}

	const movableFrom = $derived(new Set(legalMoves.map((m) => m.from)));
	const targetsByTo = $derived.by(() => {
		const map: Record<string, MoveOption> = {};
		if (!selected) return map;
		for (const m of legalMoves) {
			if (m.from === selected) map[m.to] = m;
		}
		return map;
	});

	function clickPoint(sq: string) {
		if (!interactive) return;
		onselect(sq);
	}

	function keyPoint(e: KeyboardEvent, sq: string) {
		if (!interactive) return;
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			onselect(sq);
		}
	}

	function checkerFill(side: Side) {
		return side === 'w' ? '#fbf7ee' : '#2a231e';
	}
	function checkerStroke(side: Side) {
		return side === 'w' ? '#a69175' : '#6b5b4e';
	}
	function checkerRing(side: Side) {
		return side === 'w' ? '#e3d5be' : '#433830';
	}
	function badgeFill(side: Side) {
		return side === 'w' ? '#2c2119' : '#f7efe1';
	}

	const topSide: Side = $derived(flipped ? 'w' : 'b');
	const botSide: Side = $derived(flipped ? 'b' : 'w');
	const diceOnRight = $derived(board.turn === botSide);
</script>

<div
	class="bg-wrap"
	bind:this={wrapEl}
	data-testid="board-canvas"
	data-game="backgammon"
	data-flipped={flipped}
	data-checkers={checkerStyle}
>
	<svg class="bg-svg" viewBox={`0 0 ${W} ${H}`} role="region" aria-label={t('game.backgammon')}>
		<defs>
			<!-- Rich walnut wood frame gradient -->
			<linearGradient id="bg-wood" x1="0" y1="0" x2="1" y2="1">
				<stop offset="0%" stop-color="#6e4324" />
				<stop offset="45%" stop-color="#4e2c15" />
				<stop offset="100%" stop-color="#351c0c" />
			</linearGradient>

			<!-- Subtle wood grain pattern -->
			<pattern id="bg-grain" width="120" height="40" patternUnits="userSpaceOnUse">
				<path
					d="M0 10 Q30 6 60 11 T120 9 M0 26 Q40 31 80 24 T120 27"
					fill="none"
					stroke="rgba(255,220,180,0.045)"
					stroke-width="2"
				/>
				<path
					d="M0 18 Q35 22 70 16 T120 19 M0 35 Q30 32 65 37 T120 34"
					fill="none"
					stroke="rgba(18,8,2,0.12)"
					stroke-width="1.5"
				/>
			</pattern>

			<!-- Center bar sculpted wood -->
			<linearGradient id="bg-bar" x1="0" y1="0" x2="1" y2="0">
				<stop offset="0%" stop-color="#331a0b" />
				<stop offset="22%" stop-color="#583319" />
				<stop offset="50%" stop-color="#472711" />
				<stop offset="78%" stop-color="#583319" />
				<stop offset="100%" stop-color="#2c1608" />
			</linearGradient>

			<!-- Warm parchment/linen felt playing surface -->
			<radialGradient id="bg-felt" cx="50%" cy="50%" r="68%">
				<stop offset="0%" stop-color="#f2e4c9" />
				<stop offset="70%" stop-color="#e5d1ac" />
				<stop offset="100%" stop-color="#d5bc92" />
			</radialGradient>

			<!-- Inlaid leather/veneer points -->
			<linearGradient id="bg-pt-red-top" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="#8b281c" />
				<stop offset="55%" stop-color="#a83626" />
				<stop offset="100%" stop-color="#bf4734" />
			</linearGradient>
			<linearGradient id="bg-pt-red-bot" x1="0" y1="1" x2="0" y2="0">
				<stop offset="0%" stop-color="#8b281c" />
				<stop offset="55%" stop-color="#a83626" />
				<stop offset="100%" stop-color="#bf4734" />
			</linearGradient>
			<linearGradient id="bg-pt-grn-top" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="#1b3c2f" />
				<stop offset="55%" stop-color="#255140" />
				<stop offset="100%" stop-color="#2f6651" />
			</linearGradient>
			<linearGradient id="bg-pt-grn-bot" x1="0" y1="1" x2="0" y2="0">
				<stop offset="0%" stop-color="#1b3c2f" />
				<stop offset="55%" stop-color="#255140" />
				<stop offset="100%" stop-color="#2f6651" />
			</linearGradient>

			<!-- Brushed brass hinge -->
			<linearGradient id="bg-brass" x1="0" y1="0" x2="1" y2="0">
				<stop offset="0%" stop-color="#9e742b" />
				<stop offset="35%" stop-color="#ecd084" />
				<stop offset="65%" stop-color="#c69844" />
				<stop offset="100%" stop-color="#7c571c" />
			</linearGradient>

			<!-- 3D turned ivory checker (outer rim + concave finger dish) -->
			<radialGradient id="bg-chk-w" cx="34%" cy="28%" r="68%">
				<stop offset="0%" stop-color="#ffffff" />
				<stop offset="48%" stop-color="#f5ebda" />
				<stop offset="84%" stop-color="#dac7a8" />
				<stop offset="100%" stop-color="#b49b76" />
			</radialGradient>
			<radialGradient id="bg-chk-w-dish" cx="62%" cy="66%" r="65%">
				<stop offset="0%" stop-color="#fffdf8" />
				<stop offset="65%" stop-color="#ece0c8" />
				<stop offset="100%" stop-color="#cbb796" />
			</radialGradient>

			<!-- 3D turned ebony checker (outer rim + concave finger dish) -->
			<radialGradient id="bg-chk-b" cx="32%" cy="26%" r="68%">
				<stop offset="0%" stop-color="#615247" />
				<stop offset="42%" stop-color="#322822" />
				<stop offset="82%" stop-color="#1b1512" />
				<stop offset="100%" stop-color="#0d0a08" />
			</radialGradient>
			<radialGradient id="bg-chk-b-dish" cx="64%" cy="68%" r="65%">
				<stop offset="0%" stop-color="#3f342c" />
				<stop offset="65%" stop-color="#221b17" />
				<stop offset="100%" stop-color="#120e0c" />
			</radialGradient>

			<!-- Recessed tray well shadow -->
			<linearGradient id="bg-well" x1="0" y1="0" x2="1" y2="0">
				<stop offset="0%" stop-color="#1e0f05" />
				<stop offset="18%" stop-color="#2c1709" />
				<stop offset="85%" stop-color="#331c0c" />
				<stop offset="100%" stop-color="#241207" />
			</linearGradient>

			<!-- Inner shadow strips for recessed playing field -->
			<linearGradient id="bg-sh-top" x1="0" y1="0" x2="0" y2="1">
				<stop offset="0%" stop-color="rgba(26,12,3,0.34)" />
				<stop offset="100%" stop-color="rgba(26,12,3,0)" />
			</linearGradient>
			<linearGradient id="bg-sh-left" x1="0" y1="0" x2="1" y2="0">
				<stop offset="0%" stop-color="rgba(26,12,3,0.28)" />
				<stop offset="100%" stop-color="rgba(26,12,3,0)" />
			</linearGradient>
		</defs>

		<!-- Outer walnut wood case -->
		<rect x="0" y="0" width={W} height={H} rx="18" fill="url(#bg-wood)" />
		<rect x="0" y="0" width={W} height={H} rx="18" fill="url(#bg-grain)" />
		<!-- Subtle top-left bevel highlight & bottom-right edge shadow -->
		<rect
			x="1.5"
			y="1.5"
			width={W - 3}
			height={H - 3}
			rx="16.5"
			fill="none"
			stroke="rgba(255,228,188,0.22)"
			stroke-width="2"
		/>
		<rect
			x="3.5"
			y="3.5"
			width={W - 7}
			height={H - 7}
			rx="15"
			fill="none"
			stroke="rgba(20,9,2,0.45)"
			stroke-width="1.5"
		/>

		<!-- Left & Right Playing Field Halves (recessed felt) -->
		<rect x={FRAME} y={TOP_Y} width={PT_W * 6} height={FIELD_H} rx="5" fill="url(#bg-felt)" />
		<rect x={RIGHT_X} y={TOP_Y} width={PT_W * 6} height={FIELD_H} rx="5" fill="url(#bg-felt)" />

		<!-- Recessed inner frame shadows on the felt -->
		<rect x={FRAME} y={TOP_Y} width={PT_W * 6} height="14" rx="5" fill="url(#bg-sh-top)" />
		<rect x={FRAME} y={TOP_Y} width="12" height={FIELD_H} rx="5" fill="url(#bg-sh-left)" />
		<rect x={RIGHT_X} y={TOP_Y} width={PT_W * 6} height="14" rx="5" fill="url(#bg-sh-top)" />
		<rect x={RIGHT_X} y={TOP_Y} width="12" height={FIELD_H} rx="5" fill="url(#bg-sh-left)" />

		<!-- Recessed felt crisp border -->
		<rect
			x={FRAME}
			y={TOP_Y}
			width={PT_W * 6}
			height={FIELD_H}
			rx="5"
			fill="none"
			stroke="rgba(35,18,6,0.42)"
			stroke-width="2"
		/>
		<rect
			x={RIGHT_X}
			y={TOP_Y}
			width={PT_W * 6}
			height={FIELD_H}
			rx="5"
			fill="none"
			stroke="rgba(35,18,6,0.42)"
			stroke-width="2"
		/>

		<!-- Center bar with folding seam & brass hinges -->
		<rect x={BAR_X} y={TOP_Y - 2} width={BAR_W} height={FIELD_H + 4} fill="url(#bg-bar)" />
		<line
			x1={BAR_X + BAR_W / 2}
			y1={TOP_Y - 2}
			x2={BAR_X + BAR_W / 2}
			y2={BOT_Y + 2}
			stroke="#241106"
			stroke-width="2.5"
		/>
		<line
			x1={BAR_X + BAR_W / 2 + 1.5}
			y1={TOP_Y - 2}
			x2={BAR_X + BAR_W / 2 + 1.5}
			y2={BOT_Y + 2}
			stroke="rgba(255,214,160,0.16)"
			stroke-width="1"
		/>
		<!-- Top & bottom brass hinges -->
		{#each [TOP_Y + 14, BOT_Y - 40] as hy (hy)}
			<rect
				x={BAR_X + BAR_W / 2 - 7}
				y={hy}
				width="14"
				height="26"
				rx="2.5"
				fill="url(#bg-brass)"
				stroke="#583c10"
				stroke-width="1"
			/>
			<circle cx={BAR_X + BAR_W / 2} cy={hy + 6} r="1.8" fill="#5e3e10" />
			<circle cx={BAR_X + BAR_W / 2} cy={hy + 20} r="1.8" fill="#5e3e10" />
		{/each}

		<!-- Bear-off housing -->
		<rect
			x={OFF_X}
			y={TOP_Y}
			width={OFF_W}
			height={FIELD_H}
			rx="7"
			fill="#321a0a"
			stroke="rgba(255,222,178,0.12)"
			stroke-width="1.5"
		/>

		<!-- Top 12 points -->
		{#each topPoints as pt, col (pt)}
			{@const sq = 'p' + pt}
			{@const x = colX(col)}
			{@const cx = x + PT_W / 2}
			{@const count = board.points[pt]}
			{@const side: Side | null = count > 0 ? 'w' : count < 0 ? 'b' : null}
			{@const absCount = Math.abs(count)}
			{@const isSel = selected === sq}
			{@const target = targetsByTo[sq]}
			{@const canPick = interactive && (movableFrom.has(sq) || !!target)}
			{@const isHintFrom = hint?.from === sq}
			{@const isHintTo = hint?.to === sq}
			{@const isLastFrom = lastMove?.from === sq}
			{@const isLastTo = lastMove?.to === sq}
			<g
				class={['pt', { clickable: canPick, selected: isSel }]}
				data-testid={'bg-point-' + pt}
				role={canPick ? 'button' : undefined}
				tabindex={canPick ? 0 : undefined}
				aria-label={`Point ${pt}`}
				onclick={() => clickPoint(sq)}
				onkeydown={(e) => keyPoint(e, sq)}
			>
				<!-- Generous hit area -->
				<rect {x} y={TOP_Y} width={PT_W} height={PT_H + 22} fill="transparent" />

				<!-- Sculpted inlaid point -->
				<path
					d={topPointPath(x)}
					fill={col % 2 === 0 ? 'url(#bg-pt-red-top)' : 'url(#bg-pt-grn-top)'}
					stroke="rgba(255,244,224,0.22)"
					stroke-width="1"
				/>

				<!-- Subtle point number engraved on the wooden rail -->
				<text x={cx} y={TOP_Y - 9} class="pt-num">{pt}</text>

				<!-- Subtle source indicator for last move -->
				{#if isLastFrom}
					<circle {cx} cy={TOP_Y + 7} r="3.5" fill="#fbbf24" opacity="0.85" />
				{/if}

				<!-- Checkers -->
				{#if side}
					{@const shown = Math.min(absCount, 5)}
					{#each Array.from({ length: shown }, (_, i) => i) as idx (idx)}
						{@const isTop = idx === shown - 1}
						{@const lift = is3dCheckers && isSel && isTop ? 3 : 0}
						{@const cy = TOP_Y + CHECKER_R + 4 + idx * STEP_Y + lift}
						{#if is3dCheckers}
							<circle
								cx={cx + (isSel && isTop ? 4 : 2.2)}
								cy={cy + (isSel && isTop ? 5.5 : 3.2)}
								r={CHECKER_R}
								fill="rgba(22,11,4,0.34)"
							/>
						{/if}
						{#if isTop && (isSel || isHintFrom || isLastTo)}
							<circle
								{cx}
								{cy}
								r={CHECKER_R + 3.5}
								fill="none"
								stroke={isSel ? '#f59e0b' : isHintFrom ? '#22c55e' : '#eab308'}
								stroke-width={isSel ? 3.5 : 2.5}
								opacity={isLastTo && !isSel && !isHintFrom ? 0.72 : 0.95}
							/>
						{/if}
						{#if is3dCheckers}
							<circle
								{cx}
								{cy}
								r={CHECKER_R}
								fill={side === 'w' ? 'url(#bg-chk-w)' : 'url(#bg-chk-b)'}
								stroke={side === 'w' ? '#9c8360' : '#4a3d34'}
								stroke-width="1.2"
							/>
							<circle
								{cx}
								{cy}
								r={CHECKER_R * 0.68}
								fill={side === 'w' ? 'url(#bg-chk-w-dish)' : 'url(#bg-chk-b-dish)'}
								stroke={side === 'w' ? 'rgba(130,104,70,0.32)' : 'rgba(255,235,210,0.1)'}
								stroke-width="1"
							/>
							<circle
								{cx}
								{cy}
								r={CHECKER_R * 0.44}
								fill="none"
								stroke={side === 'w' ? 'rgba(130,104,70,0.22)' : 'rgba(255,235,210,0.08)'}
								stroke-width="1"
							/>
						{:else}
							<circle
								{cx}
								{cy}
								r={CHECKER_R}
								fill={checkerFill(side)}
								stroke={isSel && isTop ? '#f59e0b' : checkerStroke(side)}
								stroke-width={isSel && isTop ? 3 : 2}
							/>
							<circle
								{cx}
								{cy}
								r={CHECKER_R * 0.72}
								fill="none"
								stroke={checkerRing(side)}
								stroke-width="1.5"
							/>
						{/if}
						{#if isTop && absCount > 5}
							<text x={cx} y={cy + 5.5} class="stack-num" fill={badgeFill(side)}>{absCount}</text>
						{/if}
					{/each}
				{/if}

				<!-- Legal target landing pad -->
				{#if target}
					{@const ty = TOP_Y + Math.min(absCount, 4) * STEP_Y + CHECKER_R + 4}
					<circle
						{cx}
						cy={ty}
						r={CHECKER_R * 0.78}
						fill={target.capture ? 'rgba(239,68,68,0.22)' : 'rgba(34,197,94,0.22)'}
						stroke={target.capture ? '#ef4444' : '#22c55e'}
						stroke-width="2.5"
					/>
					<circle {cx} cy={ty} r="8" fill={target.capture ? '#ef4444' : '#22c55e'} opacity="0.95" />
				{:else if isHintTo}
					{@const hy = TOP_Y + Math.min(absCount, 4) * STEP_Y + CHECKER_R + 4}
					<circle
						{cx}
						cy={hy}
						r={CHECKER_R * 0.72}
						fill="rgba(34,197,94,0.18)"
						stroke="#22c55e"
						stroke-width="2.5"
						stroke-dasharray="5 4"
					/>
				{/if}
			</g>
		{/each}

		<!-- Bottom 12 points -->
		{#each botPoints as pt, col (pt)}
			{@const sq = 'p' + pt}
			{@const x = colX(col)}
			{@const cx = x + PT_W / 2}
			{@const count = board.points[pt]}
			{@const side: Side | null = count > 0 ? 'w' : count < 0 ? 'b' : null}
			{@const absCount = Math.abs(count)}
			{@const isSel = selected === sq}
			{@const target = targetsByTo[sq]}
			{@const canPick = interactive && (movableFrom.has(sq) || !!target)}
			{@const isHintFrom = hint?.from === sq}
			{@const isHintTo = hint?.to === sq}
			{@const isLastFrom = lastMove?.from === sq}
			{@const isLastTo = lastMove?.to === sq}
			<g
				class={['pt', { clickable: canPick, selected: isSel }]}
				data-testid={'bg-point-' + pt}
				role={canPick ? 'button' : undefined}
				tabindex={canPick ? 0 : undefined}
				aria-label={`Point ${pt}`}
				onclick={() => clickPoint(sq)}
				onkeydown={(e) => keyPoint(e, sq)}
			>
				<rect {x} y={BOT_Y - PT_H - 22} width={PT_W} height={PT_H + 22} fill="transparent" />

				<path
					d={botPointPath(x)}
					fill={col % 2 === 0 ? 'url(#bg-pt-grn-bot)' : 'url(#bg-pt-red-bot)'}
					stroke="rgba(255,244,224,0.22)"
					stroke-width="1"
				/>

				<text x={cx} y={BOT_Y + 18} class="pt-num">{pt}</text>

				{#if isLastFrom}
					<circle {cx} cy={BOT_Y - 7} r="3.5" fill="#fbbf24" opacity="0.85" />
				{/if}

				{#if side}
					{@const shown = Math.min(absCount, 5)}
					{#each Array.from({ length: shown }, (_, i) => i) as idx (idx)}
						{@const isTop = idx === shown - 1}
						{@const lift = is3dCheckers && isSel && isTop ? -3 : 0}
						{@const cy = BOT_Y - CHECKER_R - 4 - idx * STEP_Y + lift}
						{#if is3dCheckers}
							<circle
								cx={cx + (isSel && isTop ? 4 : 2.2)}
								cy={cy + (isSel && isTop ? 5.5 : 3.2)}
								r={CHECKER_R}
								fill="rgba(22,11,4,0.34)"
							/>
						{/if}
						{#if isTop && (isSel || isHintFrom || isLastTo)}
							<circle
								{cx}
								{cy}
								r={CHECKER_R + 3.5}
								fill="none"
								stroke={isSel ? '#f59e0b' : isHintFrom ? '#22c55e' : '#eab308'}
								stroke-width={isSel ? 3.5 : 2.5}
								opacity={isLastTo && !isSel && !isHintFrom ? 0.72 : 0.95}
							/>
						{/if}
						{#if is3dCheckers}
							<circle
								{cx}
								{cy}
								r={CHECKER_R}
								fill={side === 'w' ? 'url(#bg-chk-w)' : 'url(#bg-chk-b)'}
								stroke={side === 'w' ? '#9c8360' : '#4a3d34'}
								stroke-width="1.2"
							/>
							<circle
								{cx}
								{cy}
								r={CHECKER_R * 0.68}
								fill={side === 'w' ? 'url(#bg-chk-w-dish)' : 'url(#bg-chk-b-dish)'}
								stroke={side === 'w' ? 'rgba(130,104,70,0.32)' : 'rgba(255,235,210,0.1)'}
								stroke-width="1"
							/>
							<circle
								{cx}
								{cy}
								r={CHECKER_R * 0.44}
								fill="none"
								stroke={side === 'w' ? 'rgba(130,104,70,0.22)' : 'rgba(255,235,210,0.08)'}
								stroke-width="1"
							/>
						{:else}
							<circle
								{cx}
								{cy}
								r={CHECKER_R}
								fill={checkerFill(side)}
								stroke={isSel && isTop ? '#f59e0b' : checkerStroke(side)}
								stroke-width={isSel && isTop ? 3 : 2}
							/>
							<circle
								{cx}
								{cy}
								r={CHECKER_R * 0.72}
								fill="none"
								stroke={checkerRing(side)}
								stroke-width="1.5"
							/>
						{/if}
						{#if isTop && absCount > 5}
							<text x={cx} y={cy + 5.5} class="stack-num" fill={badgeFill(side)}>{absCount}</text>
						{/if}
					{/each}
				{/if}

				{#if target}
					{@const ty = BOT_Y - Math.min(absCount, 4) * STEP_Y - CHECKER_R - 4}
					<circle
						{cx}
						cy={ty}
						r={CHECKER_R * 0.78}
						fill={target.capture ? 'rgba(239,68,68,0.22)' : 'rgba(34,197,94,0.22)'}
						stroke={target.capture ? '#ef4444' : '#22c55e'}
						stroke-width="2.5"
					/>
					<circle {cx} cy={ty} r="8" fill={target.capture ? '#ef4444' : '#22c55e'} opacity="0.95" />
				{:else if isHintTo}
					{@const hy = BOT_Y - Math.min(absCount, 4) * STEP_Y - CHECKER_R - 4}
					<circle
						{cx}
						cy={hy}
						r={CHECKER_R * 0.72}
						fill="rgba(34,197,94,0.18)"
						stroke="#22c55e"
						stroke-width="2.5"
						stroke-dasharray="5 4"
					/>
				{/if}
			</g>
		{/each}

		<!-- Bar checkers -->
		{#each [{ side: topSide, y: H * 0.34 }, { side: botSide, y: H * 0.66 }] as const as slot (slot.side)}
			{@const count = board.bar[slot.side]}
			{@const canPick = interactive && board.turn === slot.side && movableFrom.has('bar')}
			{@const isSel = selected === 'bar' && board.turn === slot.side}
			{@const bx = BAR_X + BAR_W / 2}
			<g
				class={['pt', { clickable: canPick }]}
				data-testid={'bg-bar-' + slot.side}
				role={canPick ? 'button' : undefined}
				tabindex={canPick ? 0 : undefined}
				aria-label={`Bar ${slot.side}`}
				onclick={() => canPick && clickPoint('bar')}
				onkeydown={(e) => canPick && keyPoint(e, 'bar')}
			>
				{#if count > 0}
					{#if is3dCheckers}
						<circle cx={bx + 2} cy={slot.y + 3.5} r={CHECKER_R * 0.9} fill="rgba(0,0,0,0.42)" />
						{#if isSel}
							<circle
								cx={bx}
								cy={slot.y}
								r={CHECKER_R * 0.9 + 3.5}
								fill="none"
								stroke="#f59e0b"
								stroke-width="3.5"
							/>
						{/if}
						<circle
							cx={bx}
							cy={slot.y}
							r={CHECKER_R * 0.9}
							fill={slot.side === 'w' ? 'url(#bg-chk-w)' : 'url(#bg-chk-b)'}
							stroke={slot.side === 'w' ? '#9c8360' : '#4a3d34'}
							stroke-width="1.2"
						/>
						<circle
							cx={bx}
							cy={slot.y}
							r={CHECKER_R * 0.6}
							fill={slot.side === 'w' ? 'url(#bg-chk-w-dish)' : 'url(#bg-chk-b-dish)'}
						/>
					{:else}
						<circle
							cx={bx}
							cy={slot.y}
							r={CHECKER_R * 0.9}
							fill={checkerFill(slot.side)}
							stroke={isSel ? '#f59e0b' : checkerStroke(slot.side)}
							stroke-width={isSel ? 3.5 : 2}
						/>
						<circle
							cx={bx}
							cy={slot.y}
							r={CHECKER_R * 0.65}
							fill="none"
							stroke={checkerRing(slot.side)}
							stroke-width="1.5"
						/>
					{/if}
					<text x={bx} y={slot.y + 5.5} class="stack-num" fill={badgeFill(slot.side)}>
						{count}
					</text>
				{/if}
			</g>
		{/each}

		<!-- Recessed Bear-Off Trays (top and bottom) -->
		{#each [{ side: topSide, y: TOP_Y + 8, h: FIELD_H / 2 - 14 }, { side: botSide, y: H / 2 + 6, h: FIELD_H / 2 - 14 }] as const as tray (tray.side)}
			{@const offCount = board.off[tray.side]}
			{@const isTarget = board.turn === tray.side && 'off' in targetsByTo}
			<g
				class={['pt', { clickable: interactive && isTarget }]}
				data-testid={'bg-off-' + tray.side}
				role={interactive && isTarget ? 'button' : undefined}
				tabindex={interactive && isTarget ? 0 : undefined}
				aria-label={`Bear off ${tray.side}`}
				onclick={() => isTarget && clickPoint('off')}
				onkeydown={(e) => isTarget && keyPoint(e, 'off')}
			>
				<rect
					x={OFF_X + 7}
					y={tray.y}
					width={OFF_W - 14}
					height={tray.h}
					rx="5"
					fill={isTarget ? 'rgba(34, 197, 94, 0.22)' : 'url(#bg-well)'}
					stroke={isTarget ? '#22c55e' : '#5e371b'}
					stroke-width={isTarget ? 3 : 1.5}
				/>
				{#each Array.from({ length: offCount }, (_, i) => i) as idx (idx)}
					{@const chipH = Math.min(13.5, (tray.h - 16) / 15)}
					{@const chipY =
						tray.side === topSide
							? tray.y + 7 + idx * (chipH + 1.2)
							: tray.y + tray.h - 7 - (idx + 1) * (chipH + 1.2)}
					<rect
						x={OFF_X + 12}
						y={chipY}
						width={OFF_W - 24}
						height={chipH}
						rx={is3dCheckers ? 3 : 2.5}
						fill={is3dCheckers
							? tray.side === 'w'
								? '#efe2ca'
								: '#2c231e'
							: checkerFill(tray.side)}
						stroke={checkerStroke(tray.side)}
						stroke-width="1"
					/>
					{#if is3dCheckers}
						<line
							x1={OFF_X + 16}
							y1={chipY + 2.5}
							x2={OFF_X + OFF_W - 16}
							y2={chipY + 2.5}
							stroke={tray.side === 'w' ? 'rgba(255,255,255,0.75)' : 'rgba(255,235,210,0.16)'}
							stroke-width="1.5"
							stroke-linecap="round"
						/>
					{/if}
				{/each}
				{#if offCount > 0}
					<text
						x={OFF_X + OFF_W / 2}
						y={tray.side === topSide ? tray.y + tray.h - 8 : tray.y + 18}
						class="off-num"
					>
						{offCount}
					</text>
				{/if}
			</g>
		{/each}
	</svg>

	<!-- Real 3D Dice Overlay with physics throw & bounce -->
	<BackgammonDice3D
		roll={board.roll}
		remaining={board.remaining}
		turn={board.turn}
		turnIndex={board.turnIndex}
		sideOnRight={diceOnRight}
		animate={animateDice}
		speed={diceSpeed}
		{sound}
	/>
</div>

<style>
	.bg-wrap {
		position: relative;
		width: 100%;
		height: 100%;
		aspect-ratio: 840 / 600;
		container-type: inline-size;
		display: flex;
		align-items: center;
		justify-content: center;
		user-select: none;
		touch-action: manipulation;
	}

	.bg-svg {
		width: 100%;
		height: 100%;
		display: block;
		border-radius: 18px;
		box-shadow:
			0 18px 42px rgba(0, 0, 0, 0.38),
			0 4px 12px rgba(0, 0, 0, 0.24);
	}

	.pt.clickable {
		cursor: pointer;
	}

	.pt:focus-visible {
		outline: none;
	}

	.pt-num {
		fill: #d7bc93;
		font-size: 11.5px;
		font-weight: 700;
		letter-spacing: 0.02em;
		text-anchor: middle;
		opacity: 0.8;
		pointer-events: none;
	}

	.stack-num {
		font-size: 14.5px;
		font-weight: 800;
		text-anchor: middle;
		pointer-events: none;
	}

	.off-num {
		fill: #f0dbb5;
		font-size: 12.5px;
		font-weight: 800;
		text-anchor: middle;
		pointer-events: none;
	}
</style>
