<script lang="ts">
	import { trapDialog } from '#lib/dialog.js';
	import Board from '#lib/board/Board.svelte';
	import { config, setConfig } from '#lib/url-config.svelte.js';
	import { db } from '#lib/db.js';
	import {
		clearNotes,
		removeNote,
		emptyNotes,
		mainKey,
		readNoteBook,
		storeNotes,
		toggleNote,
		undoNote,
		type Mark,
		type Note,
		type NoteBook,
		type NoteState
	} from '#lib/annotate/model.js';
	import { loadAnnotateTools, noteTool } from '#lib/annotate/session.svelte.js';
	import type { BoardState } from '#lib/board/renderer.js';
	import EvalGraph from '#lib/components/EvalGraph.svelte';
	import { moveKey } from '#lib/move-navigation.js';
	import ShogiHand from '#lib/components/ShogiHand.svelte';
	import BackgammonBoard from '#lib/components/BackgammonBoard.svelte';
	import ButtonGroup from '#lib/components/ButtonGroup.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MoveBadge from '#lib/components/MoveBadge.svelte';
	import MoveText from '#lib/components/MoveText.svelte';
	import { moveText, numberedMove } from '#lib/move-text.js';
	import {
		MOVE_QUALITIES,
		QUALITY_INFO,
		replayFrames,
		reviewStory,
		type EvalPoint,
		type MoveCounts,
		type MoveQuality
	} from '#lib/analytics/analytics.js';
	import type { Game, GameType } from '#lib/types.js';
	import { t, tParts, type MessageKey } from '#lib/i18n/index.svelte.js';

	let {
		gameType,
		moves,
		evals,
		accuracy,
		moveCounts,
		title,
		flipped = false,
		vsComputer = true,
		gameId = undefined,
		notes: savedNotes = undefined,
		setup = undefined,
		result = undefined,
		initialPly = 0,
		onclose,
		closeLabel = undefined
	}: {
		gameType: GameType;
		moves: string;
		evals: EvalPoint[];
		accuracy: number | null;
		moveCounts: MoveCounts;
		title: string;
		flipped?: boolean;
		vsComputer?: boolean;
		/** Saved game id, so drawings made here are stored with it. */
		gameId?: string;
		notes?: NoteBook;
		/** Cờ Úp hidden starting shuffle. */
		setup?: unknown;
		/** How the game ended for the kid; a steady win is only praised when it is a win. */
		result?: Game['result'];
		/** Starting ply to jump directly to a specific mistake or turning point. */
		initialPly?: number;
		onclose: () => void;
		closeLabel?: string;
	} = $props();

	const built = $derived(replayFrames(gameType, moves, setup));
	/** Games saved without move grades: no graph or accuracy to show. */
	const graded = $derived(
		gameType !== 'jieqi' &&
			gameType !== 'gomoku' &&
			gameType !== 'shogi' &&
			gameType !== 'backgammon'
	);
	const lastPly = $derived(built.frames.length - 1);
	let manualPly = $state<number | null>(null);
	const at = $derived(Math.max(0, Math.min(lastPly, manualPly ?? initialPly)));
	const frame = $derived(built.frames[at]);
	const point = $derived(evals.find((e) => e.ply === at));

	const othelloCounts = $derived.by(() => {
		if (gameType !== 'othello') return null;
		let black = 0;
		let white = 0;
		for (const p of frame.pieces) {
			if (p.side === 'w') black++;
			else white++;
		}
		return { black, white };
	});

	const board = $derived.by((): BoardState => ({
		gameType,
		setup,
		files: built.files,
		ranks: built.ranks,
		intersections: built.intersections,
		pieces: frame.pieces,
		selected: null,
		targets: [],
		lastMove: frame.lastMove,
		playerSide: vsComputer ? (flipped ? 'b' : 'w') : undefined,
		checkedKing: frame.checkedKing,
		winLine: frame.winLine,
		flipped,
		ply: at,
		over: frame.over
	}));

	/** The order of Shogi hand trays (opponent on top, player on bottom). */
	const handSides: readonly ('w' | 'b')[] = $derived(flipped ? ['w', 'b'] : ['b', 'w']);

	function go(next: number) {
		manualPly = Math.max(0, Math.min(lastPly, next));
	}

	let replayEl = $state<HTMLDivElement | null>(null);
	function onKey(e: KeyboardEvent) {
		if (lastPly <= 0) return;
		const key = moveKey(e, replayEl);
		if (!key) return;
		e.preventDefault();
		go(key === 'first' ? 0 : key === 'last' ? lastPly : at + (key === 'next' ? 1 : -1));
	}

	/** The quality whose moves are listed under the pills. */
	let picked = $state<MoveQuality | null>(null);
	/** The same moves the pills count: against the computer, only the kid's. */
	const pickedMoves = $derived.by(() => {
		if (!picked) return [];
		const kid = flipped ? 'b' : 'w';
		return built.frames.filter(
			(f) =>
				f.ply > 0 &&
				(!vsComputer || f.side === kid) &&
				evals.some((e) => e.ply === f.ply && e.quality === picked)
		);
	});
	function pickQuality(q: MoveQuality) {
		picked = picked === q ? null : q;
		if (picked && !pickedMoves.some((f) => f.ply === at) && pickedMoves.length)
			go(pickedMoves[0].ply);
	}

	const story = $derived.by(() => {
		const turn = reviewStory(evals, flipped ? 'b' : 'w', result);
		if (!turn) return [];
		if (turn.ply === undefined) return [{ text: t(turn.key) }];
		const f = built.frames[turn.ply];
		const quality = evals.find((e) => e.ply === turn.ply)?.quality;
		return f
			? tParts(turn.key, {
					move: numberedMove(f.label, turn.ply, f.side, quality, turn.ply)
				})
			: [];
	});
	/** What the computer would have played instead of the slip on screen. */
	const better = $derived(
		point?.bestMove &&
			(point.quality === 'inaccuracy' || point.quality === 'mistake' || point.quality === 'blunder')
			? tParts('chart.better', { move: numberedMove(point.bestMove, at, frame.side, 'best') })
			: null
	);

	const noop = () => {};

	/** Board and chart only. Annotating needs the drawing tools, so it ends the zoom. */
	let zoomWanted = $state(false);
	const zoomed = $derived(zoomWanted && !config.annotate);
	function onEscape() {
		if (zoomed) zoomWanted = false;
		else onclose();
	}

	let noteState = $state.raw<NoteState>({ ...emptyNotes(), book: readNoteBook(savedNotes) ?? {} });
	let AnnotateTools = $state.raw<Awaited<ReturnType<typeof loadAnnotateTools>>['default'] | null>(
		null
	);
	const annotate = $derived(config.annotate);
	$effect(() => {
		if (annotate && !AnnotateTools)
			void loadAnnotateTools().then((m) => (AnnotateTools = m.default));
	});
	const noteKey = $derived(mainKey(at));
	const currentNotes = $derived(noteState.book[noteKey] ?? []);
	function commitNotes(next: NoteState) {
		if (next === noteState) return;
		noteState = next;
		if (gameId) void db.games.update(gameId, { notes: storeNotes(noteState.book) });
	}
	const noteArrow = (from: string, to: string) =>
		commitNotes(toggleNote(noteState, noteKey, { kind: 'arrow', from, to, color: noteTool.color }));
	const noteMark = (square: string, mark: Mark) =>
		commitNotes(
			toggleNote(noteState, noteKey, { kind: 'mark', square, mark, color: noteTool.color })
		);
	const noteRemove = (note: Note, afterFirstTap: boolean) =>
		commitNotes(removeNote(noteState, noteKey, note, afterFirstTap));
