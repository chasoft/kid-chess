<script lang="ts">
	import Board from '#lib/board/Board.svelte';
	import type { BoardState } from '#lib/board/renderer.js';
	import { formatScore, toFirstPov, type Analysis, type EngineLine } from '#lib/engine/types.js';
	import { createGame } from '#lib/game/index.js';
	import type { PlayedMove } from '#lib/game/types.js';
	import { formatPvFromMoves, type PvStep } from '#lib/game/variations.js';
	import type { GameType } from '#lib/types.js';
	import { t, tParts } from '#lib/i18n/index.svelte.js';
	import MoveText from './MoveText.svelte';
	import { numberedMove } from '#lib/move-text.js';
	import Icon from './Icon.svelte';

	let {
		open,
		gameType,
		baseMoves,
		actualMove = null,
		ply,
		flipped = false,
		cachedLines = null,
		onanalyze,
		onclose
	}: {
		open: boolean;
		gameType: GameType;
		/** Main-line moves strictly BEFORE the inspected move (length === ply - 1). */
		baseMoves: readonly PlayedMove[];
		/** The actual move played at this ply (if any). */
		actualMove?: PlayedMove | null;
		ply: number;
		flipped?: boolean;
		cachedLines?: EngineLine[] | null;
		onanalyze: (fen: string) => Promise<Analysis>;
		onclose: () => void;
	} = $props();

	let loading = $state(false);
	let error = $state(false);
	let lines = $state<EngineLine[]>([]);
	let selectedLine = $state(0);
	/** 0 = base position before the move; 1..N = stepped along the selected variation PV. */
	let step = $state(0);
	let showActual = $state(false);
	let maximized = $state(false);
	let customSize = $state<{ width: number; height: number } | null>(null);
	let panelEl: HTMLDivElement | undefined = $state();
	let openerEl: HTMLElement | null = null;
	let wasOpen = false;
	let blockEls: HTMLElement[] = [];
	let resizing = $state(false);
	let resizeOrigin = { x: 0, y: 0, width: 0, height: 0 };

	$effect(() => {
		if (!open) {
			maximized = false;
			resizing = false;
		}
	});

	function toggleMaximize() {
		maximized = !maximized;
	}

	function onResizeDown(e: PointerEvent) {
		if (maximized || !panelEl) return;
		e.preventDefault();
		e.stopPropagation();
		const rect = panelEl.getBoundingClientRect();
		resizeOrigin = { x: e.clientX, y: e.clientY, width: rect.width, height: rect.height };
		resizing = true;
		(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
	}

	function onResizeMove(e: PointerEvent) {
		if (!resizing) return;
		const maxW = Math.max(520, window.innerWidth - 24);
		const maxH = Math.max(420, window.innerHeight - 24);
		const width = Math.round(
			Math.min(maxW, Math.max(520, resizeOrigin.width + (e.clientX - resizeOrigin.x)))
		);
		const height = Math.round(
			Math.min(maxH, Math.max(420, resizeOrigin.height + (e.clientY - resizeOrigin.y)))
		);
		customSize = { width, height };
	}

	function onResizeUp(e: PointerEvent) {
		if (!resizing) return;
		resizing = false;
		const target = e.currentTarget as HTMLElement;
		if (target.hasPointerCapture(e.pointerId)) target.releasePointerCapture(e.pointerId);
	}

	const baseGame = $derived.by(() => {
		const g = createGame(gameType);
		for (const m of baseMoves) g.play(m.uci);
		return g;
	});

	const baseTurn = $derived(baseGame.turn());

	const formattedLines = $derived.by(() =>
		lines.map((line) => ({
			...line,
			firstPov: line.score ? toFirstPov(line.score, baseTurn) : null,
			steps: formatPvFromMoves(gameType, baseMoves, line.pv, 6)
		}))
	);

	const activeSteps = $derived<PvStep[]>(formattedLines[selectedLine]?.steps ?? []);

	const previewGame = $derived.by(() => {
		const g = createGame(gameType);
		for (const m of baseMoves) g.play(m.uci);
		if (showActual && actualMove) {
			g.play(actualMove.uci);
			return g;
		}
		for (let i = 0; i < Math.min(step, activeSteps.length); i++) {
			g.play(activeSteps[i].uci);
		}
		return g;
	});

	const previewBoard = $derived.by((): BoardState => {
		const g = previewGame;
		const bestStep = formattedLines[0]?.steps[0];
		const nextStep = !showActual && step < activeSteps.length ? activeSteps[step] : null;
		const arrow =
			step === 0 && !showActual && bestStep
				? { from: bestStep.from, to: bestStep.to }
				: nextStep
					? { from: nextStep.from, to: nextStep.to }
					: null;
		return {
			gameType: g.gameType,
			files: g.files,
			ranks: g.ranks,
			intersections: g.intersections,
			pieces: g.pieces(),
			selected: null,
			targets: [],
			lastMove: g.lastMove(),
			checkedKing: g.checkedKing(),
			flipped,
			hintArrow: arrow,
			threats: [],
			ply: g.history().length,
			over: false
		};
	});

	let loadedKey = '';

	$effect(() => {
		if (!open) {
			loadedKey = '';
			return;
		}
		const fen = baseGame.fen();
		const key = `${gameType}:${ply}:${fen}`;
		if (loadedKey === key) {
			if (cachedLines && cachedLines.length > 0) {
				lines = cachedLines;
				loading = false;
			}
			return;
		}
		loadedKey = key;
		selectedLine = 0;
		step = 0;
		showActual = false;
		error = false;
		if (cachedLines && cachedLines.length > 0) {
			lines = cachedLines;
			loading = false;
			return;
		}
		let cancelled = false;
		loading = true;
		lines = [];
		void onanalyze(fen)
			.then((a) => {
				if (cancelled) return;
				lines = a.lines;
				loading = false;
			})
			.catch(() => {
				if (cancelled) return;
				error = true;
				loading = false;
			});
		return () => {
			cancelled = true;
		};
	});

	function pickLineStep(lineIdx: number, moveStep: number) {
		showActual = false;
		selectedLine = lineIdx;
		step = moveStep;
	}

	function prevStep() {
		if (showActual) {
			showActual = false;
			step = 0;
			return;
		}
		if (step > 0) step--;
	}

	function nextStep() {
		if (showActual) {
			showActual = false;
			step = Math.min(1, activeSteps.length);
			return;
		}
		if (step < activeSteps.length) step++;
	}

	function resetPos() {
		showActual = false;
		step = 0;
	}

	type Block = { kind: 'actual' } | { kind: 'line'; index: number };

	const blocks = $derived.by((): Block[] => {
		const out: Block[] = [];
		if (actualMove) out.push({ kind: 'actual' });
		if (!loading) {
			for (let i = 0; i < formattedLines.length; i++) out.push({ kind: 'line', index: i });
		}
		return out;
	});

	function blockIndex(): number {
		if (showActual && actualMove) return blocks.findIndex((b) => b.kind === 'actual');
		return blocks.findIndex((b) => b.kind === 'line' && b.index === selectedLine);
	}

	function focusBlock(index: number) {
		const el = blockEls[index];
		if (!el) {
			panelEl?.focus();
			return;
		}
		el.focus();
		el.scrollIntoView({ block: 'nearest' });
	}

	function selectBlock(index: number, moveFocus: boolean) {
		const block = blocks[index];
		if (!block) return;
		if (block.kind === 'actual') {
			showActual = true;
		} else {
			showActual = false;
			selectedLine = block.index;
			step = formattedLines[block.index]?.steps.length ? 1 : 0;
		}
		if (moveFocus) queueMicrotask(() => focusBlock(index));
	}

	function moveBlock(delta: number) {
		if (blocks.length === 0) return;
		const current = blockIndex();
		let next: number;
		if (current < 0) {
			// Selected variation is not on screen yet. Up can still reach the played move.
			if (delta < 0 && actualMove) next = 0;
			else next = 0;
		} else {
			next = Math.min(blocks.length - 1, Math.max(0, current + delta));
		}
		if (next === current) {
			focusBlock(next);
			return;
		}
		selectBlock(next, true);
	}

	function jumpStep(end: boolean) {
		if (showActual) return;
		step = end ? activeSteps.length : activeSteps.length > 0 ? 1 : 0;
	}

	function focusables(): HTMLElement[] {
		if (!panelEl) return [];
		return [
			...panelEl.querySelectorAll<HTMLElement>(
				'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
			)
		].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
	}

	function onKey(e: KeyboardEvent) {
		if (!open) return;
		if (e.key === 'Escape') {
			e.preventDefault();
			onclose();
			return;
		}
		if (e.key === 'Tab') {
			const items = focusables();
			if (items.length === 0) {
				e.preventDefault();
				panelEl?.focus();
				return;
			}
			const first = items[0];
			const last = items[items.length - 1];
			const active = document.activeElement;
			if (e.shiftKey && (active === first || !panelEl?.contains(active))) {
				e.preventDefault();
				last.focus();
			} else if (!e.shiftKey && (active === last || !panelEl?.contains(active))) {
				e.preventDefault();
				first.focus();
			}
			return;
		}
		if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
			e.preventDefault();
			moveBlock(e.key === 'ArrowDown' ? 1 : -1);
		} else if (e.key === 'ArrowLeft') {
			e.preventDefault();
			prevStep();
		} else if (e.key === 'ArrowRight') {
			e.preventDefault();
			nextStep();
		} else if (e.key === 'Home' || e.key === 'End') {
			e.preventDefault();
			jumpStep(e.key === 'End');
		}
	}

	$effect(() => {
		if (open && !wasOpen) {
			openerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
			wasOpen = true;
			queueMicrotask(() => {
				const index = blockIndex();
				if (index >= 0) focusBlock(index);
				else panelEl?.focus();
			});
		} else if (!open && wasOpen) {
			wasOpen = false;
			const opener = openerEl;
			openerEl = null;
			queueMicrotask(() => opener?.focus());
		}
	});

	$effect(() => {
		const count = blocks.length;
		if (!open || count === 0) return;
		queueMicrotask(() => {
			if (!open || !panelEl) return;
			const active = document.activeElement;
			if (active && active !== document.body && active !== panelEl && panelEl.contains(active))
				return;
			const index = blockIndex();
			if (index >= 0) focusBlock(index);
		});
	});

	const moveLabel = $derived(
		actualMove
			? Math.ceil(ply / 2) + (actualMove.side === 'w' ? '. ' : '... ') + actualMove.label
			: 'Move ' + ply
	);
