<script lang="ts">
	import { onDestroy } from 'svelte';
	import { app } from '#lib/app.svelte.js';
	import { MASTERED_BOX, recordDrillOutcome, type DrillCard } from '#lib/analytics/drills.js';
	import Board from '#lib/board/Board.svelte';
	import type { BoardState } from '#lib/board/renderer.js';
	import { celebrate } from '#lib/celebration.js';
	import Icon from '#lib/components/Icon.svelte';
	import { trapDialog } from '#lib/dialog.js';
	import { createGame } from '#lib/game/index.js';
	import type { GameAdapter } from '#lib/game/types.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
	import { playSound } from '#lib/sound.js';

	let {
		profileId,
		cards,
		title,
		onclose
	}: {
		profileId: string;
		cards: readonly DrillCard[];
		title: string;
		onclose: () => void;
	} = $props();

	let index = $state(0);
	let doneAll = $state(false);
	let solvedCount = $state(0);
	let cleanCount = $state(0);

	// Per-card interactive state.
	let status = $state<'ask' | 'wrong' | 'solved' | 'revealed'>('ask');
	let selected = $state<string | null>(null);
	let hintLevel = $state<0 | 1 | 2>(0);
	let hadMistake = $state(false);
	let playedBestOnBoard = $state(false);
	let moveCounter = $state(0);

	let stopConfetti: (() => void) | null = null;
	onDestroy(() => stopConfetti?.());

	const card = $derived(cards[index] ?? null);
	const soundOn = $derived(app.active?.soundEnabled ?? true);

	/** Build the GameAdapter positioned right before the mistake (`ply - 1`) and get readable labels. */
	const setup = $derived.by(() => {
		if (!card) return null;
		const g = createGame(card.gameType, undefined, card.setup);
		for (const uci of card.beforeMoves.split(/\s+/).filter(Boolean)) {
			if (!g.play(uci)) break;
		}
		// Compute human-readable labels for the played mistake and best move on temporary copies.
		const probePlayed = createGame(card.gameType, undefined, card.setup);
		for (const uci of card.beforeMoves.split(/\s+/).filter(Boolean)) probePlayed.play(uci);
		const playedInfo = probePlayed.play(card.playedUci);

		const probeBest = createGame(card.gameType, undefined, card.setup);
		for (const uci of card.beforeMoves.split(/\s+/).filter(Boolean)) probeBest.play(uci);
		const bestInfo = probeBest.play(card.bestUci);

		return {
			game: g,
			playedLabel: playedInfo?.label ?? card.playedUci,
			bestLabel: bestInfo?.label ?? card.bestUci,
			bestFrom: bestInfo?.from ?? card.bestUci.slice(0, 2),
			bestTo: bestInfo?.to ?? card.bestUci.slice(2, 4),
			bestAfter: probeBest
		};
	});

	/** Active board position: either before the move or after the best move is played. */
	const activeGame = $derived<GameAdapter | null>(
		!setup ? null : playedBestOnBoard ? setup.bestAfter : setup.game
	);

	const placementGame = $derived(card?.gameType === 'go' || card?.gameType === 'othello');

	const legalTargets = $derived.by(() => {
		if (!activeGame || playedBestOnBoard) return [];
		if (card?.gameType === 'othello') {
			return activeGame
				.legalMoves()
				.filter((m) => m.uci !== 'pass')
				.map((m) => ({ to: m.to, capture: false }));
		}
		if (!selected) return [];
		return activeGame.legalMovesFrom(selected).map((m) => ({ to: m.to, capture: m.capture }));
	});

	const hintArrow = $derived.by(() => {
		if (!setup || playedBestOnBoard) return null;
		if (hintLevel >= 2 && setup.bestFrom && setup.bestTo) {
			if (placementGame || setup.bestFrom !== setup.bestTo) {
				return { from: setup.bestFrom, to: setup.bestTo };
			}
		}
		return null;
	});

	const board = $derived.by((): BoardState | null => {
		if (!activeGame || !card) return null;
		return {
			gameType: card.gameType,
			setup: card.setup,
			files: activeGame.files,
			ranks: activeGame.ranks,
			intersections: activeGame.intersections,
			pieces: activeGame.pieces(),
			selected: playedBestOnBoard ? null : selected,
			targets: legalTargets,
			lastMove: activeGame.lastMove(),
			checkedKing: activeGame.checkedKing(),
			flipped: card.side === 'b',
			hintArrow,
			ply: moveCounter,
			over: playedBestOnBoard
		};
	});

	function resetCardState() {
		status = 'ask';
		selected = null;
		hintLevel = 0;
		hadMistake = false;
		playedBestOnBoard = false;
		moveCounter++;
	}

	function matchBest(uci: string): boolean {
		if (!card) return false;
		const a = uci.toLowerCase();
		const b = card.bestUci.toLowerCase();
		if (a === b) return true;
		// Allow matching from+to when promotion choice matches or isn't specified.
		return a.slice(0, 4) === b.slice(0, 4) && (!b[4] || !a[4] || a[4] === b[4]);
	}

	async function tryMove(from: string, to: string) {
		if (!activeGame || !card || playedBestOnBoard) return;
		const legal = activeGame.legalMoves().filter((m) => m.from === from && m.to === to);
		if (!legal.length) return;

		// Prefer the exact bestMove promotion if multiple promotions exist.
		const picked = legal.find((m) => matchBest(m.uci)) ?? legal[0];
		if (matchBest(picked.uci)) {
			const clean = !hadMistake && hintLevel === 0;
			playedBestOnBoard = true;
			selected = null;
			status = 'solved';
			solvedCount++;
			if (clean) cleanCount++;
			moveCounter++;
			playSound('win', soundOn);
			await recordDrillOutcome(profileId, card, clean);
		} else {
			hadMistake = true;
			status = 'wrong';
			selected = null;
			playSound('draw', soundOn);
		}
	}

	function onTap(square: string) {
		if (!activeGame || !card || playedBestOnBoard) return;

		// Placement games (Go, Reversi): tapping directly places a stone or disc.
		if (placementGame) {
			const move = activeGame.legalMoves().find((m) => m.to === square);
			if (move) void tryMove(move.from, move.to);
			return;
		}

		if (selected) {
			if (selected === square) {
				selected = null;
				return;
			}
			const isTarget = activeGame.legalMovesFrom(selected).some((m) => m.to === square);
			if (isTarget) {
				void tryMove(selected, square);
				return;
			}
		}

		const piece = activeGame.pieceAt(square);
		if (piece && piece.side === activeGame.turn() && activeGame.legalMovesFrom(square).length) {
			selected = square;
			playSound('select', soundOn);
		} else {
			selected = null;
		}
	}

	function onDrop(from: string, to: string) {
		if (!activeGame || !card || playedBestOnBoard) return;
		if (from === to) return;
		void tryMove(from, to);
	}

	function askHint() {
		if (!setup || playedBestOnBoard) return;
		if (hintLevel === 0) {
			hintLevel = 1;
			if (setup.bestFrom && !placementGame) selected = setup.bestFrom;
			else hintLevel = 2;
		} else {
			hintLevel = 2;
			if (setup.bestFrom && !placementGame) selected = setup.bestFrom;
		}
		playSound('select', soundOn);
	}

	async function revealAnswer() {
		if (!card || playedBestOnBoard) return;
		hadMistake = true;
		playedBestOnBoard = true;
		selected = null;
		status = 'revealed';
		moveCounter++;
		playSound('move', soundOn);
		await recordDrillOutcome(profileId, card, false);
	}

	function nextCard() {
		if (index + 1 >= cards.length) {
			doneAll = true;
			stopConfetti?.();
			stopConfetti = celebrate('update');
			return;
		}
		index++;
		resetCardState();
	}

	const masteredAfter = $derived(
		card && status === 'solved' && !hadMistake && hintLevel === 0 && card.box + 1 >= MASTERED_BOX
	);
