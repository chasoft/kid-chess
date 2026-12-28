<script lang="ts">
	import Board from '#lib/board/Board.svelte';
	import type { BoardState } from '#lib/board/renderer.js';
	import EvalGraph from '#lib/components/EvalGraph.svelte';
	import {
		MOVE_QUALITIES,
		QUALITY_INFO,
		replayFrames,
		type EvalPoint,
		type MoveCounts
	} from '#lib/analytics/analytics.js';
	import type { GameType } from '#lib/types.js';

	let {
		gameType,
		moves,
		evals,
		accuracy,
		moveCounts,
		title,
		flipped = false,
		onclose,
		closeLabel = '✕ Close'
	}: {
		gameType: GameType;
		moves: string;
		evals: EvalPoint[];
		accuracy: number | null;
		moveCounts: MoveCounts;
		title: string;
		flipped?: boolean;
		onclose: () => void;
		closeLabel?: string;
	} = $props();

	const built = $derived(replayFrames(gameType, moves));
	const lastPly = $derived(built.frames.length - 1);
	let ply = $state(0);
	const at = $derived(Math.min(ply, lastPly));
	const frame = $derived(built.frames[at]);
	const point = $derived(evals.find((e) => e.ply === at));

	const board = $derived.by((): BoardState => ({
		gameType,
		files: built.files,
		ranks: built.ranks,
		intersections: built.intersections,
		pieces: frame.pieces,
		selected: null,
		targets: [],
		lastMove: frame.lastMove,
		checkedKing: frame.checkedKing,
		flipped,
		ply: at,
		over: frame.over
	}));

	function go(next: number) {
		ply = Math.max(0, Math.min(lastPly, next));
	}

	function onKey(e: KeyboardEvent) {
		if (e.key === 'ArrowLeft') go(at - 1);
		else if (e.key === 'ArrowRight') go(at + 1);
		else if (e.key === 'Home') go(0);
		else if (e.key === 'End') go(lastPly);
		else return;
		e.preventDefault();
	}

	const noop = () => {};
</script>

<svelte:window onkeydown={onKey} />

<div class="replay" data-testid="replay" data-ply={at} data-plies={lastPly}>
	<div class="stage" data-testid="board-stage">
		<Board {board} ontap={noop} ondrop={noop} />
	</div>

	<aside class="panel">
		<div class="head">
			<strong class="title" data-testid="replay-title">{title}</strong>
			<button type="button" class="btn" data-testid="replay-close" onclick={onclose}>
				{closeLabel}
			</button>
		</div>

		<div class="summary-line">
			<span class="acc" data-testid="replay-accuracy">
				🎯 {accuracy === null ? '–' : accuracy + '%'}
			</span>
			{#each MOVE_QUALITIES as q (q)}
				<span class="pill" title={QUALITY_INFO[q].label} style:--c={QUALITY_INFO[q].color}>
					{QUALITY_INFO[q].icon}
					{moveCounts[q]}
				</span>
			{/each}
		</div>

		<div class="graph-box">
			<EvalGraph {evals} plies={lastPly} current={at} onselect={go} red={gameType === 'xiangqi'} />
		</div>

		<p class="now" data-testid="replay-move">
			{#if at === 0}
				Starting position
			{:else}
				{Math.ceil(at / 2)}. {frame.side === 'b' ? '… ' : ''}{frame.label}
				{#if point?.quality}
					· {QUALITY_INFO[point.quality].icon} {QUALITY_INFO[point.quality].label}
				{/if}
			{/if}
			<span class="muted">({at}/{lastPly})</span>
		</p>

		<div class="controls" role="group" aria-label="Replay controls">
			<button
				type="button"
				class="btn"
				data-testid="replay-first"
				aria-label="First move"
				onclick={() => go(0)}
				disabled={at === 0}
			>
				⏮
			</button>
			<button
				type="button"
				class="btn"
				data-testid="replay-prev"
				aria-label="Previous move"
				onclick={() => go(at - 1)}
				disabled={at === 0}
			>
				◀
			</button>
			<button
				type="button"
				class="btn"
				data-testid="replay-next"
				aria-label="Next move"
				onclick={() => go(at + 1)}
				disabled={at === lastPly}
			>
				▶
			</button>
			<button
				type="button"
				class="btn"
				data-testid="replay-last"
				aria-label="Last move"
				onclick={() => go(lastPly)}
				disabled={at === lastPly}
			>
				⏭
			</button>
		</div>

		<ol class="moves" data-testid="replay-moves">
			{#each built.frames.slice(1) as f (f.ply)}
				<li>
					<button
						type="button"
						class:active={f.ply === at}
						data-testid={'replay-ply-' + f.ply}
						onclick={() => go(f.ply)}
					>
						{#if f.side === 'w'}<span class="num">{Math.ceil(f.ply / 2)}.</span>{/if}
						{f.label}
						{#if evals.find((e) => e.ply === f.ply)?.quality}
							{QUALITY_INFO[evals.find((e) => e.ply === f.ply)!.quality!].icon}
						{/if}
					</button>
				</li>
			{/each}
		</ol>
	</aside>
</div>

<style>
	.replay {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr) auto;
		gap: 8px;
	}
	.stage {
		min-width: 0;
		min-height: 0;
		display: flex;
		align-items: stretch;
		justify-content: center;
	}
	.panel {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 6px;
		align-items: center;
	}
	.head {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.title {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.head .btn {
		min-height: 40px;
		padding: 4px 12px;
	}
	.summary-line {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		align-items: center;
	}
	.acc {
		font-weight: 900;
	}
	.pill {
		font-size: 0.78rem;
		font-weight: 800;
		padding: 1px 6px;
		border-radius: 999px;
		border: 2px solid var(--c);
	}
	.graph-box {
		height: 64px;
		grid-column: 1 / -1;
	}
	.now {
		margin: 0;
		font-weight: 800;
		font-size: 0.9rem;
	}
	.controls {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 4px;
	}
	.controls .btn {
		min-height: 44px;
		padding: 4px;
		font-size: 1.1rem;
	}
	.moves {
		grid-column: 1 / -1;
		list-style: none;
		margin: 0;
		padding: 4px;
		height: 44px;
		display: flex;
		flex-wrap: wrap;
		gap: 2px 4px;
		align-content: flex-start;
		overflow-y: auto;
		background: var(--surface-2);
		border-radius: 12px;
	}
	.moves button {
		border: 0;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-weight: 700;
		padding: 2px 6px;
		border-radius: 8px;
		cursor: pointer;
	}
	.moves button.active {
		background: var(--accent);
		color: var(--accent-text);
	}
	.num {
		color: var(--muted);
	}

	@media (orientation: landscape) and (min-width: 768px) {
		.replay {
			grid-template-columns: minmax(0, 1fr) clamp(300px, 28vw, 360px);
			grid-template-rows: minmax(0, 1fr);
			gap: 12px;
		}
		.panel {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 10px;
			padding: 12px;
			background: var(--surface);
			border: 2px solid var(--border);
			border-radius: 22px;
			overflow: hidden;
		}
		.graph-box {
			height: 120px;
			flex: none;
		}
		.moves {
			flex: 1;
			height: auto;
			min-height: 40px;
		}
	}

	@media (min-width: 601px) and (orientation: portrait) {
		.graph-box {
			height: 96px;
		}
		.moves {
			height: 72px;
		}
	}
</style>
