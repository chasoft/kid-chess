<script lang="ts">
	import type { BackgammonBoardState } from '#lib/game/backgammon.js';
	import type { MoveOption, Side } from '#lib/game/types.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		state: board,
		legalMoves = [],
		selected = null,
		lastMove = null,
		hint = null,
		flipped = false,
		interactive = true,
		onselect = () => {}
	}: {
		state: BackgammonBoardState;
		legalMoves?: MoveOption[];
		selected?: string | null;
		lastMove?: { from: string; to: string } | null;
		hint?: { from: string; to: string } | null;
		flipped?: boolean;
		interactive?: boolean;
		onselect?: (square: string) => void;
	} = $props();

	// SVG geometry (780 × 560)
	const W = 780;
	const H = 560;
	const FRAME = 24;
	const BAR_W = 48;
	const OFF_W = 64;
	const PLAY_W = W - FRAME * 2 - BAR_W - OFF_W - 12;
	const PT_W = PLAY_W / 12; // ~52.66
	const PT_H = 212;
	const TOP_Y = FRAME;
	const BOT_Y = H - FRAME;
	const BAR_X = FRAME + PT_W * 6;
	const RIGHT_X = BAR_X + BAR_W;
	const OFF_X = RIGHT_X + PT_W * 6 + 12;
	const CHECKER_R = Math.min(PT_W * 0.44, 21.5);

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

	const movableFrom = $derived(new Set(legalMoves.map((m) => m.from)));
	const targetsByTo = $derived.by(() => {
		const map: Record<string, MoveOption> = {};
		if (!selected) return map;
		for (const m of legalMoves) {
			if (m.from === selected) map[m.to] = m;
		}
		return map;
	});

	/** Dice to display, marking which ones have already been used this turn. */
	const diceChips = $derived.by(() => {
		const full =
			board.roll[0] === board.roll[1]
				? [board.roll[0], board.roll[0], board.roll[0], board.roll[0]]
				: [board.roll[0], board.roll[1]];
		const rem = [...board.remaining];
		return full.map((val, idx) => {
			const i = rem.indexOf(val);
			const used = i === -1;
			if (!used) rem.splice(i, 1);
			return { val, used, idx };
		});
	});

	const PIP_POS: Record<number, [number, number][]> = {
		1: [[0.5, 0.5]],
		2: [
			[0.27, 0.27],
			[0.73, 0.73]
		],
		3: [
			[0.27, 0.27],
			[0.5, 0.5],
			[0.73, 0.73]
		],
		4: [
			[0.27, 0.27],
			[0.73, 0.27],
			[0.27, 0.73],
			[0.73, 0.73]
		],
		5: [
			[0.27, 0.27],
			[0.73, 0.27],
			[0.5, 0.5],
			[0.27, 0.73],
			[0.73, 0.73]
		],
		6: [
			[0.27, 0.24],
			[0.73, 0.24],
			[0.27, 0.5],
			[0.73, 0.5],
			[0.27, 0.76],
			[0.73, 0.76]
		]
	};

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
		return side === 'w' ? '#2a231e' : '#fbf7ee';
	}

	const topSide: Side = $derived(flipped ? 'w' : 'b');
	const botSide: Side = $derived(flipped ? 'b' : 'w');
	const DIE_SIZE = 38;
	const DIE_GAP = 10;
	const diceStartX = $derived(
		(board.turn === botSide ? RIGHT_X + PT_W * 3 : FRAME + PT_W * 3) -
			(diceChips.length * DIE_SIZE + (diceChips.length - 1) * DIE_GAP) / 2
	);
	const diceY = H / 2 - DIE_SIZE / 2;
</script>