</script>

<div
	class="drill"
	style:--board-ratio={board ? board.files / board.ranks : 1}
	data-testid="mistake-drill"
	data-status={doneAll ? 'done' : status}
	role="dialog"
	aria-modal="true"
	aria-label={title}
	{@attach (el: HTMLElement) => {
		const action = trapDialog(el, onclose);
		return () => action.destroy();
	}}
>
	{#if doneAll || !card || !board || !setup}
		<div class="card done-card" data-testid="drill-complete">
			<span class="done-ico" aria-hidden="true"><Icon name="trophy" size={42} /></span>
			<h2>{t('drill.doneTitle')}</h2>
			<p class="done-summary">
				{t('drill.doneSummary', { solved: solvedCount, total: cards.length, clean: cleanCount })}
			</p>
			<button type="button" class="btn btn-primary" data-testid="drill-finish" onclick={onclose}>
				{t('drill.backProgress')}
			</button>
		</div>
	{:else}
		<div class="stage" data-testid="drill-stage">
			<Board {board} ontap={onTap} ondrop={onDrop} />
		</div>

		<aside class="panel">
			<div class="head">
				<strong class="title">{title}</strong>
				<button type="button" class="back-link" data-testid="drill-close" onclick={onclose}>
					<Icon name="close" size={14} />
					<span>{t('replay.close')}</span>
				</button>
			</div>

			<div class="progress-row">
				<span class="step-pill" data-testid="drill-counter">
					{t('drill.progress', { current: index + 1, total: cards.length })}
				</span>
				{#if card.weaknessKey}
					<span class="topic-pill">{t(('skills.weak.' + card.weaknessKey) as MessageKey)}</span>
				{/if}
			</div>

			<div class="prompt-box">
				<p class="prompt-main">
					{t('drill.prompt', { move: setup.playedLabel })}
				</p>
				<p class="prompt-sub">
					{t('drill.turnHint', {
						side:
							card.gameType === 'xiangqi'
								? t(card.side === 'w' ? 'skills.side.red' : 'skills.side.black')
								: card.gameType === 'othello' ||
									  card.gameType === 'go' ||
									  card.gameType === 'gomoku' ||
									  (card.gameType === 'checkers' && card.setup !== '10')
									? t(card.side === 'w' ? 'skills.side.black' : 'skills.side.white')
									: t(card.side === 'w' ? 'skills.side.white' : 'skills.side.black')
					})}
				</p>
			</div>

			{#if status === 'wrong'}
				<div class="feedback warn" role="status" data-testid="drill-feedback">
					<strong>{t('drill.tryAgain')}</strong>
					<span>{t('drill.tryAgainHint')}</span>
				</div>
			{:else if status === 'solved'}
				<div class="feedback ok" role="status" data-testid="drill-feedback">
					<strong>
						{masteredAfter ? t('drill.masteredTitle') : t('drill.correctTitle')}
					</strong>
					<span>{t('drill.bestWas', { move: setup.bestLabel })}</span>
				</div>
			{:else if status === 'revealed'}
				<div class="feedback info" role="status" data-testid="drill-feedback">
					<strong>{t('drill.revealedTitle')}</strong>
					<span>{t('drill.bestWas', { move: setup.bestLabel })}</span>
				</div>
			{:else if hintLevel === 1}
				<div class="feedback info" role="status">
					<strong>{t('drill.hintPiece')}</strong>
				</div>
			{:else if hintLevel === 2}
				<div class="feedback info" role="status">
					<strong>{t('drill.hintArrow')}</strong>
				</div>
			{/if}

			<div class="actions">
				{#if playedBestOnBoard}
					<button
						type="button"
						class="btn btn-primary full"
						data-testid="drill-next"
						onclick={nextCard}
					>
						<span>{index + 1 >= cards.length ? t('drill.finish') : t('drill.next')}</span>
						<Icon name="arrow-right" size={16} />
					</button>
				{:else}
					<button type="button" class="btn" data-testid="drill-hint" onclick={askHint}>
						<Icon name="hint" size={15} />
						<span>{t('drill.hint')}</span>
					</button>
					<button type="button" class="btn" data-testid="drill-reveal" onclick={revealAnswer}>
						<Icon name="eye" size={15} />
						<span>{t('drill.showAnswer')}</span>
					</button>
				{/if}
			</div>
		</aside>
	{/if}
</div>

<style>
	.drill {
		--panel-w: 320px;
		flex: 1;
		height: 100%;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) var(--panel-w);
		gap: 14px;
		padding: 12px 16px;
		overflow: hidden;
		align-items: stretch;
		justify-items: stretch;
	}
	.done-card {
		grid-column: 1 / -1;
		place-self: center;
		max-width: 420px;
		width: 100%;
		padding: 28px 24px;
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		gap: 12px;
	}
	.done-ico {
		width: 72px;
		height: 72px;
		border-radius: 16px;
		display: grid;
		place-items: center;
		background: rgba(21, 128, 61, 0.14);
		color: #15803d;
	}
	:global(html[data-resolved-mode='dark']) .done-ico {
		background: rgba(74, 222, 128, 0.16);
		color: #4ade80;
	}
	.done-card h2 {
		margin: 0;
		font-size: 22px;
		font-weight: 900;
	}
	.done-summary {
		margin: 0;
		font-size: 14px;
		color: var(--muted);
		line-height: 1.45;
	}
	.stage {
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
	}
	.panel {
		display: flex;
		flex-direction: column;
		align-self: start;
		gap: 12px;
		min-height: 0;
		max-height: 100%;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 14px;
		box-shadow: var(--shadow);
		overflow-y: auto;
	}
	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.title {
		font-size: 15px;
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
		cursor: pointer;
	}
	.back-link:hover {
		text-decoration: underline;
	}
	.back-link::after {
		content: '';
		position: absolute;
		inset: -12px -8px;
	}
	.progress-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	.step-pill,
	.topic-pill {
		padding: 3px 8px;
		border-radius: 999px;
		font-size: 12px;
		font-weight: 800;
	}
	.step-pill {
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.topic-pill {
		background: rgba(220, 38, 38, 0.12);
		color: #7f1d1d;
	}
	:global(html[data-resolved-mode='dark']) .topic-pill {
		background: rgba(248, 113, 113, 0.16);
		color: #fca5a5;
	}
	.prompt-box {
		padding: 10px 12px;
		border-radius: 8px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.prompt-main {
		margin: 0;
		font-size: 14px;
		font-weight: 800;
		line-height: 1.4;
	}
	.prompt-sub {
		margin: 0;
		font-size: 12.5px;
		font-weight: 600;
		color: var(--muted);
	}
	.feedback {
		padding: 10px 12px;
		border-radius: 8px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 13px;
		line-height: 1.4;
	}
	.feedback strong {
		font-weight: 800;
	}
	.feedback.ok {
		background: rgba(21, 128, 61, 0.14);
		color: #14532d;
	}
	.feedback.warn {
		background: rgba(220, 38, 38, 0.12);
		color: #7f1d1d;
	}
	.feedback.info {
		background: rgba(29, 78, 216, 0.1);
		color: #1e3a8a;
	}
	:global(html[data-resolved-mode='dark']) .feedback.ok {
		background: rgba(74, 222, 128, 0.16);
		color: #86efac;
	}
	:global(html[data-resolved-mode='dark']) .feedback.warn {
		background: rgba(248, 113, 113, 0.16);
		color: #fca5a5;
	}
	:global(html[data-resolved-mode='dark']) .feedback.info {
		background: rgba(147, 197, 253, 0.14);
		color: #bfdbfe;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.actions .btn {
		flex: 1 1 120px;
		justify-content: center;
	}
	.actions .btn.full {
		flex-basis: 100%;
	}
	@media (max-width: 899px) {
		.drill {
			grid-template-columns: 1fr;
			grid-template-rows: minmax(0, 1fr) auto;
			padding: 8px 10px;
			gap: 8px;
		}
		.panel {
			padding: 10px;
			gap: 8px;
		}
	}
</style>