</script>

<svelte:window onkeydown={onKey} />

{#if open}
	<div
		class={['modal-backdrop', 'vi-backdrop', { maximized }]}
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget) onclose();
		}}
	>
		<div
			bind:this={panelEl}
			class={['modal-panel', 'vi-modal', { maximized, resized: !maximized && !!customSize }]}
			style={!maximized && customSize
				? `width: ${customSize.width}px; height: ${customSize.height}px;`
				: undefined}
			role="dialog"
			aria-modal="true"
			aria-label={t('vi.dialog')}
			tabindex="-1"
			data-selected-block={showActual ? 'actual' : String(selectedLine)}
			data-step={String(step)}
			data-testid="variant-inspector"
			data-maximized={maximized ? 'true' : 'false'}
		>
			<div class="modal-head vi-head">
				<div class="vi-title">
					<Icon name="branch" size={18} />
					<div>
						<h2>
							<MoveText
								parts={tParts('vi.title', {
									move: actualMove
										? numberedMove(actualMove.label, ply, actualMove.side)
										: { label: moveLabel }
								})}
							/>
						</h2>
						<p class="muted">{t('vi.subtitle')}</p>
					</div>
				</div>
				<div class="vi-head-actions">
					<button
						type="button"
						class="btn vi-icon-btn"
						aria-label={maximized ? t('vi.restore') : t('vi.maximize')}
						title={maximized ? t('vi.restore') : t('vi.maximize')}
						data-testid="variant-maximize"
						onclick={toggleMaximize}
					>
						<Icon name={maximized ? 'minimize' : 'maximize'} size={15} />
						<span class="vi-btn-label">{maximized ? t('vi.restore') : t('vi.maximize')}</span>
					</button>
					<button
						type="button"
						class="btn vi-icon-btn vi-close"
						aria-label={t('vi.close')}
						data-testid="variant-close"
						onclick={onclose}
					>
						<Icon name="close" size={16} />
						<span class="vi-btn-label">{t('vi.closeShort')}</span>
					</button>
				</div>
			</div>

			<div class="modal-body vi-body" data-testid="variant-body">
				<div class="vi-board-col">
					<div
						class={['vi-board-box', { xq: gameType === 'xiangqi' }]}
						data-testid="variant-board-wrap"
					>
						<Board board={previewBoard} ontap={() => {}} ondrop={() => {}} />
					</div>
				</div>

				<div class="vi-lines-col" role="listbox" aria-label={t('vi.dialog')}>
					{#if actualMove}
						<button
							type="button"
							class={['vi-actual', { active: showActual }]}
							data-testid="variant-actual-move"
							data-block="actual"
							role="option"
							aria-selected={showActual}
							aria-label={`${t('vi.played')} ${moveLabel}`}
							tabindex={showActual ? 0 : -1}
							bind:this={blockEls[0]}
							onclick={() => (showActual = !showActual)}
						>
							<span class="vi-tag">{t('vi.played')}</span>
							<strong>{moveLabel}</strong>
							<span class="muted">{showActual ? t('vi.showing') : t('vi.clickToView')}</span>
						</button>
					{/if}

					<div class="vi-section-label">{t('vi.topLines')}</div>

					{#if loading}
						<div class="vi-loading" data-testid="variant-loading">
							<span class="vi-spinner"></span>
							<span>{t('vi.calculating')}</span>
						</div>
					{:else if error}
						<p class="vi-err">{t('vi.error')}</p>
					{:else if formattedLines.length === 0}
						<p class="muted">{t('vi.none')}</p>
					{:else}
						<div class="vi-lines" data-testid="variant-lines">
							{#each formattedLines as line, li (line.multipv)}
								<div
									class={['vi-line-card', { active: !showActual && selectedLine === li }]}
									data-testid={'variant-line-' + li}
									data-block={'line-' + li}
									role="option"
									aria-selected={!showActual && selectedLine === li}
									aria-label={`#${line.multipv} ${formatScore(line.firstPov)} ${line.steps[0]?.label ?? line.move}`}
									tabindex={!showActual && selectedLine === li ? 0 : -1}
									bind:this={blockEls[(actualMove ? 1 : 0) + li]}
									onclick={(e) => {
										if ((e.target as HTMLElement).closest('.vi-chip')) return;
										pickLineStep(li, 1);
									}}
									onkeydown={(e) => {
										if (e.key === 'Enter' || e.key === ' ') {
											e.preventDefault();
											pickLineStep(li, 1);
										}
									}}
								>
									<div class="vi-line-head">
										<span class="vi-rank">#{line.multipv}</span>
										<span class="vi-eval">{formatScore(line.firstPov)}</span>
										<span class="vi-best">{line.steps[0]?.label ?? line.move}</span>
									</div>
									<div class="vi-pv-chips">
										{#each line.steps as s, si (si)}
											<button
												type="button"
												class={[
													'vi-chip',
													{
														active: !showActual && selectedLine === li && step === si + 1
													}
												]}
												data-testid={'variant-chip-' + li + '-' + si}
												onclick={() => pickLineStep(li, si + 1)}
											>
												{s.label}
											</button>
										{/each}
									</div>
								</div>
							{/each}
						</div>
					{/if}
				</div>
			</div>
			<div class="modal-foot vi-controls">
				<button
					type="button"
					class="btn"
					data-testid="variant-reset"
					onclick={resetPos}
					disabled={step === 0 && !showActual}
				>
					<Icon name="refresh" size={14} />
					<span>{t('vi.reset')}</span>
				</button>
				<button
					type="button"
					class="btn"
					data-testid="variant-prev"
					onclick={prevStep}
					disabled={step === 0 && !showActual}
				>
					<Icon name="arrow-left" size={14} />
					<span>{t('vi.prev')}</span>
				</button>
				<button
					type="button"
					class="btn"
					data-testid="variant-next"
					onclick={nextStep}
					disabled={!showActual && step >= activeSteps.length}
				>
					<span>{t('vi.next')}</span>
					<Icon name="arrow-right" size={14} />
				</button>
			</div>
			{#if !maximized}
				<div
					class="vi-resize-handle"
					data-testid="variant-resize-handle"
					role="separator"
					aria-label={t('vi.resize')}
					onpointerdown={onResizeDown}
					onpointermove={onResizeMove}
					onpointerup={onResizeUp}
					onpointercancel={onResizeUp}
				></div>
			{/if}
		</div>
	</div>
{/if}

<style>
	.vi-backdrop.maximized {
		padding: 0;
	}
	.vi-modal {
		position: relative;
		width: min(980px, 95vw);
		height: min(90dvh, calc(100dvh - 32px));
		max-height: 90dvh;
	}
	.vi-modal.resized {
		max-width: calc(100vw - 24px);
		max-height: calc(100dvh - 24px);
	}
	.vi-modal.maximized {
		width: 100vw;
		height: 100dvh;
		max-width: 100vw;
		max-height: 100dvh;
		border-radius: 0;
		border: none;
	}
	.vi-head-actions {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
	}
	.vi-icon-btn {
		min-height: 32px;
		width: auto;
		padding: 0 9px;
		gap: 5px;
		border-radius: 6px;
		flex-shrink: 0;
	}
	.vi-btn-label {
		font-size: 13px;
		font-weight: 600;
		white-space: nowrap;
	}
	@media (max-width: 560px) {
		.vi-icon-btn {
			width: var(--btn-icon-size);
			min-width: var(--btn-icon-size);
			height: var(--btn-icon-size);
			min-height: var(--btn-icon-size);
			padding: 0;
			flex: none;
			align-self: center;
			aspect-ratio: 1;
		}
		.vi-btn-label {
			display: none;
		}
	}
	.vi-resize-handle {
		position: absolute;
		right: 2px;
		bottom: 2px;
		width: 18px;
		height: 18px;
		cursor: nwse-resize;
		touch-action: none;
		background: linear-gradient(
			135deg,
			transparent 45%,
			var(--border-strong) 45%,
			var(--border-strong) 54%,
			transparent 54%,
			transparent 68%,
			var(--border-strong) 68%,
			var(--border-strong) 77%,
			transparent 77%
		);
		opacity: 0.85;
	}
	.vi-resize-handle:hover {
		opacity: 1;
	}
	@media (max-width: 720px) {
		.vi-resize-handle {
			display: none;
		}
	}
	.vi-head {
		padding: 16px 18px 12px;
		border-bottom: 1px solid var(--border);
	}
	.vi-body {
		padding: 14px 18px;
	}
	.vi-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		flex-shrink: 0;
	}
	.vi-title {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		color: var(--accent);
	}
	.vi-title h2 {
		margin: 0;
		font-size: 17px;
		font-weight: 800;
		color: var(--text);
	}
	.vi-title p {
		margin: 2px 0 0;
		font-size: 12.5px;
	}
	.vi-body {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(280px, 360px);
		gap: 16px;
		min-height: 0;
		flex: 1;
		overflow: hidden;
		container-type: size;
	}
	.vi-board-col {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		min-width: 0;
		min-height: 0;
		height: 100%;
		container-type: size;
	}
	.vi-board-box {
		width: min(100cqw, 100cqh);
		height: min(100cqw, 100cqh);
		max-width: none;
		max-height: none;
		aspect-ratio: 1 / 1;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.vi-board-box.xq {
		aspect-ratio: 9.35 / 10.35;
		width: min(100cqw, calc(100cqh * 9.35 / 10.35));
		height: auto;
	}
	.vi-controls {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 8px;
		padding: 12px 18px;
		border-top: 1px solid var(--border);
	}
	.vi-controls .btn {
		min-height: 34px;
		font-size: 12.5px;
		gap: 5px;
	}
	.vi-lines-col {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-height: 0;
		overflow-y: auto;
		padding: 4px;
	}
	.vi-actual {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 12px;
		border-radius: 8px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		text-align: left;
		font-size: 13px;
	}
	.vi-actual.active {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.vi-tag {
		font-size: 11px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		padding: 2px 7px;
		border-radius: 4px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--muted);
	}
	.vi-actual .muted {
		margin-left: auto;
		font-size: 11.5px;
	}
	.vi-section-label {
		font-size: 11px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
	}
	.vi-loading {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 16px;
		border-radius: 8px;
		background: var(--surface-2);
		font-size: 13px;
		font-weight: 700;
		color: var(--accent);
	}
	.vi-spinner {
		width: 14px;
		height: 14px;
		border-radius: 50%;
		border: 2px solid var(--accent-soft);
		border-top-color: var(--accent);
		animation: vi-spin 0.8s linear infinite;
	}
	@keyframes vi-spin {
		to {
			transform: rotate(360deg);
		}
	}
	.vi-err {
		color: var(--danger);
		font-size: 13px;
		font-weight: 700;
		margin: 0;
	}
	.vi-lines {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.vi-line-card {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 9px 11px;
		border-radius: 8px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
	}
	.vi-line-card.active {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.vi-line-head {
		display: flex;
		align-items: center;
		gap: 8px;
		border: none;
		background: transparent;
		padding: 0;
		text-align: left;
		cursor: pointer;
	}
	.vi-line-card:focus,
	.vi-actual:focus {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.vi-line-card:focus:not(:focus-visible),
	.vi-actual:focus:not(:focus-visible) {
		outline: none;
	}
	.vi-line-card:focus-visible,
	.vi-actual:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.vi-rank {
		font-size: 11px;
		font-weight: 800;
		color: var(--muted);
	}
	.vi-eval {
		font-size: 12px;
		font-weight: 800;
		padding: 2px 7px;
		border-radius: 4px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--text);
		font-variant-numeric: tabular-nums;
	}
	.vi-best {
		font-size: 14px;
		font-weight: 800;
		color: var(--text);
	}
	.vi-pv-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
	}
	.vi-chip {
		padding: 3px 8px;
		border-radius: 4px;
		border: 1px solid var(--border);
		background: var(--surface);
		font-size: 12px;
		font-weight: 700;
		color: var(--text);
		cursor: pointer;
	}
	.vi-chip:hover {
		border-color: var(--accent);
	}
	.vi-chip.active {
		background: var(--accent);
		border-color: var(--accent);
		color: #ffffff;
	}
	@media (max-width: 720px), (orientation: portrait) {
		.vi-body {
			grid-template-columns: 1fr;
			grid-template-rows: auto minmax(0, 1fr);
			align-content: stretch;
			overflow: hidden;
		}
		.vi-board-col {
			width: 100%;
			height: auto;
			container-type: inline-size;
		}
		.vi-board-box {
			width: min(100cqw, max(180px, calc(100cqh - 120px)));
			height: min(100cqw, max(180px, calc(100cqh - 120px)));
			margin: 0 auto;
		}
		.vi-board-box.xq {
			width: min(100cqw, calc(max(180px, 100cqh - 120px) * 9.35 / 10.35));
			height: auto;
		}
		.vi-lines-col {
			overflow-y: auto;
			min-height: 0;
		}
	}
	@media (max-width: 899px) {
		:global(.modal-backdrop.vi-backdrop) {
			padding: 0;
		}
		.vi-modal,
		.vi-modal.resized,
		.vi-modal.maximized {
			width: 100vw !important;
			height: 100dvh !important;
			max-width: 100vw !important;
			max-height: 100dvh !important;
			border-radius: 0;
			border: 0;
		}
		.vi-head-actions [data-testid='variant-maximize'],
		.vi-resize-handle {
			display: none;
		}
		.vi-head {
			padding-top: calc(12px + env(safe-area-inset-top, 0px));
		}
		.vi-controls {
			padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
		}
	}
</style>