<div class="bg-wrap" data-testid="board-canvas" data-game="backgammon" data-flipped={flipped}>
	<svg class="bg-svg" viewBox={`0 0 ${W} ${H}`} role="region" aria-label={t('game.backgammon')}>
		<!-- Wooden outer frame -->
		<rect x="0" y="0" width={W} height={H} rx="14" fill="#5b3719" />
		<!-- Playing field halves -->
		<rect x={FRAME} y={TOP_Y} width={PT_W * 6} height={H - FRAME * 2} rx="4" fill="#e8d4ae" />
		<rect x={RIGHT_X} y={TOP_Y} width={PT_W * 6} height={H - FRAME * 2} rx="4" fill="#e8d4ae" />
		<!-- Center bar -->
		<rect x={BAR_X} y={TOP_Y} width={BAR_W} height={H - FRAME * 2} fill="#462811" />
		<line
			x1={BAR_X + BAR_W / 2}
			y1={TOP_Y}
			x2={BAR_X + BAR_W / 2}
			y2={BOT_Y}
			stroke="#6f4523"
			stroke-width="2"
		/>
		<!-- Bear-off tray -->
		<rect x={OFF_X} y={TOP_Y} width={OFF_W} height={H - FRAME * 2} rx="6" fill="#3e230e" />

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
			{@const isHint = hint && (hint.from === sq || hint.to === sq)}
			{@const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq)}
			<g
				class={['pt', { clickable: canPick }]}
				data-testid={'bg-point-' + pt}
				role={canPick ? 'button' : undefined}
				tabindex={canPick ? 0 : undefined}
				aria-label={`Point ${pt}`}
				onclick={() => clickPoint(sq)}
				onkeydown={(e) => keyPoint(e, sq)}
			>
				<!-- Hit area -->
				<rect {x} y={TOP_Y} width={PT_W} height={PT_H + 18} fill="transparent" />
				<!-- Triangle -->
				<polygon
					points={`${x + 2},${TOP_Y} ${x + PT_W - 2},${TOP_Y} ${cx},${TOP_Y + PT_H}`}
					fill={col % 2 === 0 ? '#a83c2d' : '#314c3f'}
					stroke={isSel
						? '#f59e0b'
						: target
							? target.capture
								? '#ef4444'
								: '#22c55e'
							: isHint
								? '#16a34a'
								: isLast
									? '#eab308'
									: 'none'}
					stroke-width={isSel || target || isHint ? 3.5 : isLast ? 2 : 0}
				/>
				<!-- Point number -->
				<text x={cx} y={TOP_Y - 7} class="pt-num">{pt}</text>
				<!-- Target dot -->
				{#if target}
					<circle
						{cx}
						cy={TOP_Y + Math.min(absCount, 4) * (CHECKER_R * 1.82) + CHECKER_R + 4}
						r="8"
						fill={target.capture ? '#ef4444' : '#22c55e'}
						opacity="0.92"
					/>
				{/if}
				<!-- Checkers -->
				{#if side}
					{@const shown = Math.min(absCount, 5)}
					{#each Array.from({ length: shown }, (_, i) => i) as idx (idx)}
						{@const cy = TOP_Y + CHECKER_R + 3 + idx * (CHECKER_R * 1.82)}
						<circle
							{cx}
							{cy}
							r={CHECKER_R}
							fill={checkerFill(side)}
							stroke={isSel && idx === shown - 1 ? '#f59e0b' : checkerStroke(side)}
							stroke-width={isSel && idx === shown - 1 ? 3.5 : 2}
						/>
						<circle
							{cx}
							{cy}
							r={CHECKER_R * 0.72}
							fill="none"
							stroke={checkerRing(side)}
							stroke-width="1.5"
						/>
						{#if idx === shown - 1 && absCount > 5}
							<text x={cx} y={cy + 5} class="stack-num" fill={badgeFill(side)}>{absCount}</text>
						{/if}
					{/each}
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
			{@const isHint = hint && (hint.from === sq || hint.to === sq)}
			{@const isLast = lastMove && (lastMove.from === sq || lastMove.to === sq)}
			<g
				class={['pt', { clickable: canPick }]}
				data-testid={'bg-point-' + pt}
				role={canPick ? 'button' : undefined}
				tabindex={canPick ? 0 : undefined}
				aria-label={`Point ${pt}`}
				onclick={() => clickPoint(sq)}
				onkeydown={(e) => keyPoint(e, sq)}
			>
				<rect {x} y={BOT_Y - PT_H - 18} width={PT_W} height={PT_H + 18} fill="transparent" />
				<polygon
					points={`${x + 2},${BOT_Y} ${x + PT_W - 2},${BOT_Y} ${cx},${BOT_Y - PT_H}`}
					fill={col % 2 === 0 ? '#314c3f' : '#a83c2d'}
					stroke={isSel
						? '#f59e0b'
						: target
							? target.capture
								? '#ef4444'
								: '#22c55e'
							: isHint
								? '#16a34a'
								: isLast
									? '#eab308'
									: 'none'}
					stroke-width={isSel || target || isHint ? 3.5 : isLast ? 2 : 0}
				/>
				<text x={cx} y={BOT_Y + 16} class="pt-num">{pt}</text>
				{#if target}
					<circle
						{cx}
						cy={BOT_Y - Math.min(absCount, 4) * (CHECKER_R * 1.82) - CHECKER_R - 4}
						r="8"
						fill={target.capture ? '#ef4444' : '#22c55e'}
						opacity="0.92"
					/>
				{/if}
				{#if side}
					{@const shown = Math.min(absCount, 5)}
					{#each Array.from({ length: shown }, (_, i) => i) as idx (idx)}
						{@const cy = BOT_Y - CHECKER_R - 3 - idx * (CHECKER_R * 1.82)}
						<circle
							{cx}
							{cy}
							r={CHECKER_R}
							fill={checkerFill(side)}
							stroke={isSel && idx === shown - 1 ? '#f59e0b' : checkerStroke(side)}
							stroke-width={isSel && idx === shown - 1 ? 3.5 : 2}
						/>
						<circle
							{cx}
							{cy}
							r={CHECKER_R * 0.72}
							fill="none"
							stroke={checkerRing(side)}
							stroke-width="1.5"
						/>
						{#if idx === shown - 1 && absCount > 5}
							<text x={cx} y={cy + 5} class="stack-num" fill={badgeFill(side)}>{absCount}</text>
						{/if}
					{/each}
				{/if}
			</g>
		{/each}

		<!-- Bar checkers -->
		{#each [{ side: topSide, y: H * 0.32 }, { side: botSide, y: H * 0.68 }] as const as slot (slot.side)}
			{@const count = board.bar[slot.side]}
			{@const canPick = interactive && board.turn === slot.side && movableFrom.has('bar')}
			{@const isSel = selected === 'bar' && board.turn === slot.side}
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
					<circle
						cx={BAR_X + BAR_W / 2}
						cy={slot.y}
						r={CHECKER_R * 0.92}
						fill={checkerFill(slot.side)}
						stroke={isSel ? '#f59e0b' : checkerStroke(slot.side)}
						stroke-width={isSel ? 3.5 : 2}
					/>
					<text x={BAR_X + BAR_W / 2} y={slot.y + 5} class="stack-num" fill={badgeFill(slot.side)}>
						{count}
					</text>
				{/if}
			</g>
		{/each}

		<!-- Bear-off trays (top and bottom) -->
		{#each [{ side: topSide, y: TOP_Y + 8, h: (H - FRAME * 2) / 2 - 14 }, { side: botSide, y: H / 2 + 6, h: (H - FRAME * 2) / 2 - 14 }] as const as tray (tray.side)}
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
					x={OFF_X + 6}
					y={tray.y}
					width={OFF_W - 12}
					height={tray.h}
					rx="4"
					fill={isTarget ? 'rgba(34, 197, 94, 0.25)' : '#2d1809'}
					stroke={isTarget ? '#22c55e' : '#6c4221'}
					stroke-width={isTarget ? 3 : 1.5}
				/>
				{#each Array.from({ length: offCount }, (_, i) => i) as idx (idx)}
					{@const chipH = Math.min(13, (tray.h - 14) / 15)}
					<rect
						x={OFF_X + 12}
						y={tray.side === topSide
							? tray.y + 6 + idx * (chipH + 1)
							: tray.y + tray.h - 6 - (idx + 1) * (chipH + 1)}
						width={OFF_W - 24}
						height={chipH}
						rx="2"
						fill={checkerFill(tray.side)}
						stroke={checkerStroke(tray.side)}
						stroke-width="1"
					/>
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

		<!-- Dice displayed in the center strip -->
		<g data-testid="bg-dice">
			{#each diceChips as die (die.idx)}
				{@const dx = diceStartX + die.idx * (DIE_SIZE + DIE_GAP)}
				<g opacity={die.used ? 0.34 : 1}>
					<rect
						x={dx}
						y={diceY}
						width={DIE_SIZE}
						height={DIE_SIZE}
						rx="7"
						fill={board.turn === 'w' ? '#fffdf8' : '#2d2520'}
						stroke={board.turn === 'w' ? '#8c7253' : '#9c8672'}
						stroke-width="2"
					/>
					{#each PIP_POS[die.val] ?? [] as [px, py], pi (pi)}
						<circle
							cx={dx + px * DIE_SIZE}
							cy={diceY + py * DIE_SIZE}
							r="3.6"
							fill={board.turn === 'w' ? '#1f1a16' : '#f8f2e7'}
						/>
					{/each}
				</g>
			{/each}
		</g>
	</svg>
</div>

<style>
	.bg-wrap {
		width: 100%;
		max-width: 780px;
		aspect-ratio: 780 / 560;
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
		border-radius: 14px;
		box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22);
	}

	.pt.clickable {
		cursor: pointer;
	}

	.pt:focus-visible {
		outline: none;
	}

	.pt-num {
		fill: #e8d4ae;
		font-size: 11px;
		font-weight: 700;
		text-anchor: middle;
		opacity: 0.82;
	}

	.stack-num {
		font-size: 14px;
		font-weight: 800;
		text-anchor: middle;
		pointer-events: none;
	}

	.off-num {
		fill: #f3dfb8;
		font-size: 12px;
		font-weight: 800;
		text-anchor: middle;
		pointer-events: none;
	}
</style>
