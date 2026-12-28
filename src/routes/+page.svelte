<script lang="ts">
	import { onMount } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import { app } from '#lib/app.svelte.js';
	import Board from '#lib/board/Board.svelte';
	import type { BoardState } from '#lib/board/renderer.js';
	import { db } from '#lib/db.js';
	import { createGame } from '#lib/game/index.js';
	import type { GameAdapter, PlayedMove, Side } from '#lib/game/types.js';
	import { judgeMove, type Judgement } from '#lib/engine/coach.js';
	import BotAvatar from '#lib/components/BotAvatar.svelte';
	import EvalGraph from '#lib/components/EvalGraph.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import OpponentModal from '#lib/components/OpponentModal.svelte';
	import Replay from '#lib/components/Replay.svelte';
	import {
		MOVE_QUALITIES,
		QUALITY_INFO,
		averageAccuracy,
		bucketQuality,
		countQualities,
		emptyCounts,
		type EvalPoint
	} from '#lib/analytics/analytics.js';
	import type { Game, GameType } from '#lib/types.js';
	import { getLevel } from '#lib/engine/levels.js';
	import { hangingPieces } from '#lib/engine/threats.js';
	import {
		evalShare,
		formatScore,
		toFirstPov,
		type EngineController,
		type Score
	} from '#lib/engine/types.js';
	import { playSound, unlockAudio } from '#lib/sound.js';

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
	let mode = $state<Mode>('bot');
	let kidSide = $state<Side>('w');
	let level = $state(2);
	let opponentModalOpen = $state(false);
	let beatenLevels = $state<number[]>([]);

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
	const currentBot = $derived(getLevel(level));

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

	$effect(() => {
		const pid = app.active?.id;
		const gt = gameType;
		void finished;
		if (!pid) {
			beatenLevels = [];
			return;
		}
		void db.games
			.where('profileId')
			.equals(pid)
			.toArray()
			.then((rows) => {
				const s: number[] = [];
				for (const g of rows) {
					if (g.gameType === gt && g.mode === 'bot' && g.result === 'win' && g.botLevel) {
						if (!s.includes(g.botLevel)) s.push(g.botLevel);
					}
				}
				beatenLevels = s;
			});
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
		if (status.winner === 'draw' || status.winner === null) return 'Draw · ' + why;
		return sideName(status.winner) + ' wins · ' + why;
	});

	const PIECE_VAL_CHESS: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
	const PIECE_VAL_XQ: Record<string, number> = { p: 1, a: 2, b: 2, n: 4, c: 4.5, r: 9 };

	function materialSum(roles: string[]): number {
		const table = game.gameType === 'xiangqi' ? PIECE_VAL_XQ : PIECE_VAL_CHESS;
		return roles.reduce((acc, r) => acc + (table[r] ?? 0), 0);
	}

	const topSide = $derived<Side>(flipped ? 'w' : 'b');
	const bottomSide = $derived<Side>(flipped ? 'b' : 'w');

	const topMatLead = $derived.by(() => {
		const diff = materialSum(captured[topSide]) - materialSum(captured[bottomSide]);
		return diff >= 1 ? Math.round(diff) : 0;
	});
	const bottomMatLead = $derived.by(() => {
		const diff = materialSum(captured[bottomSide]) - materialSum(captured[topSide]);
		return diff >= 1 ? Math.round(diff) : 0;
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
		hintTip = 'Finding the best move…';
		try {
			const engine = await engineFor(game.gameType);
			const a = await engine.analyze(fen, 12);
			if (mine !== epoch || game.fen() !== fen || !a.bestMove) return;
			hintArrow = { from: a.bestMove.slice(0, 2), to: a.bestMove.slice(2, 4) };
			hintTip = 'Follow the green arrow on the board!';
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

	function applyOpponentChoice(cfg: { mode: Mode; level: number; side: Side }) {
		mode = cfg.mode;
		level = cfg.level;
		kidSide = cfg.side;
		flipped = cfg.mode === 'bot' ? cfg.side === 'b' : false;
		opponentModalOpen = false;
		newGame();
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
		await Promise.allSettled(pending);
		if (mine !== epoch || !game.status().over || finished) return;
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
		return 'Make a move for live coach feedback';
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

	function qualityDotColor(m: PlayedMove | undefined): string | null {
		if (!m) return null;
		const i = history.indexOf(m);
		const j = i >= 0 ? judgements[i] : null;
		if (!j) return null;
		const q = bucketQuality(j.quality);
		return QUALITY_INFO[q].color;
	}

	const evalPct = $derived(evalShare(evalScore) * 100);
	const whiteAhead = $derived(evalPct >= 50);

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
		title="Game Review"
		flipped={finished.playerSide === 'b'}
		onclose={() => (reviewing = false)}
		closeLabel="Back"
	/>
{:else}
	<div class="play-layout">
		<!-- Center Stage: Opponent Bar + [Eval Bar + Board] + Player Bar -->
		<section class="play-center" aria-label="Chess board">
			<div class="player-strip" data-testid="opponent-bar">
				<div class="strip-left">
					<BotAvatar variant={mode === 'bot' ? currentBot.icon : 'hotseat'} size={34} />
					<div class="strip-meta">
						<div class="strip-name-row">
							<strong class="strip-name" data-testid="level-name">
								{mode === 'bot' ? currentBot.name : 'Player 2 (' + sideName(topSide) + ')'}
							</strong>
							{#if mode === 'bot'}
								<span class="elo-chip">~{currentBot.elo}</span>
								<span class="mini-stars" aria-label={'Level ' + currentBot.level}>
									{#each Array.from({ length: currentBot.level }, (_v, idx) => idx) as i (i)}
										<Icon name="star-filled" size={10} />
									{/each}
								</span>
							{/if}
							{#if thinking}
								<span class="thinking-pill">
									<span class="pulse-dot"></span>
									Thinking…
								</span>
							{:else if loadPct !== null}
								<span class="thinking-pill">Loading {loadPct}%</span>
							{:else if engineNote}
								<span class="thinking-pill warn">{engineNote}</span>
							{/if}
						</div>
						<div class="strip-caps" data-testid="captured">
							{#each captured[topSide] as role, i (i)}
								<span class="cap-glyph">{icon(role, topSide === 'w' ? 'b' : 'w')}</span>
							{/each}
							{#if topMatLead > 0}
								<span class="mat-plus">+{topMatLead}</span>
							{/if}
						</div>
					</div>
				</div>
				<button
					type="button"
					class="btn strip-change"
					data-testid="change-opponent"
					onclick={() => (opponentModalOpen = true)}
				>
					<span>Change</span>
					<Icon name="chevron-right" size={14} />
				</button>
			</div>

			<div class="stage-row" data-testid="board-stage">
				<div
					class="evalbar"
					data-testid="eval-bar"
					data-score={formatScore(evalScore)}
					role="img"
					aria-label="Engine evaluation"
				>
					<div
						class={['eval-fill', { red: game.gameType === 'xiangqi' }]}
						style:height={evalPct + '%'}
					></div>
					<span class={['eval-num', whiteAhead ? 'bottom' : 'top']} data-testid="eval-score">
						{formatScore(evalScore)}
					</span>
				</div>
				<div class={['board-wrap', { xq: game.gameType === 'xiangqi' }]}>
					<Board board={boardState} ontap={onTap} ondrop={onDrop} />
				</div>
			</div>

			<div class="player-strip" data-testid="player-bar">
				<div class="strip-left">
					{#if app.active}
						<span class="kid-badge" aria-hidden="true">{app.active.avatar}</span>
					{:else}
						<BotAvatar variant="player" size={34} />
					{/if}
					<div class="strip-meta">
						<div class="strip-name-row">
							<strong class="strip-name">
								{#if app.active}
									{app.active.name}
								{:else}
									You ({sideName(bottomSide)})
								{/if}
							</strong>
							<span
								class={[
									'side-tag',
									{
										black: bottomSide === 'b',
										red: game.gameType === 'xiangqi' && bottomSide === 'w'
									}
								]}
							>
								{sideName(bottomSide)}
							</span>
							{#if !app.active}
								<a class="quick-profile-link" href={resolve('/profiles')}>Sign in</a>
							{/if}
						</div>
						<div class="strip-caps">
							{#each captured[bottomSide] as role, i (i)}
								<span class="cap-glyph">{icon(role, bottomSide === 'w' ? 'b' : 'w')}</span>
							{/each}
							{#if bottomMatLead > 0}
								<span class="mat-plus">+{bottomMatLead}</span>
							{/if}
						</div>
					</div>
				</div>
				<div
					class={['turn-pill', { check: status.check && !status.over, over: status.over }]}
					data-testid="turn"
					aria-live="polite"
				>
					<span
						class={[
							'turn-dot',
							{
								'dark-side': turn === 'b',
								'red-side': game.gameType === 'xiangqi' && turn === 'w'
							}
						]}
					></span>
					<span>{banner}</span>
				</div>
			</div>
		</section>

		<!-- Structured Right Sidebar Panel -->
		<aside class="play-panel" aria-label="Game controls">
			<!-- 1. Game Switcher -->
			<div class="segmented game-switch" role="group" aria-label="Choose a game">
				<button
					type="button"
					aria-pressed={gameType === 'chess'}
					data-testid="game-chess"
					onclick={() => choose('chess')}
				>
					<Icon name="chess" size={15} />
					<span>Chess</span>
				</button>
				<button
					type="button"
					aria-pressed={gameType === 'xiangqi'}
					data-testid="game-xiangqi"
					onclick={() => choose('xiangqi')}
				>
					<Icon name="xiangqi" size={15} />
					<span>Xiangqi 象棋</span>
				</button>
			</div>

			<!-- 2. Opponent Card -->
			<div class="panel-section" data-testid="opponent-block">
				<div class="segmented mode-switch" role="group" aria-label="Opponent mode">
					<button
						type="button"
						aria-pressed={mode === 'bot'}
						data-testid="mode-bot"
						onclick={() => setMode('bot')}
					>
						<Icon name="bot" size={15} />
						<span>vs Bot</span>
					</button>
					<button
						type="button"
						aria-pressed={mode === 'hotseat'}
						data-testid="mode-hotseat"
						onclick={() => setMode('hotseat')}
					>
						<Icon name="two-players" size={15} />
						<span>2 Players</span>
					</button>
				</div>

				<button
					type="button"
					class="opp-picker-btn"
					data-testid="choose-opponent"
					onclick={() => (opponentModalOpen = true)}
				>
					<BotAvatar variant={mode === 'bot' ? currentBot.icon : 'hotseat'} size={36} />
					<div class="opp-picker-text">
						<span class="opp-picker-label">
							{mode === 'bot' ? 'Choose Opponent' : 'Pass & Play'}
						</span>
						<strong class="opp-picker-val">
							{#if mode === 'bot'}
								{currentBot.name} · ~{currentBot.elo}
							{:else}
								2 Players on this device
							{/if}
						</strong>
					</div>
					<Icon name="chevron-right" size={16} class="muted" />
				</button>

				{#if mode === 'bot'}
					<div class="segmented side-switch" role="group" aria-label="Your side">
						<button
							type="button"
							aria-pressed={kidSide === 'w'}
							data-testid="side-w"
							onclick={() => setKidSide('w')}
						>
							Play {sideName('w')}
						</button>
						<button
							type="button"
							aria-pressed={kidSide === 'b'}
							data-testid="side-b"
							onclick={() => setKidSide('b')}
						>
							Play Black
						</button>
					</div>
				{/if}
			</div>

			<!-- 3. Coach Strip -->
			<div class="panel-section coach-section" data-testid="coach">
				<div class="coach-btns">
					<button
						type="button"
						class="btn coach-btn"
						data-testid="hint"
						onclick={showHint}
						disabled={status.over || botTurn}
					>
						<Icon name="hint" size={15} />
						<span>Hint</span>
					</button>
					<button
						type="button"
						class="btn coach-btn"
						data-testid="threats"
						aria-pressed={showThreats}
						onclick={() => (showThreats = !showThreats)}
					>
						<Icon name="shield" size={15} />
						<span>Threats</span>
					</button>
				</div>
				<div class="coach-tip" data-testid="move-badge">
					{#if hintTip}
						<span data-testid="hint-tip">{hintTip}</span>
					{:else}
						{latestBadge}
					{/if}
				</div>
			</div>

			{#if game.gameType === 'xiangqi'}
				<details class="xq-guide" data-testid="xiangqi-legend">
					<summary>
						<Icon name="book" size={14} />
						<span>Xiangqi piece guide</span>
						<Icon name="chevron-down" size={14} class="guide-chev" />
					</summary>
					<div class="legend-grid">
						<span>帥/將 General</span><span>仕/士 Advisor</span><span>相/象 Elephant</span>
						<span>傌/馬 Horse</span><span>俥/車 Chariot</span><span>炮/砲 Cannon</span>
						<span>兵/卒 Soldier</span>
					</div>
				</details>
			{/if}

			<!-- 4. Move History (2-column Chess.com/Lichess style) -->
			<div class="moves-card">
				<div class="moves-head">
					<span>Moves</span>
					<span class="muted">{history.length} ply</span>
				</div>
				<ol class="history-table" bind:this={historyEl} data-testid="move-history">
					{#if history.length === 0}
						<li class="empty-moves">Tap a piece to start!</li>
					{/if}
					{#each pairs as row (row.n)}
						{@const wDot = qualityDotColor(row.w)}
						{@const bDot = qualityDotColor(row.b)}
						<li class="move-row">
							<span class="move-num">{row.n}.</span>
							<span class="move-cell">
								{row.w?.label ?? ''}
								{#if wDot}<span class="q-dot" style:background={wDot}></span>{/if}
							</span>
							<span class="move-cell">
								{row.b?.label ?? ''}
								{#if bDot}<span class="q-dot" style:background={bDot}></span>{/if}
							</span>
						</li>
					{/each}
				</ol>
			</div>

			<!-- 5. Action Footer -->
			<div class="action-footer">
				<button
					type="button"
					class="btn"
					data-testid="undo"
					onclick={undo}
					disabled={history.length === 0 && !pendingPromotion}
				>
					<Icon name="undo" size={15} />
					<span>Undo</span>
				</button>
				<button type="button" class="btn" data-testid="flip" onclick={() => (flipped = !flipped)}>
					<Icon name="flip" size={15} />
					<span>Flip</span>
				</button>
				<button type="button" class="btn btn-primary" data-testid="new-game" onclick={newGame}>
					<Icon name="refresh" size={15} />
					<span>New</span>
				</button>
			</div>
		</aside>

		<!-- Post-Game Summary Overlay Card -->
		{#if finished && !summaryHidden}
			<div
				class="summary-overlay card"
				data-testid="post-game"
				role="dialog"
				aria-label="Game summary"
			>
				<div class="summary-head">
					<div class="summary-title">
						<Icon name="trophy" size={18} />
						<strong data-testid="post-game-result">{banner}</strong>
					</div>
					<button
						type="button"
						class="btn summary-close"
						aria-label="Hide summary"
						data-testid="post-game-hide"
						onclick={() => (summaryHidden = true)}
					>
						<Icon name="close" size={15} />
					</button>
				</div>
				<div class="summary-line">
					<span class="acc" data-testid="post-game-accuracy">
						<Icon name="target" size={14} />
						Accuracy {finished.accuracy === null ? '–' : finished.accuracy + '%'}
					</span>
					<div class="q-pills">
						{#each MOVE_QUALITIES as q (q)}
							<span class="q-pill" style:--c={QUALITY_INFO[q].color} title={QUALITY_INFO[q].label}>
								<span class="q-pill-dot"></span>
								<span>{summaryCounts[q]}</span>
							</span>
						{/each}
					</div>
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
						<Icon name="search" size={15} />
						<span>Review Game</span>
					</button>
					<button type="button" class="btn" data-testid="summary-new" onclick={newGame}>
						<Icon name="refresh" size={15} />
						<span>New Game</span>
					</button>
				</div>
			</div>
		{/if}
	</div>
{/if}

<OpponentModal
	open={opponentModalOpen}
	{gameType}
	currentMode={mode}
	currentLevel={level}
	currentSide={kidSide}
	{beatenLevels}
	onclose={() => (opponentModalOpen = false)}
	onstart={applyOpponentChoice}
/>

{#if pendingPromotion}
	<div class="modal-backdrop" role="presentation">
		<div
			class="modal-panel promo-modal"
			role="dialog"
			aria-modal="true"
			aria-label="Choose a promotion"
			data-testid="promotion"
		>
			<h2>Pick your new piece</h2>
			<div class="promo-grid">
				{#each PROMOS as p (p.role)}
					<button
						type="button"
						class="promo-btn"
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
	.play-layout {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 336px;
		gap: 16px;
		height: 100%;
		width: 100%;
		padding: 14px 18px;
		overflow: hidden;
	}

	/* ---------- Center Stage ---------- */
	.play-center {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-width: 0;
		min-height: 0;
		height: 100%;
	}

	.player-strip {
		width: 100%;
		max-width: 720px;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 6px 10px;
		border-radius: 12px;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: var(--shadow);
		flex-shrink: 0;
		min-height: 48px;
	}

	.strip-left {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		flex: 1;
	}

	.kid-badge {
		width: 34px;
		height: 34px;
		border-radius: 10px;
		background: var(--accent-soft);
		display: grid;
		place-items: center;
		font-size: 18px;
		flex-shrink: 0;
	}

	.strip-meta {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.strip-name-row {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: nowrap;
		min-width: 0;
	}

	.strip-name {
		font-size: 14px;
		font-weight: 800;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.elo-chip {
		font-size: 11px;
		font-weight: 700;
		padding: 1px 6px;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--muted);
		flex-shrink: 0;
	}

	.mini-stars {
		display: inline-flex;
		align-items: center;
		gap: 1px;
		color: #f59e0b;
		flex-shrink: 0;
	}

	.thinking-pill {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		font-size: 11.5px;
		font-weight: 700;
		color: var(--accent);
		white-space: nowrap;
	}

	.thinking-pill.warn {
		color: var(--danger);
	}

	.pulse-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--accent);
		animation: pulse 1s ease-in-out infinite;
	}

	@keyframes pulse {
		0%,
		100% {
			opacity: 0.35;
			transform: scale(0.85);
		}
		50% {
			opacity: 1;
			transform: scale(1.15);
		}
	}

	.strip-caps {
		display: flex;
		align-items: center;
		gap: 2px;
		min-height: 16px;
		font-size: 13px;
		line-height: 1;
		color: var(--muted);
		overflow: hidden;
	}

	.cap-glyph {
		opacity: 0.85;
	}

	.mat-plus {
		margin-left: 4px;
		font-size: 11px;
		font-weight: 800;
		color: var(--text);
	}

	.strip-change {
		min-height: 32px;
		padding: 0 10px;
		font-size: 12.5px;
		border-radius: 9px;
		flex-shrink: 0;
	}

	.side-tag {
		font-size: 11px;
		font-weight: 700;
		padding: 1px 7px;
		border-radius: 999px;
		background: #ffffff;
		color: #1c1917;
		border: 1px solid rgba(28, 25, 23, 0.2);
		flex-shrink: 0;
	}

	.side-tag.black {
		background: #1e293b;
		color: #f8fafc;
		border-color: #1e293b;
	}

	.side-tag.red {
		background: #dc2626;
		color: #ffffff;
		border-color: #b91c1c;
	}

	.quick-profile-link {
		font-size: 11.5px;
		font-weight: 700;
		color: var(--accent);
		text-decoration: none;
	}

	.quick-profile-link:hover {
		text-decoration: underline;
	}

	.turn-pill {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 5px 11px;
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 12.5px;
		font-weight: 800;
		white-space: nowrap;
		flex-shrink: 0;
	}

	.turn-pill.check {
		background: rgba(220, 38, 38, 0.12);
		border-color: rgba(220, 38, 38, 0.35);
		color: var(--danger);
	}

	.turn-pill.over {
		background: var(--accent-soft);
		border-color: var(--accent);
		color: var(--accent);
	}

	.turn-dot {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: #ffffff;
		border: 1.5px solid rgba(15, 23, 42, 0.4);
		flex-shrink: 0;
	}

	.turn-dot.dark-side {
		background: #1e293b;
		border-color: #0f172a;
	}

	.turn-dot.red-side {
		background: #dc2626;
		border-color: #991b1b;
	}

	/* ---------- Board + Eval Bar Row ---------- */
	.stage-row {
		flex: 1;
		min-height: 0;
		min-width: 0;
		width: 100%;
		max-width: 720px;
		display: flex;
		align-items: stretch;
		justify-content: center;
		gap: 8px;
	}

	.evalbar {
		position: relative;
		width: 26px;
		border-radius: 8px;
		background: #2b2d31;
		border: 1px solid var(--border-strong);
		overflow: hidden;
		flex-shrink: 0;
		box-shadow: var(--shadow);
	}

	.eval-fill {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		background: #f5f3ee;
		transition: height 280ms ease;
	}

	.eval-fill.red {
		background: #d9463e;
	}

	.eval-num {
		position: absolute;
		left: 0;
		right: 0;
		text-align: center;
		font-size: 9.5px;
		font-weight: 800;
		letter-spacing: -0.03em;
		line-height: 1;
		pointer-events: none;
		padding: 4px 1px;
	}

	.eval-num.bottom {
		bottom: 2px;
		color: #1c1917;
	}

	.eval-num.top {
		top: 2px;
		color: #f8fafc;
	}

	.board-wrap {
		flex: 1;
		min-width: 0;
		min-height: 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	@media (min-width: 900px) {
		.board-wrap {
			flex: 0 1 auto;
			height: 100%;
			aspect-ratio: 1 / 1;
			max-width: calc(100% - 34px);
		}
		.board-wrap.xq {
			aspect-ratio: 9.35 / 10.35;
		}
	}

	/* ---------- Right Control Panel ---------- */
	.play-panel {
		display: flex;
		flex-direction: column;
		gap: 10px;
		min-height: 0;
		height: 100%;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 18px;
		padding: 12px;
		box-shadow: var(--shadow);
		overflow: hidden;
	}

	.panel-section {
		display: flex;
		flex-direction: column;
		gap: 8px;
		flex-shrink: 0;
	}

	.opp-picker-btn {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 8px 10px;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		text-align: left;
		transition:
			background 120ms ease,
			border-color 120ms ease;
	}

	.opp-picker-btn:hover {
		background: var(--surface-hover);
		border-color: var(--accent);
	}

	.opp-picker-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}

	.opp-picker-label {
		font-size: 11px;
		font-weight: 700;
		color: var(--muted);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}

	.opp-picker-val {
		font-size: 13.5px;
		font-weight: 800;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.coach-btns {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}

	.coach-btn {
		min-height: 35px;
		font-size: 13px;
	}

	.coach-tip {
		padding: 7px 10px;
		border-radius: 10px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 12px;
		font-weight: 600;
		color: var(--muted);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.xq-guide {
		border-radius: 10px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		padding: 6px 10px;
		font-size: 12px;
		flex-shrink: 0;
	}

	.xq-guide summary {
		display: flex;
		align-items: center;
		gap: 6px;
		font-weight: 700;
		cursor: pointer;
		list-style: none;
	}

	.xq-guide summary::-webkit-details-marker {
		display: none;
	}

	.xq-guide :global(.guide-chev) {
		margin-left: auto;
	}

	.legend-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 4px 8px;
		margin-top: 6px;
		color: var(--muted);
		font-weight: 600;
	}

	/* ---------- Move History ---------- */
	.moves-card {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		border-radius: 12px;
		border: 1px solid var(--border);
		background: var(--bg);
		overflow: hidden;
	}

	.moves-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 7px 11px;
		font-size: 11.5px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		border-bottom: 1px solid var(--border);
		background: var(--surface-2);
		flex-shrink: 0;
	}

	.history-table {
		list-style: none;
		margin: 0;
		padding: 4px 0;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		font-variant-numeric: tabular-nums;
	}

	.empty-moves {
		padding: 18px 12px;
		text-align: center;
		color: var(--muted);
		font-size: 13px;
		font-weight: 600;
	}

	.move-row {
		display: grid;
		grid-template-columns: 36px 1fr 1fr;
		align-items: center;
		padding: 4px 10px;
		font-size: 13px;
		font-weight: 700;
	}

	.move-row:nth-child(even) {
		background: var(--surface-2);
	}

	.move-num {
		color: var(--muted);
		font-size: 12px;
		font-weight: 600;
	}

	.move-cell {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}

	.q-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		flex-shrink: 0;
	}

	/* ---------- Action Footer ---------- */
	.action-footer {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 8px;
		flex-shrink: 0;
	}

	.action-footer .btn {
		padding: 0 8px;
		min-height: 38px;
		font-size: 13px;
	}

	/* ---------- Post-Game Summary ---------- */
	.summary-overlay {
		position: absolute;
		right: 22px;
		bottom: 22px;
		width: min(360px, calc(100% - 32px));
		z-index: 25;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 14px 16px;
		box-shadow: var(--shadow-lg);
		border-color: var(--accent);
	}

	.summary-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.summary-title {
		display: flex;
		align-items: center;
		gap: 8px;
		color: var(--accent);
		font-size: 15px;
	}

	.summary-close {
		min-height: 30px;
		width: 30px;
		padding: 0;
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
		border-radius: 999px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 11.5px;
		font-weight: 800;
	}

	.q-pill-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--c);
	}

	.summary-graph {
		height: 68px;
	}

	.summary-actions {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
	}

	/* ---------- Promotion Modal ---------- */
	.promo-modal {
		max-width: 360px;
		padding: 20px;
		text-align: center;
	}

	.promo-modal h2 {
		margin: 0 0 14px;
		font-size: 18px;
		font-weight: 800;
	}

	.promo-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 10px;
	}

	.promo-btn {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		padding: 14px;
		border-radius: 14px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		font-weight: 800;
	}

	.promo-btn:hover {
		border-color: var(--accent);
		background: var(--accent-soft);
	}

	.promo-icon {
		font-size: 32px;
		line-height: 1;
	}

	/* ---------- Portrait / Tablet / Phone Responsive ---------- */
	@media (max-width: 899px) {
		.play-layout {
			grid-template-columns: 1fr;
			grid-template-rows: minmax(0, 1fr) auto;
			padding: 8px 10px;
			gap: 8px;
		}
		.play-center {
			gap: 6px;
		}
		.player-strip {
			padding: 5px 8px;
			min-height: 42px;
		}
		.play-panel {
			height: auto;
			padding: 8px 10px;
			gap: 6px;
			border-radius: 14px;
		}
		.moves-card,
		.side-switch,
		.xq-guide {
			display: none;
		}
		.opp-picker-btn {
			padding: 6px 8px;
		}
		.coach-tip {
			display: none;
		}
		.summary-overlay {
			left: 10px;
			right: 10px;
			bottom: 10px;
			width: auto;
		}
	}

	@media (max-width: 480px) {
		.evalbar {
			width: 20px;
		}
		.eval-num {
			font-size: 8px;
		}
		.mini-stars {
			display: none;
		}
		.strip-change span {
			display: none;
		}
		.turn-pill {
			padding: 4px 8px;
			font-size: 11.5px;
		}
		.action-footer .btn {
			min-height: 34px;
			font-size: 12px;
		}
	}
</style>
