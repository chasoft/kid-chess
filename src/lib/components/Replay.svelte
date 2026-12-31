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
	import Icon from '#lib/components/Icon.svelte';
	import {
		MOVE_QUALITIES,
		QUALITY_INFO,
		replayFrames,
		type EvalPoint,
		type MoveCounts
	} from '#lib/analytics/analytics.js';
	import type { GameType } from '#lib/types.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';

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
		onclose,
		closeLabel = undefined,
		startAt = 0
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
		onclose: () => void;
		closeLabel?: string;
		/** Ply to open at. */
		startAt?: number;
	} = $props();

	const built = $derived(replayFrames(gameType, moves, setup));
	const lastPly = $derived(built.frames.length - 1);
	// svelte-ignore state_referenced_locally
	let ply = $state(startAt);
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
	class="replay"
	data-testid="replay"
	data-ply={at}
	data-plies={lastPly}
	role="dialog"
	aria-modal="true"
	aria-label={title}
	use:trapDialog={onclose}
>
	<div class="stage" data-testid="board-stage">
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
	</div>

	<aside class={['panel', { annotating: annotate }]}>
		<div class="head">
			<strong class="title" data-testid="replay-title">{title}</strong>
			<button type="button" class="btn" data-testid="replay-close" onclick={onclose}>
				<Icon name="close" size={14} />
				<span>{closeLabel ?? t('replay.close')}</span>
			</button>
		</div>

		{#if gameType !== 'jieqi'}<div class="summary-line">
				<span class="acc" data-testid="replay-accuracy">
					<Icon name="target" size={14} />
					{accuracy === null ? '–' : accuracy + '%'}
				</span>
				<div class="q-pills">
					{#each MOVE_QUALITIES as q (q)}
						<span
							class="q-pill"
							title={t(('quality.' + q) as MessageKey)}
							style:--c={QUALITY_INFO[q].color}
						>
							<span class="q-pill-dot"></span>
							<span>{moveCounts[q]}</span>
							<span>{t(('quality.' + q) as MessageKey)}</span>
						</span>
					{/each}
				</div>
			</div>{/if}

		{#if gameType !== 'jieqi'}<div class="graph-box">
				<EvalGraph
					{evals}
					plies={lastPly}
					current={at}
					onselect={go}
					you={flipped ? 'b' : 'w'}
					{vsComputer}
				/>
			</div>{/if}

		<p class="now" data-testid="replay-move">
			{#if at === 0}
				{t('replay.start')}
			{:else}
				{Math.ceil(at / 2)}. {frame.side === 'b' ? '… ' : ''}{frame.label}
				{#if point?.quality}
					· {t(('quality.' + point.quality) as MessageKey)}
				{/if}
			{/if}
			<span class="muted">({at}/{lastPly})</span>
		</p>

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

		<div class="controls" role="group" aria-label={t('replay.controls')}>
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
		<ol class="moves" data-testid="replay-moves">
			{#each built.frames.slice(1) as f (f.ply)}
				{@const ev = evals.find((e) => e.ply === f.ply)}
				<li>
					<button
						type="button"
						class={['mv', { current: at === f.ply }]}
						data-testid={'replay-ply-' + f.ply}
						onclick={() => go(f.ply)}
					>
						<span class="muted">{f.side === 'w' ? Math.ceil(f.ply / 2) + '.' : ''}</span>
						<span>{f.label}</span>
						{#if ev?.quality}
							<span class="q-dot" style:background={QUALITY_INFO[ev.quality].color}></span>
						{/if}
					</button>
				</li>
			{/each}
		</ol>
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
		gap: 10px;
		min-height: 0;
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
	.summary-line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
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
		display: flex;
		gap: 5px;
		flex-wrap: wrap;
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
	}
	.q-pill-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--c);
	}
	.graph-box {
		height: 76px;
		flex-shrink: 0;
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
	.controls {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 6px;
	}
	.moves {
		list-style: none;
		margin: 0;
		padding: 4px;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: 4px;
		border-radius: 8px;
		background: var(--bg);
		border: 1px solid var(--border);
	}
	.mv {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 4px 8px;
		border-radius: 6px;
		border: 1px solid transparent;
		background: transparent;
		font-size: 12.5px;
		font-weight: 700;
	}
	.mv:hover {
		background: var(--surface-2);
	}
	.mv.current {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}
	.q-dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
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
		.moves {
			display: none;
		}
		.graph-box {
			height: 54px;
		}
	}
	.stage :global(.board-host) {
		flex: 1;
		height: auto;
	}
	.note-toggle {
		align-self: flex-start;
	}
	.note-toggle[aria-pressed='true'] {
		border-color: var(--text);
	}

	/* Annotation mode: the drawing tools take the top of the side panel. */
	.panel.annotating > :global(.note-tools) {
		order: -1;
	}
	.panel.annotating > :not(:global(.note-tools), .moves, .controls, .note-toggle) {
		display: none;
	}
	.panel.annotating > .note-toggle {
		order: 1;
	}
	.panel.annotating > .controls {
		order: 2;
	}
</style>