</script>

<svelte:window onkeydown={onKey} />

<div
	class={['replay', { zoomed }]}
	style:--board-ratio={built.files / built.ranks}
	bind:this={replayEl}
	data-testid="replay"
	data-ply={at}
	data-plies={lastPly}
	role="dialog"
	aria-modal="true"
	aria-label={title}
	use:trapDialog={onEscape}
>
	<div class="stage" data-testid="board-stage">
		{#if gameType === 'backgammon' && frame.bgBoard}
			<div class="bg-stage-fit">
				<BackgammonBoard
					state={frame.bgBoard}
					lastMove={frame.lastMove}
					{flipped}
					interactive={false}
					animateDice={false}
					checkerStyle={config.bgcheckers}
				/>
			</div>
		{:else}
			<Board
				{board}
				ontap={noop}
				ondrop={noop}
				notes={currentNotes}
				{annotate}
				noteColor={noteTool.color}
				noteMark={noteTool.mark}
				onnotearrow={noteArrow}
				onnotemark={noteMark}
				onnoteremove={noteRemove}
			/>
		{/if}
	</div>

	<aside class={['panel', { annotating: annotate }]}>
		<div class="head">
			<strong class="title" data-testid="replay-title">{title}</strong>
			<button type="button" class="back-link" data-testid="replay-close" onclick={onclose}>
				<Icon name={closeLabel ? 'arrow-left' : 'close'} size={14} />
				<span>{closeLabel ?? t('replay.close')}</span>
			</button>
		</div>

		{#if graded}<div class="graph-box">
				<EvalGraph
					{evals}
					plies={lastPly}
					current={at}
					onselect={go}
					marks={picked ? pickedMoves.map((f) => f.ply) : undefined}
					you={flipped ? 'b' : 'w'}
					{vsComputer}
				/>
				<button
					type="button"
					class="zoom-toggle"
					data-testid="replay-zoom"
					aria-label={t(zoomed ? 'replay.zoomOut' : 'replay.zoomIn')}
					title={t(zoomed ? 'replay.zoomOut' : 'replay.zoomIn')}
					onclick={() => (zoomWanted = !zoomed)}
				>
					<Icon name={zoomed ? 'minimize' : 'maximize'} size={14} />
				</button>
			</div>{/if}

		{#if graded && story.length}
			<p class="story" data-testid="replay-story"><MoveText parts={story} onselect={go} /></p>
		{/if}

		{#if graded}<div class="summary-line">
				<span class="acc" data-testid="replay-accuracy">
					<Icon name="target" size={14} />
					{t('progress.accuracy')}
					{accuracy === null ? '–' : accuracy + '%'}
				</span>
				<div class="q-pills">
					{#each MOVE_QUALITIES as q (q)}
						<button
							type="button"
							class="q-pill"
							data-testid="replay-quality-{q}"
							aria-pressed={picked === q}
							disabled={!moveCounts[q]}
							style:--c={QUALITY_INFO[q].color}
							onclick={() => pickQuality(q)}
						>
							<span class="q-pill-dot"></span>
							<span>{moveCounts[q]}</span>
							<span>{t(('quality.' + q) as MessageKey)}</span>
						</button>
					{/each}
				</div>
				{#if picked}
					<div
						class="q-moves"
						role="group"
						aria-label={t(('quality.' + picked) as MessageKey)}
						style:--c={QUALITY_INFO[picked].color}
						data-testid="replay-quality-moves"
					>
						{#each pickedMoves as f (f.ply)}
							<button
								type="button"
								class="q-move"
								data-ply={f.ply}
								aria-current={at === f.ply ? 'step' : undefined}
								onclick={() => go(f.ply)}
							>
								{moveText(numberedMove(f.label, f.ply, f.side))}
							</button>
						{/each}
					</div>
				{/if}
			</div>{/if}

		{#if frame.hands}
			{#each handSides as side (side)}
				<ShogiHand
					{side}
					sideName={t(side === 'w' ? 'side.black' : 'side.white')}
					pieces={frame.hands[side]}
					kanji={config.kanji}
					selected={null}
					enabled={false}
					onpick={noop}
				/>
			{/each}
		{/if}

		<p class="now" data-testid="replay-move">
			{#if at === 0}
				{t('replay.start')}
			{:else}
				<MoveBadge move={numberedMove(frame.label, at, frame.side, point?.quality)} />
				{#if point?.quality}
					· {t(('quality.' + point.quality) as MessageKey)}
				{/if}
				{#if better}<span class="better" data-testid="replay-better">
						· <MoveText parts={better} />
					</span>{/if}
			{/if}
			<span class="muted">({at}/{lastPly})</span>
			{#if othelloCounts}
				<span class="muted" data-testid="replay-othello-counts">
					· {t('othello.discs', othelloCounts)}
				</span>
			{/if}
		</p>

		<div class="nav-row">
			<ButtonGroup label={t('replay.controls')}>
				<button
					type="button"
					class="btn"
					data-testid="replay-first"
					aria-label={t('replay.first')}
					onclick={() => go(0)}
					disabled={at === 0}
				>
					<Icon name="skip-back" size={15} />
				</button>
				<button
					type="button"
					class="btn"
					data-testid="replay-prev"
					aria-label={t('replay.prev')}
					onclick={() => go(at - 1)}
					disabled={at === 0}
				>
					<Icon name="arrow-left" size={15} />
				</button>
				<button
					type="button"
					class="btn"
					data-testid="replay-next"
					aria-label={t('replay.next')}
					onclick={() => go(at + 1)}
					disabled={at === lastPly}
				>
					<Icon name="arrow-right" size={15} />
				</button>
				<button
					type="button"
					class="btn"
					data-testid="replay-last"
					aria-label={t('replay.last')}
					onclick={() => go(lastPly)}
					disabled={at === lastPly}
				>
					<Icon name="skip-forward" size={15} />
				</button>
			</ButtonGroup>

			<button
				type="button"
				class="btn note-toggle"
				data-testid="annotate-toggle"
				aria-pressed={annotate}
				onclick={() => void setConfig({ annotate: !annotate })}
			>
				<Icon name="pencil" size={15} />
				<span>{t('note.title')}</span>
			</button>
		</div>

		{#if annotate && AnnotateTools}
			<AnnotateTools
				bind:color={noteTool.color}
				bind:mark={noteTool.mark}
				canUndo={noteState.undo.length > 0}
				canClear={currentNotes.length > 0}
				onundo={() => commitNotes(undoNote(noteState))}
				onclear={() => commitNotes(clearNotes(noteState, noteKey))}
			/>
		{/if}
	</aside>
</div>

<style>
	.replay {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 336px;
		gap: 16px;
		height: 100%;
		padding: 14px 18px;
		overflow: hidden;
	}
	/* Wide screens: a full-height panel that widens only into space the board leaves free. */
	@media (min-width: 900px) {
		.replay:not(.zoomed) {
			grid-template-columns:
				minmax(0, 1fr)
				clamp(336px, calc(100% - (100dvh - 28px) * var(--board-ratio) - 24px), 504px);
			grid-template-rows: minmax(0, 1fr);
		}
		.replay .panel {
			align-self: stretch;
		}
		/* A set height, so opening a move list never resizes or shifts the chart. */
		.replay:not(.zoomed) .graph-box {
			height: clamp(128px, 32dvh, 400px);
		}
		/* Takes the spare height, which keeps the move readout and controls at the bottom. */
		.replay:not(.zoomed) .summary-line {
			flex: 1 1 0;
			min-height: 0;
			align-content: flex-start;
			overflow-y: auto;
		}
		.replay .q-moves {
			max-height: none;
		}
	}
	.stage {
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
		align-items: center;
		justify-content: center;
	}
	.panel {
		display: flex;
		flex-direction: column;
		align-self: start;
		gap: 10px;
		min-height: 0;
		max-height: 100%;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 14px;
		box-shadow: var(--shadow);
		overflow: hidden;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.title {
		font-size: 14px;
		font-weight: 800;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.back-link {
		position: relative;
		flex-shrink: 0;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 0;
		padding: 0;
		border: 0;
		background: none;
		color: color-mix(in srgb, var(--accent) 65%, var(--text));
		font-size: 13px;
		font-weight: 700;
	}
	.back-link:hover {
		text-decoration: underline;
	}
	/* A finger-sized hit area around the text. */
	.back-link::after {
		content: '';
		position: absolute;
		inset: -12px -8px;
	}
	/* The accuracy and the quality counts wrap together as one row. */
	.summary-line {
		display: flex;
		align-items: center;
		gap: 5px;
		flex-wrap: wrap;
	}
	.acc {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-weight: 800;
		font-size: 13.5px;
	}
	.q-pills {
		display: contents;
	}
	.q-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 7px;
		border-radius: 4px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 11px;
		font-weight: 800;
		min-height: 28px;
	}
	.q-pill:hover:not(:disabled) {
		border-color: var(--c);
	}
	.q-pill[aria-pressed='true'] {
		background: color-mix(in srgb, var(--c) 22%, var(--surface));
		border-color: var(--c);
		box-shadow: inset 0 0 0 1px var(--c);
	}
	.q-pill:disabled {
		opacity: 0.55;
		cursor: default;
	}
	.q-moves {
		flex-basis: 100%;
		display: flex;
		flex-wrap: wrap;
		gap: 5px;
		/* Long lists scroll, so the chart and controls keep their place. */
		max-height: 76px;
		overflow-y: auto;
		padding: 2px;
	}
	.q-move {
		min-height: 32px;
		padding: 2px 9px;
		border-radius: 6px;
		background: color-mix(in srgb, var(--c) 16%, var(--surface));
		border: 1px solid color-mix(in srgb, var(--c) 55%, transparent);
		font-size: 12px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	.q-move[aria-current='step'] {
		border-color: var(--accent);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.q-pill-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--c);
	}
	.graph-box {
		height: 128px;
		flex-shrink: 0;
		position: relative;
		/* Keeps the chart's move readout clear of the zoom button. */
		--readout-right: 40px;
	}
	.zoom-toggle {
		position: absolute;
		top: 4px;
		right: 4px;
		display: grid;
		place-items: center;
		width: 28px;
		height: 28px;
		min-height: 0;
		padding: 0;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
	}
	/* A finger-sized hit area around the small button. */
	.zoom-toggle::after {
		content: '';
		position: absolute;
		inset: -8px;
	}
	.zoom-toggle:hover {
		background: var(--surface-hover);
		border-color: var(--border-strong);
	}
	.story {
		margin: 0;
		font-size: 13px;
		font-weight: 600;
		line-height: 1.4;
	}
	.now {
		margin: 0;
		font-size: 13px;
		font-weight: 700;
		padding: 7px 10px;
		border-radius: 6px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.nav-row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	/* Takes the spare width; Annotation wraps below when both no longer fit. */
	.nav-row > :global(.btn-group) {
		flex: 999 1 144px;
	}
	@media (max-width: 899px) {
		.replay {
			grid-template-columns: 1fr;
			grid-template-rows: minmax(0, 1fr) auto;
			padding: 8px 10px;
			gap: 8px;
		}
		.panel {
			padding: 10px;
			gap: 8px;
		}
		.graph-box {
			height: 88px;
		}
	}
	.stage :global(.board-host) {
		flex: 1;
		height: auto;
	}
	.bg-stage-fit {
		width: 100%;
		height: 100%;
		container-type: size;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.bg-stage-fit :global(.bg-wrap) {
		width: min(100cqw, calc(100cqh * 840 / 600));
		height: min(100cqh, calc(100cqw * 600 / 840));
	}
	.note-toggle {
		flex: 1 0 auto;
		background: var(--accent-soft);
		border-color: var(--accent);
	}
	.note-toggle:hover:not(:disabled) {
		background: color-mix(in srgb, var(--accent) 22%, var(--surface));
		border-color: var(--accent);
	}
	.note-toggle[aria-pressed='true'] {
		background: var(--accent);
		color: var(--accent-text);
	}

	/* Annotation mode: the drawing tools take the top of the side panel. */
	.panel.annotating > :global(.note-tools) {
		order: -1;
	}
	.panel.annotating > :not(:global(.note-tools), .nav-row) {
		display: none;
	}
	.panel.annotating > .nav-row {
		order: 1;
	}

	/* Zoomed: covers the app navigation, and only the board and the review figures remain. */
	.replay.zoomed {
		position: fixed;
		inset: 0;
		z-index: 50;
		background: var(--bg);
		padding: max(14px, env(safe-area-inset-top, 0px)) max(18px, env(safe-area-inset-right, 0px))
			max(14px, env(safe-area-inset-bottom, 0px)) max(18px, env(safe-area-inset-left, 0px));
		/* The board takes what its shape needs at full height; the chart gets the rest. */
		grid-template-columns:
			minmax(0, calc((100dvh - 28px) * var(--board-ratio)))
			minmax(260px, 1fr);
		grid-template-rows: minmax(0, 1fr);
	}
	.replay.zoomed .panel > :global(:not(.summary-line, .graph-box, .now)) {
		display: none;
	}
	.replay.zoomed .panel {
		align-self: stretch;
	}
	.replay.zoomed .graph-box {
		flex: 1;
		height: auto;
		min-height: 0;
	}
	@media (orientation: portrait) {
		.replay.zoomed {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr) auto;
		}
		.replay.zoomed .graph-box {
			flex: none;
			height: max(120px, 20dvh);
		}
	}
</style>
