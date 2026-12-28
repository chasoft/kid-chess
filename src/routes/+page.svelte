<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { app } from '#lib/app.svelte.js';
	import Board from '#lib/board/Board.svelte';
	import type { BoardState } from '#lib/board/renderer.js';
	import { db } from '#lib/db.js';
	import { createGame } from '#lib/game/index.js';
	import type { GameAdapter, PlayedMove, Side } from '#lib/game/types.js';
	import { playSound, unlockAudio } from '#lib/sound.js';
	import type { GameType } from '#lib/types.js';

	let localGame = $state<GameType>('chess');
	const gameType = $derived(app.active?.preferredGame ?? localGame);

	let game = $state.raw<GameAdapter>(createGame('chess'));
	let version = $state(0);
	let selected = $state<string | null>(null);
	let flipped = $state(false);
	let pendingPromotion = $state<{ from: string; to: string } | null>(null);
	let savedId: string | null = null;

	/** PR 3 hook: engine hint arrow drawn on the board. */
	let hintArrow = $state<{ from: string; to: string } | null>(null);

	const soundOn = $derived(app.active?.soundEnabled ?? true);

	onMount(() => {
		const unlock = () => unlockAudio();
		window.addEventListener('pointerdown', unlock, { once: true });
		return () => window.removeEventListener('pointerdown', unlock);
	});

	$effect(() => {
		if (game.gameType !== gameType) {
			game = createGame(gameType);
			selected = null;
			pendingPromotion = null;
			savedId = null;
			hintArrow = null;
			version++;
		}
	});

	const history = $derived.by(() => {
		void version;
		return [...game.history()];
	});
	const status = $derived.by(() => {
		void version;
		return game.status();
	});
	const turn = $derived.by(() => {
		void version;
		return game.turn();
	});
	const captured = $derived.by(() => {
		void version;
		return game.captured();
	});

	const sideName = (side: Side) =>
		game.gameType === 'xiangqi'
			? side === 'w'
				? 'Red'
				: 'Black'
			: side === 'w'
				? 'White'
				: 'Black';

	const REASONS: Record<string, string> = {
		checkmate: 'Checkmate',
		stalemate: 'Stalemate',
		repetition: 'Draw by repetition',
		'fifty-move': 'Draw: 50 moves without a capture',
		insufficient: 'Draw: not enough pieces',
		'perpetual-check': 'Perpetual check',
		'sixty-move': 'Draw: 60 moves without a capture'
	};

	const banner = $derived.by(() => {
		if (!status.over) {
			return sideName(turn) + "'s turn" + (status.check ? ' · Check!' : '');
		}
		const why = status.reason ? (REASONS[status.reason] ?? '') : '';
		if (status.winner === 'draw' || status.winner === null) return 'Draw! 🤝 ' + why;
		return sideName(status.winner) + ' wins! 🎉 ' + why;
	});

	const targets = $derived.by(() => {
		void version;
		if (!selected) return [];
		const seen = new SvelteMap<string, boolean>();
		for (const m of game.legalMovesFrom(selected)) seen.set(m.to, m.capture);
		return [...seen].map(([to, capture]) => ({ to, capture }));
	});

	const boardState = $derived.by((): BoardState => {
		void version;
		return {
			gameType: game.gameType,
			files: game.files,
			ranks: game.ranks,
			intersections: game.intersections,
			pieces: game.pieces(),
			selected,
			targets,
			lastMove: game.lastMove(),
			checkedKing: game.checkedKing(),
			flipped,
			hintArrow,
			ply: game.history().length,
			over: status.over && status.reason === 'checkmate'
		};
	});

	function tryMove(from: string, to: string) {
		if (status.over) return;
		const options = game.legalMovesFrom(from).filter((m) => m.to === to);
		if (!options.length) return;
		if (options.some((m) => m.promotion)) {
			pendingPromotion = { from, to };
			return;
		}
		commit(options[0].uci);
	}

	function commit(uci: string) {
		const played = game.play(uci);
		if (!played) return;
		selected = null;
		pendingPromotion = null;
		hintArrow = null;
		version++;
		announce(played);
		void saveIfOver();
	}

	function announce(played: PlayedMove) {
		const s = game.status();
		if (s.over) playSound(s.winner === 'draw' ? 'draw' : 'win', soundOn);
		else if (played.check) playSound('check', soundOn);
		else if (played.castle) playSound('castle', soundOn);
		else if (played.captured) playSound('capture', soundOn);
		else playSound('move', soundOn);
	}

	function onTap(square: string) {
		if (status.over || pendingPromotion) return;
		if (selected && selected !== square) {
			const legal = game.legalMovesFrom(selected).some((m) => m.to === square);
			if (legal) {
				tryMove(selected, square);
				return;
			}
		}
		const piece = game.pieceAt(square);
		if (piece && piece.side === game.turn()) {
			selected = selected === square ? null : square;
			if (selected) playSound('select', soundOn);
		} else {
			selected = null;
		}
	}

	function onDrop(from: string, to: string) {
		if (status.over || pendingPromotion) return;
		const piece = game.pieceAt(from);
		if (!piece || piece.side !== game.turn()) return;
		selected = from;
		tryMove(from, to);
		if (!game.legalMovesFrom(from).some((m) => m.to === to)) selected = from;
	}

	function promote(role: string) {
		if (!pendingPromotion) return;
		commit(pendingPromotion.from + pendingPromotion.to + role);
	}

	async function undo() {
		if (pendingPromotion) {
			pendingPromotion = null;
			return;
		}
		if (!game.undo()) return;
		selected = null;
		version++;
		if (savedId && !game.status().over) {
			await db.games.delete(savedId);
			savedId = null;
		}
	}

	function newGame() {
		game = createGame(game.gameType);
		selected = null;
		pendingPromotion = null;
		savedId = null;
		hintArrow = null;
		version++;
	}

	async function choose(next: GameType) {
		localGame = next;
		await app.setPreferredGame(next);
	}

	async function saveIfOver() {
		const s = game.status();
		const profile = app.active;
		if (!s.over || !profile || savedId) return;
		// Hot-seat result from the first player's view (White / Red).
		const result =
			s.winner === 'draw' || s.winner === null ? 'draw' : s.winner === 'w' ? 'win' : 'loss';
		const id = crypto.randomUUID();
		const stamp = new Date().toISOString();
		await db.games.add({
			id,
			profileId: profile.id,
			gameType: game.gameType,
			result,
			moves: game
				.history()
				.map((m) => m.uci)
				.join(' '),
			accuracy: null,
			createdAt: stamp,
			updatedAt: stamp
		});
		savedId = id;
	}

	const CHESS_ICON: Record<Side, Record<string, string>> = {
		w: { k: '♔', q: '♕', r: '♖', b: '♗', n: '♘', p: '♙' },
		b: { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
	};
	const XQ_ICON: Record<Side, Record<string, string>> = {
		w: { k: '帥', a: '仕', b: '相', n: '傌', r: '俥', c: '炮', p: '兵' },
		b: { k: '將', a: '士', b: '象', n: '馬', r: '車', c: '砲', p: '卒' }
	};
	function icon(role: string, side: Side) {
		return (game.gameType === 'xiangqi' ? XQ_ICON : CHESS_ICON)[side][role] ?? role;
	}

	const PROMOS = [
		{ role: 'q', name: 'Queen', icon: '♕' },
		{ role: 'r', name: 'Rook', icon: '♖' },
		{ role: 'b', name: 'Bishop', icon: '♗' },
		{ role: 'n', name: 'Knight', icon: '♘' }
	];

	const pairs = $derived.by(() => {
		const rows: { n: number; w?: PlayedMove; b?: PlayedMove }[] = [];
		history.forEach((m, i) => {
			const n = Math.floor(i / 2);
			rows[n] ??= { n: n + 1 };
			if (m.side === 'w' && i % 2 === 0) rows[n].w = m;
			else if (i % 2 === 0) rows[n].w = m;
			else rows[n].b = m;
		});
		return rows;
	});

	let historyEl = $state<HTMLOListElement | null>(null);
	$effect(() => {
		void history.length;
		if (historyEl) historyEl.scrollTop = historyEl.scrollHeight;
	});
</script>

<svelte:head><title>Play · Kid Chess</title></svelte:head>

<div class="play">
	<div class="stage" data-testid="board-stage">
		<Board board={boardState} ontap={onTap} ondrop={onDrop} />
	</div>

	<aside class="panel">
		<div class="segmented modes" role="group" aria-label="Choose a game">
			<button
				type="button"
				aria-pressed={gameType === 'chess'}
				data-testid="game-chess"
				onclick={() => choose('chess')}
			>
				♟️ Chess
			</button>
			<button
				type="button"
				aria-pressed={gameType === 'xiangqi'}
				data-testid="game-xiangqi"
				onclick={() => choose('xiangqi')}
			>
				🐘 Xiangqi 象棋
			</button>
		</div>

		<div
			class={['turn', { check: status.check && !status.over, over: status.over }]}
			data-testid="turn"
			aria-live="polite"
		>
			<span
				class={[
					'dot',
					{ 'dark-side': turn === 'b', 'red-side': game.gameType === 'xiangqi' && turn === 'w' }
				]}
			></span>
			{banner}
		</div>

		<div class="actions">
			<button
				type="button"
				class="btn"
				data-testid="undo"
				onclick={undo}
				disabled={history.length === 0 && !pendingPromotion}
			>
				↩️ Undo
			</button>
			<button type="button" class="btn" data-testid="flip" onclick={() => (flipped = !flipped)}>
				🔄 Flip
			</button>
			<button type="button" class="btn btn-primary" data-testid="new-game" onclick={newGame}>
				✨ New
			</button>
		</div>

		<div class="captured" data-testid="captured">
			<div>
				<span class="muted">{sideName('w')} took:</span>
				{#each captured.w as role, i (i)}<span class="cap">{icon(role, 'b')}</span>{/each}
			</div>
			<div>
				<span class="muted">{sideName('b')} took:</span>
				{#each captured.b as role, i (i)}<span class="cap">{icon(role, 'w')}</span>{/each}
			</div>
		</div>

		{#if game.gameType === 'xiangqi'}
			<details class="legend" data-testid="xiangqi-legend">
				<summary>Piece guide 📖</summary>
				<div class="legend-grid">
					<span>帥/將 General</span><span>仕/士 Advisor</span><span>相/象 Elephant</span>
					<span>傌/馬 Horse</span><span>俥/車 Chariot</span><span>炮/砲 Cannon</span>
					<span>兵/卒 Soldier</span>
				</div>
			</details>
		{/if}

		<div class="moves-block">
			<h2>Moves</h2>
			<ol class="history" bind:this={historyEl} data-testid="move-history">
				{#if history.length === 0}
					<li class="muted empty">Tap a piece to start! 👆</li>
				{/if}
				{#each pairs as row (row.n)}
					<li>
						<span class="num">{row.n}.</span>
						<span>{row.w?.label ?? ''}</span>
						<span>{row.b?.label ?? ''}</span>
					</li>
				{/each}
			</ol>
		</div>
	</aside>
</div>

{#if pendingPromotion}
	<div class="modal-backdrop" role="presentation">
		<div
			class="modal card"
			role="dialog"
			aria-modal="true"
			aria-label="Choose a promotion"
			data-testid="promotion"
		>
			<h2>Pick your new piece!</h2>
			<div class="promo-grid">
				{#each PROMOS as p (p.role)}
					<button
						type="button"
						class="promo"
						data-testid={'promo-' + p.role}
						onclick={() => promote(p.role)}
					>
						<span class="promo-icon">{p.icon}</span>
						<span>{p.name}</span>
					</button>
				{/each}
			</div>
		</div>
	</div>
{/if}

<style>
	.play {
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
		align-items: center;
		justify-content: center;
	}
	.panel {
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 6px 8px;
		align-items: center;
	}
	.modes {
		display: grid;
		width: 100%;
	}
	.modes button {
		min-height: 44px;
		padding: 4px 8px;
		font-size: 0.95rem;
	}
	.turn {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 44px;
		padding: 4px 10px;
		border-radius: 999px;
		background: var(--surface);
		border: 2px solid var(--border);
		font-weight: 800;
		font-size: 0.95rem;
		text-align: center;
	}
	.turn.check {
		border-color: var(--danger);
		color: var(--danger);
	}
	.turn.over {
		border-color: var(--accent);
	}
	.dot {
		flex: none;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: #ffffff;
		border: 2px solid #333;
	}
	.dot.dark-side {
		background: #222;
	}
	.dot.red-side {
		background: #d32f2f;
		border-color: #8e1b1b;
	}
	.actions {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 6px;
	}
	.actions .btn {
		min-height: 44px;
		padding: 4px;
		font-size: 0.9rem;
	}
	.captured {
		display: grid;
		gap: 2px;
		font-size: 1.05rem;
		min-height: 44px;
	}
	.cap {
		margin-left: 2px;
	}
	.moves-block {
		grid-column: 1 / -1;
		min-height: 0;
	}
	.moves-block h2 {
		display: none;
	}
	.history {
		list-style: none;
		margin: 0;
		padding: 4px 6px;
		height: 64px;
		overflow-y: auto;
		border-radius: 12px;
		background: var(--surface-2);
		overscroll-behavior: contain;
	}
	.history li {
		display: grid;
		grid-template-columns: 2.2em 1fr 1fr;
		gap: 4px;
		padding: 2px 4px;
		font-weight: 700;
	}
	.history .num {
		color: var(--muted);
	}
	.history .empty {
		display: block;
		font-weight: 600;
	}
	.legend {
		grid-column: 1 / -1;
		font-size: 0.9rem;
	}
	.legend summary {
		cursor: pointer;
		font-weight: 700;
		min-height: 32px;
		display: flex;
		align-items: center;
	}
	.legend-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
	}
	.modal-backdrop {
		position: fixed;
		inset: 0;
		background: rgb(0 0 0 / 0.45);
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 50;
		padding: 16px;
	}
	.modal {
		width: min(100%, 420px);
		text-align: center;
	}
	.promo-grid {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 8px;
	}
	.promo {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		min-height: 84px;
		border-radius: 16px;
		border: 2px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-weight: 800;
		cursor: pointer;
	}
	.promo-icon {
		font-size: 2.4rem;
		line-height: 1;
	}

	/* Desktop & iPad landscape: board stage + right panel */
	@media (orientation: landscape) and (min-width: 768px) {
		.play {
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
		.turn {
			font-size: 1.1rem;
			min-height: 48px;
		}
		.actions .btn {
			min-height: 52px;
			font-size: 1rem;
		}
		.captured {
			font-size: 1.25rem;
		}
		.moves-block {
			flex: 1;
			display: flex;
			flex-direction: column;
		}
		.moves-block h2 {
			display: block;
			margin-bottom: 6px;
		}
		.history {
			flex: 1;
			height: auto;
			min-height: 60px;
		}
	}
</style>
