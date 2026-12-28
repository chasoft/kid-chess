<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { app } from '#lib/app.svelte.js';
	import Board from '#lib/board/Board.svelte';
	import type { BoardState } from '#lib/board/renderer.js';
	import { db } from '#lib/db.js';
	import { createGame } from '#lib/game/index.js';
	import type { GameAdapter, PlayedMove, Side } from '#lib/game/types.js';
	import { judgeMove, type Judgement } from '#lib/engine/coach.js';
	import Replay from '#lib/components/Replay.svelte';
	import EvalGraph from '#lib/components/EvalGraph.svelte';
	import {
		MOVE_QUALITIES,
		QUALITY_INFO,
		averageAccuracy,
		bucketQuality,
		countQualities,
		emptyCounts,
		type EvalPoint
	} from '#lib/analytics/analytics.js';
	import type { Game } from '#lib/types.js';
	import { LEVELS, getLevel } from '#lib/engine/levels.js';
	import { hangingPieces } from '#lib/engine/threats.js';
	import {
		evalShare,
		formatScore,
		toFirstPov,
		type EngineController,
		type Score
	} from '#lib/engine/types.js';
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

	let hintArrow = $state<{ from: string; to: string } | null>(null);

	type Mode = 'bot' | 'hotseat';
	let mode = $state<Mode>('hotseat');
	let kidSide = $state<Side>('w');
	let level = $state(2);
	let thinking = $state(false);
	let engineNote = $state('');
	let loadPct = $state<number | null>(null);
	let evalScore = $state<Score | null>(null);
	let showThreats = $state(false);
	let hintTip = $state('');
	let judgements = $state<(Judgement | null)[]>([]);
	/** Eval after each ply (index = ply, 0 = start), White/Red point of view. */
	let evals = $state<(EvalPoint | undefined)[]>([{ ply: 0, cp: 0 }]);
	let pending: Promise<unknown>[] = [];
	let finished = $state<Game | null>(null);
	let reviewing = $state(false);
	let summaryHidden = $state(false);
	let epoch = 0;

	const engines: Partial<Record<GameType, Promise<EngineController>>> = {};

	function engineFor(type: GameType): Promise<EngineController> {
		engines[type] ??= (async () => {
			if (type === 'xiangqi') {
				loadPct = 0;
				const { PikafishController } = await import('#lib/engine/pikafish.js');
				const e = new PikafishController((f) => (loadPct = Math.round(f * 100)));
				await e.init();
				loadPct = null;
				return e;
			}
			const { StockfishEngine } = await import('#lib/engine/stockfish.js');
			const e = new StockfishEngine();
			await e.init();
			return e;
		})().catch((err) => {
			delete engines[type];
			loadPct = null;
			throw err;
		});
		return engines[type];
	}

	const soundOn = $derived(app.active?.soundEnabled ?? true);

	onMount(() => {
		const unlock = () => unlockAudio();
		window.addEventListener('pointerdown', unlock, { once: true });
		return () => window.removeEventListener('pointerdown', unlock);
	});

	$effect(() => {
		if (game.gameType !== gameType) {
			game = createGame(gameType);
			resetRound();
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
			threats: showThreats ? hangingPieces(game.gameType, game.fen(), threatSide) : [],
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
		const beforeFen = game.fen();
		const mover = game.turn();
		const played = game.play(uci);
		if (!played) return;
		selected = null;
		pendingPromotion = null;
		hintArrow = null;
		hintTip = '';
		version++;
		announce(played);
		const kidMove = mode === 'bot' && mover === kidSide;
		if (mode === 'hotseat' || kidMove) void reviewMove(beforeFen, played, mover);
		else void refreshEval();
		void saveIfOver();
		void maybeBotMove();
	}

	const threatSide = $derived.by((): Side => {
		void version;
		return mode === 'bot' ? kidSide : turn;
	});

	const botTurn = $derived(mode === 'bot' && !status.over && turn !== kidSide);

	function resetRound() {
		epoch++;
		selected = null;
		pendingPromotion = null;
		savedId = null;
		hintArrow = null;
		hintTip = '';
		judgements = [];
		evals = [{ ply: 0, cp: 0 }];
		pending = [];
		finished = null;
		reviewing = false;
		summaryHidden = false;
		evalScore = null;
		thinking = false;
		engineNote = '';
		version++;
		void refreshEval();
		void maybeBotMove();
	}

	function terminalScore(mover: Side): Score | null {
		const st = game.status();
		if (!st.over) return null;
		if (st.winner === 'draw' || st.winner === null) return { type: 'cp', value: 0 };
		return { type: 'mate', value: st.winner === mover ? 1 : -1 };
	}

	function recordEval(ply: number, score: Score) {
		const next = [...evals];
		const prev = next[ply];
		const point: EvalPoint = { ply, cp: score.type === 'cp' ? score.value : 0 };
		if (score.type === 'mate') point.mate = score.value;
		if (prev?.quality) point.quality = prev.quality;
		if (prev?.accuracy !== undefined) point.accuracy = prev.accuracy;
		if (prev?.bestMove) point.bestMove = prev.bestMove;
		next[ply] = point;
		evals = next;
	}

	function refreshEval() {
		pending.push(runRefreshEval());
	}

	async function runRefreshEval() {
		const mine = epoch;
		const ply = game.history().length;
		const fen = game.fen();
		const side = game.turn();
		const done = terminalScore(side);
		if (done) {
			evalScore = toFirstPov(done, side);
			recordEval(ply, evalScore);
			return;
		}
		if (ply === 0) {
			evalScore = { type: 'cp', value: 0 };
			return;
		}
		try {
			const engine = await engineFor(game.gameType);
			const a = await engine.analyze(fen, 10);
			if (mine !== epoch || game.fen() !== fen) return;
			if (a.score) {
				evalScore = toFirstPov(a.score, side);
				recordEval(ply, evalScore);
			}
		} catch {
			if (mine === epoch) engineNote = 'Engine could not start';
		}
	}

	function reviewMove(beforeFen: string, played: PlayedMove, mover: Side) {
		pending.push(runReviewMove(beforeFen, played, mover));
	}

	async function runReviewMove(beforeFen: string, played: PlayedMove, mover: Side) {
		const mine = epoch;
		const ply = game.history().length - 1;
		const afterFen = game.fen();
		try {
			const engine = await engineFor(game.gameType);
			const before = await engine.analyze(beforeFen, 10);
			const terminal = terminalScore(mover);
			let afterMover: Score | null = terminal;
			if (!terminal) {
				const after = await engine.analyze(afterFen, 10);
				afterMover = after.score ? { type: after.score.type, value: -after.score.value } : null;
				if (mine === epoch && game.fen() === afterFen && after.score) {
					evalScore = toFirstPov(after.score, game.turn());
				}
			} else if (mine === epoch) {
				evalScore = toFirstPov(terminal, mover);
			}
			if (mine !== epoch) return;
			if (afterMover) recordEval(ply + 1, toFirstPov(afterMover, mover));
			const best = before.bestMove;
			const playedBest = !!best && best.slice(0, 4) === played.uci.slice(0, 4);
			const j = judgeMove(before.score, afterMover, {
				playedBest,
				sacrifice: played.check || !!played.captured
			});
			const next = [...judgements];
			next[ply] = j;
			judgements = next;
			const point = evals[ply + 1];
			const updated = [...evals];
			updated[ply + 1] = {
				ply: ply + 1,
				cp: point?.cp ?? 0,
				...(point?.mate !== undefined ? { mate: point.mate } : {}),
				quality: bucketQuality(j.quality),
				accuracy: j.accuracy,
				...(best ? { bestMove: best } : {})
			};
			evals = updated;
		} catch {
			if (mine === epoch) engineNote = 'Engine could not start';
		}
	}

	async function maybeBotMove() {
		if (mode !== 'bot' || game.status().over || game.turn() === kidSide) return;
		const mine = epoch;
		const fen = game.fen();
		thinking = true;
		engineNote = '';
		try {
			const engine = await engineFor(game.gameType);
			const preset = getLevel(level);
			await engine.setDifficulty(level);
			let uci = await engine.bestMove(fen, preset.movetimeMs);
			if (mine !== epoch || game.fen() !== fen) return;
			const legal = game.legalMoves();
			if (preset.slipChance > 0 && legal.length > 1 && Math.random() < preset.slipChance) {
				const others = legal.filter((m) => m.uci !== uci);
				uci = others[Math.floor(Math.random() * others.length)]?.uci ?? uci;
			}
			if (!uci || !legal.some((m) => m.uci === uci)) {
				uci =
					legal.find((m) => m.uci.slice(0, 4) === uci?.slice(0, 4))?.uci ?? legal[0]?.uci ?? null;
			}
			if (!uci) return;
			const played = game.play(uci);
			if (!played) return;
			version++;
			announce(played);
			void refreshEval();
			void saveIfOver();
		} catch {
			if (mine === epoch) engineNote = 'Engine could not start';
		} finally {
			if (mine === epoch) thinking = false;
		}
	}

	async function showHint() {
		if (status.over || botTurn) return;
		const mine = epoch;
		const fen = game.fen();
		hintTip = 'Looking for a good move…';
		try {
			const engine = await engineFor(game.gameType);
			const a = await engine.analyze(fen, 12);
			if (mine !== epoch || game.fen() !== fen || !a.bestMove) return;
			hintArrow = { from: a.bestMove.slice(0, 2), to: a.bestMove.slice(2, 4) };
			hintTip = 'Try the glowing arrow! 💡';
		} catch {
			hintTip = 'Engine could not start';
		}
	}

	function setMode(next: Mode) {
		if (mode === next) return;
		mode = next;
		newGame();
	}

	function setKidSide(side: Side) {
		if (kidSide === side) return;
		kidSide = side;
		flipped = side === 'b';
		newGame();
	}

	function setLevel(next: number) {
		level = next;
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
		if (status.over || pendingPromotion || botTurn || thinking) return;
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
		if (status.over || pendingPromotion || botTurn || thinking) return;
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
		epoch++;
		thinking = false;
		if (mode === 'bot') {
			let undone = false;
			while (game.history().length && (game.status().over || game.turn() !== kidSide || !undone)) {
				if (!game.undo()) break;
				undone = true;
				if (game.turn() === kidSide && !game.status().over) break;
			}
			if (!undone) return;
		} else if (!game.undo()) return;
		selected = null;
		hintArrow = null;
		hintTip = '';
		judgements = judgements.slice(0, game.history().length);
		evals = evals.slice(0, game.history().length + 1);
		finished = null;
		reviewing = false;
		summaryHidden = false;
		version++;
		void refreshEval();
		void maybeBotMove();
		if (savedId && !game.status().over) {
			await db.games.delete(savedId);
			savedId = null;
		}
	}

	function newGame() {
		game = createGame(game.gameType);
		resetRound();
	}

	async function choose(next: GameType) {
		localGame = next;
		await app.setPreferredGame(next);
	}

	/** Judged eval points that belong to this game (kid moves vs Bot, all moves in 2 Players). */
	function judgedPoints(): EvalPoint[] {
		const moves = game.history();
		return evals.filter(
			(e): e is EvalPoint =>
				!!e && !!e.quality && (mode !== 'bot' || moves[e.ply - 1]?.side === kidSide)
		);
	}

	async function saveIfOver() {
		const s = game.status();
		if (!s.over || finished) return;
		const mine = epoch;
		// Let the coach finish judging the last moves so nothing is lost.
		await Promise.allSettled(pending);
		if (mine !== epoch || !game.status().over || finished) return;
		// vs Bot: result from the kid's side. 2 Players: from the first player (White / Red).
		const view: Side = mode === 'bot' ? kidSide : 'w';
		const result =
			s.winner === 'draw' || s.winner === null ? 'draw' : s.winner === view ? 'win' : 'loss';
		const judged = judgedPoints();
		const stamp = new Date().toISOString();
		const record: Game = {
			id: crypto.randomUUID(),
			profileId: app.active?.id ?? '',
			gameType: game.gameType,
			result,
			moves: game
				.history()
				.map((m) => m.uci)
				.join(' '),
			accuracy: averageAccuracy(judged),
			mode: mode === 'bot' ? 'bot' : 'local',
			botLevel: mode === 'bot' ? level : null,
			playerSide: view,
			evals: $state.snapshot(evals).filter((e): e is EvalPoint => !!e),
			moveCounts: judged.length ? countQualities(judged) : emptyCounts(),
			createdAt: stamp,
			updatedAt: stamp
		};
		if (app.active) {
			await db.games.add(record);
			savedId = record.id;
		}
		finished = record;
	}

	const summaryCounts = $derived(finished?.moveCounts ?? emptyCounts());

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

	const latestBadge = $derived.by(() => {
		for (let i = judgements.length - 1; i >= 0; i--) {
			const j = judgements[i];
			if (j && (mode !== 'bot' || history[i]?.side === kidSide)) return j.badge + ' · ' + j.tip;
		}
		return 'Play a move to get a coach badge!';
	});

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

	function badgeFor(m: PlayedMove | undefined) {
		if (!m) return '';
		const i = history.indexOf(m);
		const j = i >= 0 ? judgements[i] : null;
		return j ? j.badge.split(' ')[0] : '';
	}

	let historyEl = $state<HTMLOListElement | null>(null);
	$effect(() => {
		void history.length;
		if (historyEl) historyEl.scrollTop = historyEl.scrollHeight;
	});
</script>

<svelte:head><title>Play · Kid Chess</title></svelte:head>

{#if reviewing && finished}
	<Replay
		gameType={finished.gameType}
		moves={finished.moves}
		evals={finished.evals}
		accuracy={finished.accuracy}
		moveCounts={finished.moveCounts}
		title="🔎 Game review"
		flipped={finished.playerSide === 'b'}
		onclose={() => (reviewing = false)}
		closeLabel="✕ Back"
	/>
{:else}
	<div class="play">
		<div class="stage" data-testid="board-stage">
			<div
				class="evalbar"
				data-testid="eval-bar"
				data-score={formatScore(evalScore)}
				role="img"
				aria-label="Engine evaluation"
			>
				<div
					class={['eval-first', { red: game.gameType === 'xiangqi' }]}
					style:height={evalShare(evalScore) * 100 + '%'}
				></div>
				<span class="eval-num" data-testid="eval-score">{formatScore(evalScore)}</span>
			</div>
			<Board board={boardState} ontap={onTap} ondrop={onDrop} />
		</div>

		<aside class="panel">
			<div class="opponent" class:bot={mode === 'bot'} data-testid="opponent-block">
				<div class="segmented mini" role="group" aria-label="Opponent">
					<button
						type="button"
						aria-pressed={mode === 'bot'}
						data-testid="mode-bot"
						onclick={() => setMode('bot')}
					>
						🤖 vs Bot
					</button>
					<button
						type="button"
						aria-pressed={mode === 'hotseat'}
						data-testid="mode-hotseat"
						onclick={() => setMode('hotseat')}
					>
						👥 2 Players
					</button>
				</div>
				{#if mode === 'bot'}
					<div class="segmented mini" role="group" aria-label="Your side">
						<button
							type="button"
							aria-pressed={kidSide === 'w'}
							data-testid="side-w"
							onclick={() => setKidSide('w')}
						>
							{sideName('w')}
						</button>
						<button
							type="button"
							aria-pressed={kidSide === 'b'}
							data-testid="side-b"
							onclick={() => setKidSide('b')}
						>
							Black
						</button>
					</div>
					<div class="ladder" role="group" aria-label="Beat Dad level" data-testid="ladder">
						{#each LEVELS as l (l.level)}
							<button
								type="button"
								class="lvl"
								aria-pressed={level === l.level}
								aria-label={l.name}
								title={l.name}
								data-testid={'level-' + l.level}
								onclick={() => setLevel(l.level)}
							>
								<span aria-hidden="true">{l.icon}</span>
							</button>
						{/each}
					</div>
					<p class="level-name" data-testid="level-name">
						{getLevel(level).icon}
						{getLevel(level).name}
						{#if thinking}· thinking…{/if}
						{#if loadPct !== null}· loading engine {loadPct}%{/if}
						{#if engineNote}· {engineNote}{/if}
					</p>
				{/if}
			</div>

			<div class="coach" data-testid="coach">
				<button
					type="button"
					class="btn"
					data-testid="hint"
					onclick={showHint}
					disabled={status.over || botTurn}
				>
					💡 Hint
				</button>
				<button
					type="button"
					class="btn"
					data-testid="threats"
					aria-pressed={showThreats}
					onclick={() => (showThreats = !showThreats)}
				>
					🛡️ Threats
				</button>
				<span class="badge" data-testid="move-badge">
					{latestBadge}
				</span>
			</div>
			{#if hintTip}
				<p class="hint-tip" data-testid="hint-tip">{hintTip}</p>
			{/if}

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
							<span>{row.w?.label ?? ''} {badgeFor(row.w)}</span>
							<span>{row.b?.label ?? ''} {badgeFor(row.b)}</span>
						</li>
					{/each}
				</ol>
			</div>
		</aside>

		{#if finished && !summaryHidden}
			<div class="summary card" data-testid="post-game" role="dialog" aria-label="Game summary">
				<div class="summary-head">
					<strong data-testid="post-game-result">{banner}</strong>
					<button
						type="button"
						class="btn small"
						aria-label="Hide summary"
						data-testid="post-game-hide"
						onclick={() => (summaryHidden = true)}
					>
						✕
					</button>
				</div>
				<div class="summary-line">
					<span class="acc" data-testid="post-game-accuracy">
						🎯 Accuracy {finished.accuracy === null ? '–' : finished.accuracy + '%'}
					</span>
					{#each MOVE_QUALITIES as q (q)}
						<span class="pill" style:--c={QUALITY_INFO[q].color} title={QUALITY_INFO[q].label}>
							{QUALITY_INFO[q].icon}
							{summaryCounts[q]}
						</span>
					{/each}
				</div>
				<div class="summary-graph">
					<EvalGraph
						evals={finished.evals}
						plies={history.length}
						red={finished.gameType === 'xiangqi'}
					/>
				</div>
				<div class="summary-actions">
					<button
						type="button"
						class="btn btn-primary"
						data-testid="review-game"
						onclick={() => (reviewing = true)}
					>
						🔎 Review Game
					</button>
					<button type="button" class="btn" data-testid="summary-new" onclick={newGame}>
						✨ New
					</button>
				</div>
			</div>
		{/if}
	</div>
{/if}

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
		gap: 6px;
	}
	.evalbar {
		position: relative;
		flex: none;
		width: 18px;
		align-self: stretch;
		max-height: 100%;
		margin: 4px 0;
		border-radius: 10px;
		background: #2b2b2b;
		border: 2px solid var(--border);
		overflow: hidden;
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
	}
	.eval-first {
		width: 100%;
		background: #f7f3e8;
		transition: height 0.45s ease;
	}
	.eval-first.red {
		background: #e53935;
	}
	.eval-num {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%) rotate(-90deg);
		font-size: 0.68rem;
		font-weight: 800;
		color: #111;
		background: rgb(255 255 255 / 0.82);
		border-radius: 6px;
		padding: 0 3px;
		white-space: nowrap;
	}
	.opponent,
	.coach {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		align-items: center;
	}
	.mini {
		display: grid;
		grid-auto-flow: column;
		flex: 1;
	}
	.mini button {
		min-height: 44px;
		padding: 4px 6px;
		font-size: 0.85rem;
	}
	.ladder {
		display: grid;
		grid-template-columns: repeat(6, 1fr);
		gap: 4px;
		width: 100%;
	}
	.lvl {
		min-height: 44px;
		border-radius: 12px;
		border: 2px solid var(--border);
		background: var(--surface-2);
		font-size: 1.25rem;
		cursor: pointer;
	}
	.lvl[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent);
	}
	.level-name,
	.hint-tip {
		margin: 0;
		font-weight: 700;
		font-size: 0.85rem;
		width: 100%;
	}
	.coach .btn {
		min-height: 44px;
		padding: 4px 8px;
	}
	.coach .btn[aria-pressed='true'] {
		border-color: #ff8a00;
	}
	.badge {
		flex: 1;
		font-weight: 700;
		font-size: 0.82rem;
		min-width: 0;
	}
	.stage {
		min-width: 0;
		min-height: 0;
		display: flex;
		flex-direction: row;
		align-items: stretch;
		justify-content: center;
		gap: 6px;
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

	/* Portrait phones: tighter blocks so the board stays big and every control stays visible. */
	@media (max-width: 600px) and (orientation: portrait) {
		.panel {
			gap: 4px 6px;
		}
		.opponent.bot {
			display: grid;
			grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
			gap: 4px 6px;
		}
		.opponent.bot .ladder {
			grid-column: 1 / -1;
		}
		.opponent.bot .level-name {
			display: none;
		}
		.captured,
		.legend {
			display: none;
		}
		.history {
			height: 40px;
		}
		.mini button,
		.modes button {
			min-height: 44px;
			font-size: 0.85rem;
		}
	}

	.play {
		position: relative;
	}
	.summary {
		position: absolute;
		z-index: 5;
		left: 50%;
		bottom: 8px;
		transform: translateX(-50%);
		width: min(440px, calc(100% - 16px));
		margin: 0;
		padding: 12px;
		display: flex;
		flex-direction: column;
		gap: 8px;
		box-shadow: 0 10px 30px rgb(0 0 0 / 0.35);
	}
	.summary-head,
	.summary-actions {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.summary-actions .btn {
		flex: 1;
		min-height: 48px;
	}
	.summary .small {
		min-height: 36px;
		padding: 2px 10px;
	}
	.summary-line {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		align-items: center;
	}
	.summary .acc {
		font-weight: 900;
	}
	.pill {
		font-size: 0.8rem;
		font-weight: 800;
		padding: 1px 7px;
		border-radius: 999px;
		border: 2px solid var(--c);
	}
	.summary-graph {
		height: 90px;
	}
</style>
