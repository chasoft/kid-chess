<script lang="ts">
	import { moveKey, scrollMoveIntoView } from '#lib/move-navigation.js';
	import { page } from '$app/state';
	import {
		config,
		keepParams,
		setConfig,
		setGame,
		focusMode,
		setFocusMode
	} from '#lib/url-config.svelte.js';
	import { readParam, type Config } from '#lib/url-config.js';
	$effect(() => {
		if (!page.url.searchParams.has('game') && !GameChooser)
			void loadChooser().then((m) => (GameChooser = m.default));
	});
	const loadChooser = () => import('#lib/components/GameChooser.svelte');
	let GameChooser = $state.raw<Awaited<ReturnType<typeof loadChooser>>['default'] | null>(null);
	import { onMount, untrack } from 'svelte';

	let { active = true }: { active?: boolean } = $props();
	import { playHeader } from '#lib/play-header.svelte.js';
	import { SvelteMap } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import { app } from '#lib/app.svelte.js';
	import { t, tParts, tDynamic, type MessageKey } from '#lib/i18n/index.svelte.js';
	import Board from '#lib/board/Board.svelte';
	import {
		clearNotes,
		removeNote,
		emptyNotes,
		hasNotes,
		mainKey,
		pruneNotes,
		readNoteBook,
		storeNotes,
		toggleNote,
		undoNote,
		variationKey,
		type Mark,
		type Note,
		type NoteState
	} from '#lib/annotate/model.js';
	import { loadAnnotateTools, noteTool } from '#lib/annotate/session.svelte.js';
	import {
		capturedChessPieceKey,
		capturedChessPieceUrl,
		capturedMaterialSum,
		capturedXiangqiGlyph,
		sortCaptured
	} from '#lib/board/captured.svelte.js';
	import type { BoardState } from '#lib/board/renderer.js';
	import { db, type OngoingGame } from '#lib/db.js';
	import { loadOngoing, ongoingKey, deleteOngoing, saveOngoing } from '#lib/ongoing.js';
	import { createGame, gameSetupOf } from '#lib/game/index.js';
	import { CheckersGame, checkersDarkFirst, parseCheckersFen } from '#lib/game/checkers.js';
	import { gomokuLabel } from '#lib/game/gomoku.js';
	import { GoGame, goLabel, GO_PASS, GO_RESIGN } from '#lib/game/go.js';
	import { OthelloGame, OTHELLO_PASS, othelloFromFen } from '#lib/game/othello.js';
	import { ShogiGame } from '#lib/game/shogi.js';
	import { BACKGAMMON_PASS, BackgammonGame } from '#lib/game/backgammon.js';
	import ShogiHand from './ShogiHand.svelte';
	import BackgammonBoard from './BackgammonBoard.svelte';
	import { saveDefaultGame } from '#lib/default-game.js';
	import type { GoScore } from '#lib/game/go.js';
	import type { KatagoEngine } from '#lib/engine/katago.js';
	import GamePicker from '#lib/components/GamePicker.svelte';
	import type {
		BanRule,
		BannedMove,
		GameAdapter,
		MoveOption,
		PlayedMove,
		Side
	} from '#lib/game/types.js';
	import DrawWatchChip from '#lib/components/DrawWatchChip.svelte';
	import { COUNTDOWN_FROM, type DrawNotice } from '#lib/draw-notice.js';
	import {
		addVariationMove,
		formatPvFromMoves,
		removeVariationBranch,
		replayToPly,
		type VariationBranch
	} from '#lib/game/variations.js';
	import { judgeMove, type Judgement } from '#lib/engine/coach.js';
	import { type EngineStatus } from '#lib/engine/status.js';
	import { engineManager } from '#lib/engine/manager.svelte.js';
	import BotAvatar from '#lib/components/BotAvatar.svelte';
	import EvalBadge from '#lib/components/EvalBadge.svelte';
	import { scoreForSide } from '#lib/eval-bar.js';
	import EngineStatusBar from '#lib/components/EngineStatusBar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MoveText from '#lib/components/MoveText.svelte';
	import { numberedMove, type MoveData, type TextPart } from '#lib/move-text.js';
	import StylePopover from '#lib/components/StylePopover.svelte';
	import ResultDialog from '#lib/components/ResultDialog.svelte';
	import NewGameDialog from '#lib/components/NewGameDialog.svelte';
	import { celebrate } from '#lib/celebration.js';
	import { trapDialog } from '#lib/dialog.js';
	import {
		QUALITY_INFO,
		averageAccuracy,
		bucketQuality,
		countQualities,
		emptyCounts,
		type EvalPoint
	} from '#lib/analytics/analytics.js';
	import { GAME_TYPES, type Game, type GameType, GUEST_ID } from '#lib/types.js';
	import { getLevel } from '#lib/engine/levels.js';
	import {
		HUMAN_MULTI_PV,
		START_MEMORY,
		pickHumanMove,
		type HumanMemory,
		type Mood
	} from '#lib/engine/human.js';
	import { hangingPieces } from '#lib/engine/threats.js';
	import { i18n } from '#lib/i18n/index.svelte.js';
	import { moveEvents } from '#lib/talk/events.js';
	import { START_TALK, speak, type TalkMemory } from '#lib/talk/picker.js';
	import type { TalkEvent } from '#lib/talk/lines.js';
	import {
		coachHintOptions,
		evalShare,
		formatScore,
		multiPvOptions,
		toFirstPov,
		type Analysis,
		type EngineInfo,
		type EngineLine,
		type Score
	} from '#lib/engine/types.js';
	import { playSound, unlockAudio } from '#lib/sound.js';

	// Heavy panels load on demand and are preloaded when the browser is idle.
	const loadReplay = () => import('#lib/components/Replay.svelte');
	const loadOpponentModal = () => import('#lib/components/OpponentModal.svelte');
	const loadInspector = () => import('#lib/components/VariantInspector.svelte');
	let Replay = $state.raw<Awaited<ReturnType<typeof loadReplay>>['default'] | null>(null);
	let OpponentModal = $state.raw<Awaited<ReturnType<typeof loadOpponentModal>>['default'] | null>(
		null
	);
	let VariantInspector = $state.raw<Awaited<ReturnType<typeof loadInspector>>['default'] | null>(
		null
	);

	// While Play is hidden, other pages (the Library) may change the `game` param; keep showing
	// the game Play had until it is visible again.
	let shownGame = $state<GameType | null>(null);
	$effect(() => {
		if (active) shownGame = config.game;
	});
	const gameType = $derived(active || !shownGame ? config.game : shownGame);

	let game = $state.raw<GameAdapter>(createGame('chess'));
	let version = $state(0);
	// Side panels (history, captured pieces) catch up in the next task so the move paints first.
	let panelVersion = $state(0);
	let panelTimer: ReturnType<typeof setTimeout> | undefined;
	function syncPanelsSoon() {
		clearTimeout(panelTimer);
		panelTimer = setTimeout(() => (panelVersion = version), 0);
	}
	let selected = $state<string | null>(null);
	const flipped = $derived(config.flip);
	let pendingPromotion = $state<{ from: string; to: string } | null>(null);
	let savedId: string | null = null;
	let noteState = $state.raw<NoteState>(emptyNotes());
	let AnnotateTools = $state.raw<Awaited<ReturnType<typeof loadAnnotateTools>>['default'] | null>(
		null
	);
	const annotate = $derived(config.annotate);
	$effect(() => {
		if (annotate && !AnnotateTools)
			void loadAnnotateTools().then((m) => (AnnotateTools = m.default));
	});

	function noteArrow(from: string, to: string) {
		noteState = toggleNote(noteState, noteKey, { kind: 'arrow', from, to, color: noteTool.color });
		notesChanged();
	}
	function noteMark(square: string, mark: Mark) {
		noteState = toggleNote(noteState, noteKey, {
			kind: 'mark',
			square,
			mark,
			color: noteTool.color
		});
		notesChanged();
	}
	function noteRemove(note: Note, afterFirstTap: boolean) {
		noteState = removeNote(noteState, noteKey, note, afterFirstTap);
		notesChanged();
	}
	function noteUndo() {
		noteState = undoNote(noteState);
		notesChanged();
	}
	function noteClear() {
		noteState = clearNotes(noteState, noteKey);
		notesChanged();
	}
	/** Keep a finished game's saved record in step with its drawings. */
	function notesChanged() {
		if (savedId) void db.games.update(savedId, { notes: storeNotes(noteState.book) });
	}
	async function reloadNotes() {
		if (!savedId) return;
		const row = await db.games.get(savedId);
		if (!row || !finished) return;
		finished = row;
		noteState = { book: readNoteBook(row.notes) ?? {}, undo: [] };
	}
	function pruneNoteState() {
		noteState = pruneNotes(
			noteState,
			game.history().length,
			variations.map((v) => v.id)
		);
	}
	let startFen = '';
	// Saved game loaded for this profile and game type; the board waits for it.
	let loadedKey = $state<string | null>(null);
	let confirmNew = $state(false);
	let pendingStart: (() => void) | null = null;
	let boardSize = $state<{ width: number; height: number }>({ width: 0, height: 0 });

	let hintArrow = $state<{ from: string; to: string } | null>(null);
	let thinkingArrow = $state<{ from: string; to: string } | null>(null);
	const showThinkingArrow = $derived(config.think);
	$effect(() => {
		if (!showThinkingArrow) thinkingArrow = null;
	});

	type Mode = 'bot' | 'hotseat';
	const mode = $derived<Mode>(config.play === 'local' ? 'hotseat' : 'bot');
	const kidSide = $derived<Side>(config.side);
	const level = $derived(config.level);
	let opponentModalOpen = $state(false);
	let beatenLevels = $state<number[]>([]);

	let thinking = $state(false);
	let botMemory = $state<HumanMemory>({ ...START_MEMORY });
	const MOOD_ICON: Record<Mood, string> = { focused: '😎', careless: '😴', inspired: '🔥' };
	let bubble = $state<{ text: string; mood: Mood; event: TalkEvent } | null>(null);
	let talkMemory: TalkMemory = { ...START_TALK };
	let bubbleTimer: ReturnType<typeof setTimeout> | undefined;

	/** Greet once the engine status no longer covers the opponent bar. */
	async function greetWhenReady(mine: number) {
		const busy = () => {
			const p = engineStatus[game.gameType]?.phase;
			return p === 'download' || p === 'starting';
		};
		await new Promise((r) => setTimeout(r, 150));
		for (let i = 0; i < 600 && busy(); i++) await new Promise((r) => setTimeout(r, 100));
		if (mine !== epoch || game.history().length > 0) return;
		botTalk(['start']);
	}

	function hideBubble() {
		clearTimeout(bubbleTimer);
		bubble = null;
	}

	function kidAdvantage(): number {
		const c = game.captured();
		const botSide: Side = kidSide === 'w' ? 'b' : 'w';
		return (
			capturedMaterialSum(game.gameType, c[kidSide]) -
			capturedMaterialSum(game.gameType, c[botSide])
		);
	}

	/** Show the first allowed line among the events, most important first. */
	function botTalk(events: TalkEvent[]) {
		if (!config.talk || mode !== 'bot' || gomoku || events.length === 0) return;
		const ply = game.history().length;
		for (const event of events) {
			const said = speak(event, { level, locale: i18n.locale, ply, memory: talkMemory });
			if (!said) continue;
			talkMemory = said.memory;
			bubble = { text: said.text, mood: config.human ? botMemory.mood : 'focused', event };
			clearTimeout(bubbleTimer);
			bubbleTimer = setTimeout(() => (bubble = null), 3500);
			return;
		}
	}

	function botTalkAfterMove(played: PlayedMove, kidStrong = false) {
		const s = game.status();
		if (kidStrong && s.over) return;
		botTalk(
			kidStrong
				? ['kidStrong']
				: moveEvents({
						mover: played.side,
						kidSide,
						captured: !!played.captured,
						check: played.check,
						over: s.over,
						winner: s.winner,
						kidAdvantage: kidAdvantage(),
						kidStrong,
						botMood: config.human && played.side !== kidSide ? botMemory.mood : null
					})
		);
	}

	const moodLabel = $derived(
		botMemory.mood === 'careless'
			? t('play.moodCareless')
			: botMemory.mood === 'inspired'
				? t('play.moodInspired')
				: t('play.moodFocused')
	);
	let engineNote = $state(false);
	let engineStatus = $state<Partial<Record<GameType, EngineStatus>>>({});
	let evalScore = $state<Score | null>(null);
	const showThreats = $derived(config.threats);
	type HintTip =
		| { kind: 'thinking' }
		| { kind: 'failed' }
		| { kind: 'best'; move: MoveData; score: string; line: MoveData[] }
		| null;
	let hintTip = $state<HintTip>(null);
	const hintParts = $derived.by((): TextPart[] => {
		if (!hintTip) return [];
		if (hintTip.kind === 'thinking') return [{ text: t('play.coachThinking') }];
		if (hintTip.kind === 'failed') return [{ text: t('play.engineFailed') }];
		const parts: TextPart[] = [...tParts('play.best', { move: hintTip.move })];
		if (hintTip.score) parts.push({ text: hintTip.score });
		hintTip.line.forEach((move, i) => {
			parts.push({ text: i === 0 ? ' · ' : ' ' }, { move });
		});
		return parts;
	});
	let judgements = $state<(Judgement | null)[]>([]);
	/** Eval after each ply (index = ply, 0 = start), White/Red point of view. */
	let evals = $state<(EvalPoint | undefined)[]>([{ ply: 0, cp: 0 }]);
	let pending: Promise<unknown>[] = [];
	let finished = $state<Game | null>(null);
	let reviewing = $state(false);
	let summaryHidden = $state(false);
	let epoch = 0;

	// Past-move inspection, variations & separate-board VariantInspector state
	let viewPly = $state<number | null>(null);
	let variations = $state<VariationBranch[]>([]);
	let activeBranchId = $state<string | null>(null);
	let activeBranchStep = $state(0);
	let inspectorPly = $state<number | null>(null);
	let cachedMultiPv = $state<Record<number, EngineLine[]>>({});

	const engineFor = (type: GameType) => engineManager.engineFor(type);
	/** Cờ Úp: no coach review, eval bar or threat view yet; hints and the bot stay. */
	const jieqi = $derived(game.gameType === 'jieqi');
	const gomoku = $derived(game.gameType === 'gomoku');
	const checkers = $derived(game.gameType === 'checkers');
	const go = $derived(game.gameType === 'go');
	const othello = $derived(game.gameType === 'othello');
	const stones = $derived(gomoku || go || othello);
	const shogi = $derived(game.gameType === 'shogi');
	const shogiSides = $derived(shogi && config.hands === 'sides');
	const shogiBars = $derived(shogi && config.hands === 'bars');
	const backgammon = $derived(game.gameType === 'backgammon');
	const bgBoard = $derived.by(() => {
		void version;
		return displayGame instanceof BackgammonGame ? displayGame.boardState() : null;
	});
	const bgLegalMoves = $derived.by(() => {
		void version;
		return displayGame instanceof BackgammonGame ? displayGame.legalMoves() : [];
	});
	const bgPips = $derived.by(() => {
		void version;
		return displayGame instanceof BackgammonGame ? displayGame.pips() : { w: 0, b: 0 };
	});
	const bgCanUndo = $derived.by(() => {
		void version;
		return game instanceof BackgammonGame ? game.canUndoTurn() : true;
	});
	const shogiHands = $derived.by(() => {
		void version;
		const g = displayGame;
		return g instanceof ShogiGame ? { w: g.hand('w'), b: g.hand('b') } : { w: [], b: [] };
	});
	const othelloCounts = $derived.by(() => {
		void version;
		return displayGame instanceof OthelloGame ? displayGame.counts() : { black: 0, white: 0 };
	});
	const othelloPassed = $derived.by((): Side | null => {
		void version;
		return game instanceof OthelloGame && !game.status().over ? game.passedLast() : null;
	});
	/** Games whose first player `w` is drawn dark: Gomoku and Checkers. */
	const darkFirst = $derived(
		stones || shogi || (game instanceof CheckersGame && checkersDarkFirst(game.rules))
	);
	/** Cờ Úp, Cờ ca rô, Shogi and Backgammon: no coach review, eval bar or threat view. */
	const plain = $derived(jieqi || gomoku || shogi || backgammon);
	const showEvalBar = $derived(!plain && config.evalbar);
	/** With the bar hidden, each player strip carries the score instead. */
	const showEvalBadges = $derived(!plain && !config.evalbar);
	const xiangqiLike = $derived(game.gameType === 'xiangqi' || game.gameType === 'jieqi');

	/** Get the engine ready before it is needed. A failure shows in the engine status. */
	function warmEngine() {
		void engineFor(game.gameType).catch(() => undefined);
	}

	async function retryEngine() {
		await engineManager.restart(game.gameType).catch(() => undefined);
		void refreshEval();
		if (!thinking) void maybeBotMove();
	}

	$effect(() => {
		const sync = () => {
			for (const g of GAME_TYPES) {
				const st = engineManager.records[g].status;
				if (st) engineStatus[g] = st;
			}
		};
		sync();
		return engineManager.subscribe(sync);
	});

	const soundOn = $derived(config.sound);
	const currentBot = $derived(getLevel(level));

	$effect(() => {
		playHeader.active = active;
		playHeader.gameType = gameType;
		playHeader.chooseGame = (next) => void choose(next);
		return () => {
			playHeader.active = false;
			playHeader.actionsOpen = false;
		};
	});

	/** Focus the strip's button first, so closing the dialog returns focus to it. */
	function openFromStrip(event: MouseEvent) {
		const strip = event.currentTarget as HTMLElement;
		strip.querySelector<HTMLElement>('.strip-open')?.focus({ preventScroll: true });
		opponentModalOpen = true;
	}

	$effect(() => {
		if (reviewing && finished && !Replay) void loadReplay().then((m) => (Replay = m.default));
	});
	$effect(() => {
		if (opponentModalOpen && !OpponentModal)
			void loadOpponentModal().then((m) => (OpponentModal = m.default));
	});
	$effect(() => {
		if (inspectorPly !== null && !VariantInspector)
			void loadInspector().then((m) => (VariantInspector = m.default));
	});

	const desktopPointer = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

	function enterFocus() {
		void setFocusMode(true);
		if (desktopPointer() && document.fullscreenEnabled && !document.fullscreenElement) {
			document.documentElement.requestFullscreen().catch(() => {});
		}
	}

	let styleOpen = $state(false);
	let boardWrap: HTMLDivElement | undefined = $state();
	let pressTimer: ReturnType<typeof setTimeout> | undefined;
	let pressStart: { x: number; y: number; id: number } | null = null;
	let suppressTap = false;

	function onBoardContextMenu(event: MouseEvent) {
		event.preventDefault();
		if (annotate) return;
		styleOpen = true;
	}

	function clearPress() {
		clearTimeout(pressTimer);
		pressTimer = undefined;
		pressStart = null;
	}

	$effect(() => {
		const wrap = boardWrap;
		if (!wrap) return;
		const down = (event: PointerEvent) => {
			suppressTap = false;
			if (event.pointerType === 'mouse' || annotate || styleOpen) return;
			if (event.button !== 0) return;
			pressStart = { x: event.clientX, y: event.clientY, id: event.pointerId };
			clearTimeout(pressTimer);
			pressTimer = setTimeout(() => {
				if (!pressStart || annotate) return;
				suppressTap = true;
				styleOpen = true;
			}, 500);
		};
		const move = (event: PointerEvent) => {
			if (!pressStart || event.pointerId !== pressStart.id) return;
			if (Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) > 8) clearPress();
		};
		const up = (event: PointerEvent) => {
			clearPress();
			if (!suppressTap) return;
			event.stopPropagation();
			event.preventDefault();
		};
		const click = (event: MouseEvent) => {
			if (!suppressTap) return;
			suppressTap = false;
			event.stopPropagation();
			event.preventDefault();
		};
		wrap.addEventListener('pointerdown', down);
		wrap.addEventListener('pointermove', move);
		wrap.addEventListener('pointerup', up, true);
		wrap.addEventListener('click', click, true);
		wrap.addEventListener('pointercancel', clearPress);
		return () => {
			clearPress();
			wrap.removeEventListener('pointerdown', down);
			wrap.removeEventListener('pointermove', move);
			wrap.removeEventListener('pointerup', up, true);
			wrap.removeEventListener('click', click, true);
			wrap.removeEventListener('pointercancel', clearPress);
		};
	});

	function leaveFocus() {
		void setFocusMode(false);
		if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
	}

	onMount(() => {
		// Esc leaves focus mode on desktop.
		const onKey = (e: KeyboardEvent) => {
			if (
				e.key === 'Escape' &&
				focusMode.on &&
				!document.querySelector('dialog[open]') &&
				!document.querySelector('[data-testid=style-popover]')
			)
				leaveFocus();
		};
		window.addEventListener('keydown', onKey);
		const preload = () => {
			void loadReplay().then((m) => (Replay = m.default));
			void loadOpponentModal().then((m) => (OpponentModal = m.default));
			void loadInspector().then((m) => (VariantInspector = m.default));
			// Create the audio context while idle so the first tap does not pay for it.
			unlockAudio();
		};
		const idle =
			typeof requestIdleCallback === 'function'
				? requestIdleCallback(preload, { timeout: 3000 })
				: window.setTimeout(preload, 1500);
		const unlock = () => unlockAudio();
		window.addEventListener('pointerdown', unlock, { once: true });
		const flush = () => void flushOngoing();
		const onHide = () => {
			if (document.visibilityState === 'hidden') flush();
		};
		document.addEventListener('visibilitychange', onHide);
		window.addEventListener('pagehide', flush);
		return () => {
			flush();
			document.removeEventListener('visibilitychange', onHide);
			window.removeEventListener('pagehide', flush);
			window.removeEventListener('pointerdown', unlock);
			window.removeEventListener('keydown', onKey);
			if (typeof cancelIdleCallback === 'function') cancelIdleCallback(idle);
			else clearTimeout(idle);
		};
	});

	// Nothing starts behind the game select page: the player may want the other engine.
	const chosen = $derived(page.url.searchParams.has('game'));
	$effect(() => {
		if (!chosen) return;
		// The computer opens when the player has the second side.
		untrack(() => {
			if (game.gameType === config.game && !thinking) void maybeBotMove();
		});
		// Warm the engine once the board is up, including when the game is picked on the chooser.
		const warm =
			typeof requestIdleCallback === 'function'
				? requestIdleCallback(() => warmEngine(), { timeout: 3000 })
				: window.setTimeout(warmEngine, 1500);
		return () => {
			if (typeof cancelIdleCallback === 'function') cancelIdleCallback(warm);
			else clearTimeout(warm);
		};
	});

	// Go: changing size= in settings starts a new game of that size.
	$effect(() => {
		const size = config.size;
		if (!untrack(() => restored) || game.gameType !== 'go') return;
		if (game instanceof GoGame && game.size !== size) {
			game = createGame('go', undefined, size);
			startFen = game.fen();
			resetRound();
		}
	});

	// Checkers: changing rules= in settings starts a new game with those rules.
	$effect(() => {
		const rules = config.rules;
		if (!untrack(() => restored) || game.gameType !== 'checkers') return;
		if (game instanceof CheckersGame && game.rules !== rules) {
			game = createGame('checkers', undefined, rules);
			startFen = game.fen();
			resetRound();
		}
	});

	const profileId = $derived(app.guest ? GUEST_ID : (app.active?.id ?? ''));
	const slotKey = $derived(ongoingKey(profileId, gameType));
	const restored = $derived(loadedKey === slotKey);

	// Load the saved game of this profile and game type before the board shows.
	$effect(() => {
		const key = slotKey;
		const pid = profileId;
		const gt = gameType;
		if (loadedKey === key) return;
		void switchSlot(key, pid, gt);
	});

	async function switchSlot(key: string, pid: string, gt: GameType) {
		if (loadedKey !== null) {
			await flushOngoing();
			if (key !== slotKey) return;
		}
		const saved = await loadOngoing(pid, gt).catch(() => null);
		if (key !== slotKey) return;
		if (saved) {
			await applySavedSettings(saved);
			if (key !== slotKey) return;
		}
		// Checkers: a rules= param in the URL wins; otherwise the saved game's rules apply.
		const urlRules = readParam(page.url.searchParams, 'rules');
		const savedRules = saved ? parseCheckersFen(saved.startFen).rules : undefined;
		const dropSaved =
			gt === 'checkers' && !!saved && urlRules !== undefined && urlRules !== savedRules;
		const urlSize = readParam(page.url.searchParams, 'size');
		const savedSize = Number(saved?.setup) === 13 ? 13 : 9;
		const goDropSaved = gt === 'go' && !!saved && urlSize !== undefined && urlSize !== savedSize;
		if (gt === 'checkers' && (!saved || dropSaved)) {
			game = createGame('checkers', undefined, urlRules ?? '8');
		} else if (gt === 'go' && (!saved || goDropSaved)) {
			game = createGame('go', undefined, urlSize ?? 9);
		} else {
			game = createGame(gt, saved?.startFen, saved?.setup);
			for (const uci of saved?.moves ?? []) game.play(uci);
		}
		resetRound();
		if (saved) restoreOngoing(saved);
		noteState = { book: readNoteBook(saved?.notes) ?? {}, undo: [] };
		startFen = saved?.startFen ?? game.fen();
		loadedKey = key;
	}

	function restoreOngoing(saved: OngoingGame) {
		evals = saved.evals;
		judgements = saved.judgements;
		const last = [...saved.evals].reverse().find((e) => !!e);
		if (last)
			evalScore =
				last.mate !== undefined
					? { type: 'mate', value: last.mate }
					: { type: 'cp', value: last.cp };
		version++;
		syncPanelsSoon();
	}

	async function applySavedSettings(saved: OngoingGame) {
		// A setting written in the URL wins; otherwise the saved game's setting goes into the URL.
		const params = page.url.searchParams;
		const patch: Partial<Config> = {};
		if (readParam(params, 'play') === undefined)
			patch.play = saved.mode === 'local' ? 'local' : 'bot';
		if (readParam(params, 'level') === undefined) patch.level = saved.level;
		if (readParam(params, 'side') === undefined) {
			patch.side = saved.side;
			if (readParam(params, 'flip') === undefined && saved.mode === 'bot')
				patch.flip = saved.side === 'b';
		}
		if (saved.gameType === 'checkers' && readParam(params, 'rules') === undefined) {
			const { rules } = parseCheckersFen(saved.startFen);
			if (rules !== '8') patch.rules = rules;
		}
		if (
			saved.gameType === 'go' &&
			readParam(params, 'size') === undefined &&
			Number(saved.setup) === 13
		)
			patch.size = 13;
		if (Object.keys(patch).length) await setConfig(patch).catch(() => {});
	}

	// Save after every change, in a later task so the move paints first.
	let saveTimer: ReturnType<typeof setTimeout> | undefined;
	let saveDirty = false;
	$effect(() => {
		void version;
		void evals;
		void judgements;
		void mode;
		void level;
		void kidSide;
		void noteState;
		if (!untrack(() => restored)) return;
		saveDirty = true;
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => void flushOngoing(), 0);
	});

	async function flushOngoing() {
		clearTimeout(saveTimer);
		if (!saveDirty || loadedKey === null) return;
		saveDirty = false;
		const key = loadedKey;
		const gt = game.gameType;
		const pid = key.slice(0, key.lastIndexOf(':'));
		const moves = game.history().map((m) => m.uci);
		try {
			if (gt !== key.slice(key.lastIndexOf(':') + 1)) return;
			if ((!moves.length && !hasNotes(noteState.book)) || game.status().over)
				await deleteOngoing(key);
			else
				await saveOngoing({
					id: key,
					profileId: pid,
					gameType: gt,
					startFen,
					moves,
					evals: $state.snapshot(evals),
					judgements: $state.snapshot(judgements),
					mode: mode === 'bot' ? 'bot' : 'local',
					level,
					side: kidSide,
					updatedAt: new Date().toISOString(),
					notes: storeNotes(noteState.book),
					setup: gameSetupOf(game)
				});
		} catch {
			// Storage unavailable: the game stays in memory.
		}
	}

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
		void panelVersion;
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
		void panelVersion;
		return game.captured();
	});

	const activeBranch = $derived(
		activeBranchId ? (variations.find((b) => b.id === activeBranchId) ?? null) : null
	);
	const viewingHistory = $derived(viewPly !== null || activeBranch !== null);

	const noteKey = $derived(
		activeBranch
			? variationKey(activeBranch.id, activeBranchStep)
			: mainKey(viewPly ?? history.length)
	);
	const currentNotes = $derived(noteState.book[noteKey] ?? []);

	const displayGame = $derived.by(() => {
		void version;
		if (!viewingHistory) return game;
		return replayToPly(
			game.gameType,
			history,
			viewPly ?? history.length,
			activeBranch,
			activeBranchStep,
			gameSetupOf(game)
		);
	});

	const displayMoves = $derived.by(() => {
		void version;
		return [...displayGame.history()];
	});

	const displayStatus = $derived.by(() => {
		void version;
		return displayGame.status();
	});
	const displayTurn = $derived.by(() => {
		void version;
		return displayGame.turn();
	});

	const sideName = (side: Side) =>
		darkFirst
			? side === 'w'
				? t('side.black')
				: t('side.white')
			: xiangqiLike
				? side === 'w'
					? t('side.red')
					: t('side.black')
				: side === 'w'
					? t('side.white')
					: t('side.black');

	const REASONS: Record<string, MessageKey> = {
		checkmate: 'reason.checkmate',
		stalemate: 'reason.stalemate',
		repetition: 'reason.repetition',
		'fifty-move': 'reason.fiftyMove',
		insufficient: 'reason.insufficient',
		'perpetual-check': 'reason.perpetualCheck',
		'perpetual-chase': 'reason.perpetualChase',
		'sixty-move': 'reason.sixtyMove',
		'five-in-a-row': 'reason.fiveInARow',
		'board-full': 'reason.boardFull',
		'no-moves': 'reason.noMoves',
		'checkers-draw': 'reason.checkersDraw',
		'go-score': 'reason.goScore',
		discs: 'reason.discs',
		'entering-king': 'reason.enteringKing',
		'bear-off': 'reason.bearOff',
		resign: 'reason.resign'
	};

	const PIECE_KEYS: Record<string, MessageKey> = {
		p: 'piece.pawn',
		n: 'piece.knight',
		b: 'piece.bishop',
		r: 'piece.rook',
		q: 'piece.queen',
		k: 'piece.king'
	};
	const XQ_KEYS: Record<string, MessageKey> = {
		k: 'xq.general',
		a: 'xq.advisor',
		b: 'xq.elephant',
		n: 'xq.horse',
		r: 'xq.chariot',
		c: 'xq.cannon',
		p: 'xq.soldier'
	};
	function capturedLabel(victimSide: Side, role: string): string {
		if (checkers) {
			return t('captured.label', {
				side: sideName(victimSide),
				piece: t(role === 'king' ? 'checkers.king' : 'checkers.man')
			});
		}
		const xq = xiangqiLike;
		const side = xq ? (victimSide === 'w' ? t('side.red') : t('side.black')) : sideName(victimSide);
		const key = (xq ? XQ_KEYS : PIECE_KEYS)[role];
		return t('captured.label', { side, piece: key ? t(key) : role });
	}

	const banner = $derived.by(() => {
		if (!status.over) {
			const turnText = t('turn.side', { side: sideName(turn) });
			if (othelloPassed)
				return t('othello.passed', { side: sideName(othelloPassed) }) + ' · ' + turnText;
			return turnText + (status.check ? ' · ' + t('turn.check') : '');
		}
		const why = status.reason && REASONS[status.reason] ? t(REASONS[status.reason]) : '';
		if (status.winner === 'draw' || status.winner === null)
			return why ? t('result.draw') + ' · ' + why : t('result.draw');
		const wins = t('result.wins', { side: sideName(status.winner) });
		return why ? wins + ' · ' + why : wins;
	});

	const topSide = $derived<Side>(flipped ? 'w' : 'b');
	const bottomSide = $derived<Side>(flipped ? 'b' : 'w');
	function buildCapturedItems(side: Side) {
		const victimSide: Side = side === 'w' ? 'b' : 'w';
		const roles = sortCaptured(game.gameType, captured[side]);
		return roles.map((role, i) => ({
			role,
			victimSide,
			stacked: i > 0 && roles[i - 1] === role,
			label: capturedLabel(victimSide, role),
			pieceKey: capturedChessPieceKey(victimSide, role),
			url: capturedChessPieceUrl(config.pieces, victimSide, role),
			glyph: capturedXiangqiGlyph(victimSide, role)
		}));
	}

	const topCaptured = $derived(buildCapturedItems(topSide));
	const bottomCaptured = $derived(buildCapturedItems(bottomSide));

	const topMatLead = $derived.by(() => {
		const diff =
			capturedMaterialSum(game.gameType, captured[topSide]) -
			capturedMaterialSum(game.gameType, captured[bottomSide]);
		return diff >= 1 ? Math.round(diff) : 0;
	});
	const bottomMatLead = $derived.by(() => {
		const diff =
			capturedMaterialSum(game.gameType, captured[bottomSide]) -
			capturedMaterialSum(game.gameType, captured[topSide]);
		return diff >= 1 ? Math.round(diff) : 0;
	});

	const banned = $derived.by((): BannedMove[] => {
		void version;
		return displayGame.bannedMoves?.() ?? [];
	});
	const drawNotice = $derived.by((): DrawNotice | null => {
		void version;
		if (displayStatus.over) return null;
		// The computer's own bans are not the player's business.
		const computer = !viewingHistory && mode === 'bot' && turn !== kidSide;
		const rule = computer ? undefined : banned[0]?.rule;
		if (rule) return banNotice(rule);
		const watch = displayGame.drawWatch?.();
		if (!watch) return null;
		if (watch.repeats === 2)
			return watch.forcing
				? { key: 'forcing', level: 'warn', chip: 'draw.chip.forcing', n: 2, text: 'draw.forcing' }
				: { key: 'repeat', level: 'warn', chip: 'draw.chip.repeat', n: 2, text: 'draw.repeat' };
		if (watch.pliesLeft === null) return null;
		const n = Math.ceil(watch.pliesLeft / 2);
		if (n > COUNTDOWN_FROM) return null;
		return {
			// A new notice pops up as the count passes 10 and 5.
			key: 'left' + (n > 10 ? 'far' : n > 5 ? 'near' : 'last'),
			level: n <= 5 ? 'warn' : 'info',
			chip: 'draw.chip.left',
			n,
			text: countdownText(displayGame)
		};
	});

	function banNotice(rule: BanRule): DrawNotice {
		const kind = rule === 'perpetual-check' ? 'check' : rule === 'perpetual-chase' ? 'chase' : 'ko';
		return {
			key: 'ban-' + kind,
			level: 'ban',
			chip: `draw.chip.${kind}`,
			n: 0,
			text: `draw.ban.${kind}`
		};
	}

	function countdownText(g: GameAdapter): MessageKey {
		if (g.gameType === 'chess') return 'draw.left.pawn';
		if (g.gameType === 'xiangqi') return 'draw.left.soldier';
		if (g.gameType === 'jieqi') return 'draw.left.capture';
		return g instanceof CheckersGame && g.rules === '10' ? 'draw.left.limit' : 'draw.left.man';
	}

	/** The forbidden move from → to, if there is one; tells the player why. */
	function refuseBanned(from: string, to: string): boolean {
		const move = banned.find((m) => m.from === from && m.to === to);
		if (!move) return false;
		showDrawToast(banNotice(move.rule));
		return true;
	}

	let drawToast = $state<DrawNotice | null>(null);
	let drawToastTimer: ReturnType<typeof setTimeout> | undefined;
	function showDrawToast(notice: DrawNotice) {
		clearTimeout(drawToastTimer);
		drawToast = notice;
		drawToastTimer = setTimeout(() => (drawToast = null), 4500);
	}
	function hideDrawToast() {
		clearTimeout(drawToastTimer);
		drawToast = null;
	}
	const drawNoticeKey = $derived(drawNotice?.key);
	$effect(() => {
		const key = drawNoticeKey;
		untrack(() => {
			if (key && drawNotice) showDrawToast(drawNotice);
			else hideDrawToast();
		});
	});
	$effect(() => hideDrawToast);

	const targets = $derived.by(() => {
		void version;
		if (!selected) return [];
		const seen = new SvelteMap<string, boolean>();
		for (const m of displayGame.legalMovesFrom(selected)) seen.set(m.to, m.capture);
		return [...seen].map(([to, capture]) => ({ to, capture }));
	});

	const boardState = $derived.by((): BoardState => {
		void version;
		const g = displayGame;
		const st = displayStatus;
		return {
			gameType: g.gameType,
			files: g.files,
			ranks: g.ranks,
			intersections: g.intersections,
			pieces: g.pieces(),
			selected,
			targets:
				g instanceof OthelloGame &&
				!viewingHistory &&
				!st.over &&
				!(mode === 'bot' && g.turn() !== kidSide)
					? g.mustPass()
						? []
						: g.legalMoves().map((m) => ({ to: m.to, capture: false }))
					: targets,
			// Stone games mark every forbidden point; piece games those of the picked piece.
			banned: banned.filter((m) => stones || m.from === selected).map((m) => m.to),
			mustCapture: g instanceof CheckersGame ? g.mustCapture() : [],
			atari: g instanceof GoGame && !g.status().over ? g.atari() : [],
			territory: g instanceof GoGame && g.score ? g.score.marks : [],
			setup: g instanceof CheckersGame ? g.rules : undefined,
			victims: g instanceof CheckersGame && selected ? g.captureVictims(selected) : [],
			lastMove: g.lastMove(),
			playerSide: mode === 'bot' ? kidSide : undefined,
			checkedKing: g.checkedKing(),
			flipped,
			hintArrow,
			thinkingArrow: showThinkingArrow ? thinkingArrow : null,
			threats: showThreats && !plain ? hangingPieces(g.gameType, g.fen(), threatSide) : [],
			winLine: g.winningLine?.() ?? [],
			liveStones:
				stones && !viewingHistory
					? {
							preview:
								active && !annotate && !st.over && !pendingPromotion && !botTurn && !thinking
									? g.turn()
									: null
						}
					: undefined,
			ply: g.history().length,
			over: !viewingHistory && st.over && st.reason === 'checkmate'
		};
	});

	function makeThinkingHandler(mine: number): (info: EngineInfo) => void {
		let lastAt = 0;
		return (info) => {
			if (!showThinkingArrow || !active || mine !== epoch || info.multipv !== 1) return;
			const m = info.pv[0];
			if (!m || m.length < 4) return;
			const now = performance.now();
			if (now - lastAt < 75 && thinkingArrow) return;
			lastAt = now;
			thinkingArrow = { from: m.slice(0, 2), to: m.slice(2, 4) };
		};
	}

	function jumpToPly(ply: number) {
		const clamped = Math.max(0, Math.min(history.length, ply));
		selected = null;
		pendingPromotion = null;
		hintArrow = null;
		hintTip = null;
		activeBranchId = null;
		activeBranchStep = 0;
		viewPly = clamped === history.length ? null : clamped;
	}

	function selectVariationStep(branchId: string, step: number) {
		const branch = variations.find((b) => b.id === branchId);
		if (!branch) return;
		selected = null;
		pendingPromotion = null;
		hintArrow = null;
		hintTip = null;
		viewPly = branch.parentPly;
		activeBranchId = branch.id;
		activeBranchStep = Math.max(1, Math.min(branch.moves.length, step));
	}

	function backToLive() {
		selected = null;
		pendingPromotion = null;
		hintArrow = null;
		hintTip = null;
		viewPly = null;
		activeBranchId = null;
		activeBranchStep = 0;
	}

	function stepPrev() {
		if (activeBranch) {
			if (activeBranchStep > 1) {
				activeBranchStep--;
			} else {
				const p = activeBranch.parentPly;
				activeBranchId = null;
				activeBranchStep = 0;
				viewPly = p;
			}
			selected = null;
			hintArrow = null;
			return;
		}
		const cur = viewPly ?? history.length;
		if (cur > 0) jumpToPly(cur - 1);
	}

	function stepNext() {
		if (activeBranch) {
			if (activeBranchStep < activeBranch.moves.length) {
				activeBranchStep++;
				selected = null;
				hintArrow = null;
			}
			return;
		}
		if (viewPly === null) return;
		jumpToPly(viewPly + 1);
	}

	function dismissVariation(id: string) {
		if (activeBranchId === id) {
			activeBranchId = null;
			activeBranchStep = 0;
		}
		variations = removeVariationBranch(variations, id);
		pruneNoteState();
	}

	function tryMove(from: string, to: string): boolean {
		if (viewingHistory) {
			if (displayStatus.over) return false;
			const options = displayGame.legalMovesFrom(from).filter((m) => m.to === to);
			if (!options.length) return false;
			if (options.length > 1 && options.some((m) => m.promotion)) {
				pendingPromotion = { from, to };
				return true;
			}
			commitVariation(options[0].uci);
			return true;
		}
		if (status.over) return false;
		const options = game.legalMovesFrom(from).filter((m) => m.to === to);
		if (!options.length) return false;
		if (options.length > 1 && options.some((m) => m.promotion)) {
			pendingPromotion = { from, to };
			return true;
		}
		commit(options[0].uci);
		return true;
	}

	function commitVariation(uci: string) {
		const parentPly = activeBranch ? activeBranch.parentPly : (viewPly ?? history.length);
		const clone = replayToPly(
			game.gameType,
			history,
			parentPly,
			activeBranch,
			activeBranch ? activeBranchStep : 0,
			gameSetupOf(game)
		);
		const played = clone.play(uci);
		if (!played) return;
		selected = null;
		pendingPromotion = null;
		hintArrow = null;
		hintTip = null;
		const res = addVariationMove(variations, parentPly, activeBranchId, activeBranchStep, played);
		variations = res.branches;
		activeBranchId = res.activeBranchId;
		activeBranchStep = res.branchStep;
		viewPly = parentPly;
		playSound(played.captured ? 'capture' : 'move', soundOn);
	}

	function commit(uci: string) {
		const beforeFen = game.fen();
		const mover = game.turn();
		const played = game.play(uci);
		if (!played) return;
		selected = null;
		pendingPromotion = null;
		hintArrow = null;
		hintTip = null;
		version++;
		syncPanelsSoon();
		announce(played);
		const kidMove = mode === 'bot' && mover === kidSide;
		if (mode === 'bot') botTalkAfterMove(played);
		if ((mode === 'hotseat' || kidMove) && uci !== OTHELLO_PASS)
			void reviewMove(beforeFen, played, mover);
		else void refreshEval();
		void saveIfOver();
		void maybeBotMove();
	}

	const threatSide = $derived.by((): Side => {
		void version;
		if (viewingHistory) return displayGame.turn();
		return mode === 'bot' ? kidSide : turn;
	});

	const botTurn = $derived(!viewingHistory && mode === 'bot' && !status.over && turn !== kidSide);

	function resetRound() {
		goScore = null;
		scoreShown = false;
		epoch++;
		selected = null;
		pendingPromotion = null;
		savedId = null;
		hintArrow = null;
		thinkingArrow = null;
		hintTip = null;
		judgements = [];
		botMemory = { ...START_MEMORY };
		talkMemory = { ...START_TALK };
		hideBubble();
		queueMicrotask(() => void greetWhenReady(epoch));
		evals = [{ ply: 0, cp: 0 }];
		pending = [];
		finished = null;
		reviewing = false;
		summaryHidden = false;
		evalScore = null;
		thinking = false;
		engineNote = false;
		viewPly = null;
		variations = [];
		noteState = emptyNotes();
		activeBranchId = null;
		activeBranchStep = 0;
		inspectorPly = null;
		cachedMultiPv = {};
		version++;
		syncPanelsSoon();
		warmEngine();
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

	function trackPending(p: Promise<unknown>) {
		const tracked = p.finally(() => {
			pending = pending.filter((x) => x !== tracked);
		});
		pending.push(tracked);
	}

	function refreshEval() {
		if (plain) return;
		trackPending(runRefreshEval());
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
			if (mine === epoch) engineNote = true;
		}
	}

	function reviewMove(beforeFen: string, played: PlayedMove, mover: Side) {
		if (plain) return;
		trackPending(runReviewMove(beforeFen, played, mover));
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
				// Reversi: when the opponent must pass, evaluate after the pass from the same mover's turn.
				let evalFen = afterFen;
				let sameTurn = false;
				if (game.gameType === 'othello') {
					const afterGame = othelloFromFen(afterFen);
					if (afterGame.mustPass() && afterGame.play(OTHELLO_PASS)) {
						evalFen = afterGame.fen();
						sameTurn = true;
					}
				}
				const after = await engine.analyze(evalFen, 10);
				afterMover = after.score
					? { type: after.score.type, value: sameTurn ? after.score.value : -after.score.value }
					: null;
				if (mine === epoch && game.fen() === afterFen && after.score) {
					evalScore = toFirstPov(after.score, sameTurn ? mover : game.turn());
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
			if (
				mover === kidSide &&
				(j.quality === 'brilliant' || j.quality === 'great') &&
				ply === game.history().length - 1 &&
				!played.captured
			) {
				botTalkAfterMove(played, true);
			}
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
			if (mine === epoch) engineNote = true;
		}
	}

	/** Reversi: the shortest time before the computer places its disc. */
	const OTHELLO_REPLY_MS = 1000;

	async function maybeBotMove() {
		if (mode !== 'bot' || game.status().over || game.turn() === kidSide || forcedPass()) return;
		const mine = epoch;
		const fen = game.fen();
		thinking = true;
		thinkingArrow = null;
		engineNote = false;
		const startedAt = performance.now();
		try {
			const engine = await engineFor(game.gameType);
			const preset = getLevel(level);
			let uci: string | null;
			let legal: MoveOption[];
			// Rapfi has no MultiPV here, and full-strength analysis would ignore the level, so Gomoku uses its level limits.
			if (config.human && !stones) {
				// Full-strength MultiPV at the level's depth/time, then a human-like pick among the candidates.
				const a = await engine.analyzeStrong(fen, {
					depth: preset.depth,
					movetimeMs: preset.movetimeMs,
					multiPV: HUMAN_MULTI_PV,
					onInfo: makeThinkingHandler(mine)
				});
				if (mine !== epoch || game.fen() !== fen) return;
				legal = game.legalMoves();
				const candidates = a.lines
					.filter((l) => legal.some((m) => m.uci === l.move))
					.map((l) => ({ move: l.move, score: l.score }));
				if (candidates.length === 0 && a.bestMove) {
					candidates.push({ move: a.bestMove, score: a.score });
				}
				const prev = game.history().at(-1);
				const pick = pickHumanMove(candidates, {
					level,
					memory: botMemory,
					lastMove: prev ? { to: prev.to, captured: !!prev.captured } : null,
					legal
				});
				uci = pick?.move ?? a.bestMove;
				if (pick) botMemory = pick.memory;
			} else {
				await engine.setDifficulty(level);
				uci = await engine.bestMove(fen, preset.movetimeMs, makeThinkingHandler(mine));
			}
			if (mine !== epoch || game.fen() !== fen) return;
			legal ??= game.legalMoves();
			// The engine sees only the position, so it may want a move the repetition rule forbids.
			if (game.bannedMoves?.().some((m) => m.uci === uci)) {
				const a = await engine.analyzeStrong(fen, {
					depth: preset.depth,
					movetimeMs: preset.movetimeMs,
					multiPV: HUMAN_MULTI_PV
				});
				if (mine !== epoch || game.fen() !== fen) return;
				uci = a.lines.find((l) => legal.some((m) => m.uci === l.move))?.move ?? uci;
			}
			// A random Gomoku stone anywhere on the board is not a playful slip, so levels use search limits only.
			if (
				!config.human &&
				!stones &&
				preset.slipChance > 0 &&
				legal.length > 1 &&
				Math.random() < preset.slipChance
			) {
				const others = legal.filter((m) => m.uci !== uci);
				if (others.length) {
					uci = others[Math.floor(Math.random() * others.length)].uci;
				}
			}
			if (!uci || !legal.some((m) => m.uci === uci)) {
				uci =
					legal.find((m) => m.uci.slice(0, 4) === uci?.slice(0, 4))?.uci ?? legal[0]?.uci ?? null;
			}
			if (!uci) return;
			let minMs = 0;
			if (showThinkingArrow && uci.length >= 4) {
				thinkingArrow ??= { from: uci.slice(0, 2), to: uci.slice(2, 4) };
				minMs = 280;
			}
			// Edax replies at once, so its discs would flip while the player's still do.
			if (game.gameType === 'othello') minMs = OTHELLO_REPLY_MS;
			else if (game instanceof BackgammonGame) {
				const d = game.dice();
				const fullCount = d.roll[0] === d.roll[1] ? 4 : 2;
				const rollMs = config.bgdice === 'slow' ? 3375 : config.bgdice === 'fast' ? 1230 : 2175;
				// Let the 3D dice finish tumbling & landing before the bot moves its first checker.
				minMs = d.remaining.length === fullCount ? rollMs : 420;
			}
			const wait = minMs - (performance.now() - startedAt);
			if (wait > 0) {
				await new Promise((r) => setTimeout(r, wait));
				if (mine !== epoch || game.fen() !== fen) return;
			}
			const played = game.play(uci);
			if (!played) return;
			selected = null;
			thinkingArrow = null;
			version++;
			syncPanelsSoon();
			announce(played);
			botTalkAfterMove(played);
			void refreshEval();
			void saveIfOver();
		} catch {
			if (mine === epoch) engineNote = true;
		} finally {
			if (mine === epoch) {
				thinking = false;
				thinkingArrow = null;
				// Multi-step turns (Backgammon): continue playing the remaining dice for this turn.
				if (mode === 'bot' && !game.status().over && game.turn() !== kidSide && !forcedPass()) {
					queueMicrotask(() => void maybeBotMove());
				}
			}
		}
	}

	/** Reversi / Backgammon: the side to move can only pass. */
	const forcedPass = () =>
		(game instanceof OthelloGame && game.mustPass()) ||
		(game instanceof BackgammonGame &&
			!game.status().over &&
			game.legalMoves().length === 1 &&
			game.legalMoves()[0].uci === BACKGAMMON_PASS);

	// Reversi / Backgammon: pass for the side with no legal move, after a moment to see the board.
	$effect(() => {
		void version;
		if (!restored || !chosen || viewingHistory || !forcedPass()) return;
		const target = game;
		const timer = setTimeout(() => {
			if (game === target && forcedPass())
				commit(game instanceof BackgammonGame ? BACKGAMMON_PASS : OTHELLO_PASS);
		}, 900);
		return () => clearTimeout(timer);
	});

	async function showHint() {
		if (displayStatus.over || botTurn) return;
		const mine = epoch;
		const targetFen = displayGame.fen();
		const targetSide = displayGame.turn();
		const targetMoves = [...displayMoves];
		const targetType = displayGame.gameType;
		hintTip = { kind: 'thinking' };
		thinkingArrow = null;
		try {
			const engine = await engineFor(targetType);
			const opts = coachHintOptions(targetType);
			const forbidden = new Set(banned.map((m) => m.uci));
			let a = await engine.analyzeStrong(targetFen, {
				...opts,
				// Ask for spare lines so the hint can skip moves the repetition rule forbids.
				...(forbidden.size ? { multiPV: HUMAN_MULTI_PV } : {}),
				onInfo: makeThinkingHandler(mine)
			});
			if (a.bestMove && forbidden.has(a.bestMove)) {
				const line = a.lines.find((l) => !forbidden.has(l.move));
				a = { ...a, bestMove: line?.move ?? null, score: line?.score ?? null, pv: line?.pv ?? [] };
			}
			if (mine !== epoch || displayGame.fen() !== targetFen) return;
			if (!a.bestMove) {
				hintTip = null;
				return;
			}
			hintArrow =
				targetType === 'gomoku' || targetType === 'go' || targetType === 'othello'
					? { from: a.bestMove, to: a.bestMove }
					: targetType === 'backgammon' && a.bestMove.includes('-')
						? { from: a.bestMove.split('-')[0], to: a.bestMove.split('-')[1] }
						: { from: a.bestMove.slice(0, 2), to: a.bestMove.slice(2, 4) };
			// A drop: pick up the held piece and ring the square to put it on.
			if (targetType === 'shogi' && a.bestMove[1] === '*') {
				const to = a.bestMove.slice(2, 4);
				hintArrow = { from: to, to };
				selected = displayGame.legalMoves().find((m) => m.uci === a.bestMove)?.from ?? selected;
			}
			const pvSteps =
				targetType === 'gomoku' || targetType === 'go'
					? []
					: formatPvFromMoves(
							targetType,
							targetMoves,
							a.pv.length ? a.pv : [a.bestMove],
							4,
							gameSetupOf(game)
						);
			const first =
				targetType === 'go'
					? goLabel(a.bestMove, game.files)
					: targetType === 'gomoku'
						? gomokuLabel(a.bestMove)
						: (pvSteps[0]?.label ?? a.bestMove);
			const scoreStr = a.score ? ' (' + formatScore(toFirstPov(a.score, targetSide)) + ')' : '';
			const startPly = targetMoves.length + 1;
			const line = pvSteps
				.slice(1)
				.map((step, i) => numberedMove(step.label, startPly + i + 1, step.side));
			hintTip = {
				kind: 'best',
				move: numberedMove(first, startPly, targetSide, 'best'),
				score: scoreStr,
				line
			};
		} catch {
			hintTip = { kind: 'failed' };
		} finally {
			if (mine === epoch) thinkingArrow = null;
		}
	}

	async function analyzeForInspector(ply: number, fen: string): Promise<Analysis> {
		const engine = await engineFor(game.gameType);
		const opts = multiPvOptions(game.gameType);
		const a = await engine.analyzeStrong(fen, opts);
		if (a.lines.length > 0) {
			cachedMultiPv = { ...cachedMultiPv, [ply]: a.lines };
		}
		return a;
	}

	/** The URL updates asynchronously, and a new game reads it to decide who moves first. */
	async function startWith(patch: Partial<Config>) {
		await setConfig(patch);
		startNewGame();
	}

	function setMode(next: Mode) {
		if (mode === next) return;
		requestStart(() => {
			void startWith({ play: next === 'bot' ? 'bot' : 'local' });
		});
	}

	function setKidSide(side: Side) {
		if (kidSide === side) return;
		requestStart(() => {
			void startWith({ side, flip: side === 'b' });
		});
	}

	function applyOpponentChoice(cfg: { mode: Mode; level: number; side: Side }) {
		opponentModalOpen = false;
		const apply = () => {
			void startWith({
				play: cfg.mode === 'bot' ? 'bot' : 'local',
				level: cfg.level,
				side: cfg.side,
				flip: cfg.mode === 'bot' ? cfg.side === 'b' : false
			});
		};
		requestStart(apply);
	}

	function announce(played: PlayedMove) {
		const s = game.status();
		if (s.over) playSound(s.winner === 'draw' ? 'draw' : 'win', soundOn);
		else if (played.check) playSound('check', soundOn);
		else if (played.castle) playSound('castle', soundOn);
		else if (played.captured) playSound('capture', soundOn);
		else playSound('move', soundOn);
	}

	let liveText = $state('');
	let announcedPlies = 0;

	$effect(() => {
		const moves = history;
		const n = moves.length;
		if (n > announcedPlies) {
			const last = moves[n - 1];
			let text = t('board.moved', { side: sideName(last.side), move: last.label });
			if (last.check) text += '. ' + t('board.check');
			if (status.over) text += '. ' + banner;
			liveText = text;
		}
		announcedPlies = n;
	});

	function onTap(square: string) {
		if (displayStatus.over || pendingPromotion || botTurn || (!viewingHistory && thinking)) return;
		if (stones) {
			if (displayGame.pieceAt(square) || refuseBanned(square, square)) return;
			if (viewingHistory) commitVariation(square);
			else commit(square);
			return;
		}
		if (selected && selected !== square) {
			if (refuseBanned(selected, square)) return;
			const legal = displayGame.legalMovesFrom(selected).some((m) => m.to === square);
			if (legal) {
				tryMove(selected, square);
				return;
			}
		}
		if (backgammon) {
			if (displayGame.legalMovesFrom(square).length > 0) {
				selected = selected === square ? null : square;
				if (selected) playSound('select', soundOn);
			} else {
				selected = null;
			}
			return;
		}
		const piece = displayGame.pieceAt(square);
		if (piece && piece.side === displayGame.turn()) {
			selected = selected === square ? null : square;
			if (selected) playSound('select', soundOn);
		} else {
			selected = null;
		}
	}

	function onDrop(from: string, to: string) {
		if (stones) return;
		if (displayStatus.over || pendingPromotion || botTurn || (!viewingHistory && thinking)) return;
		const piece = displayGame.pieceAt(from);
		if (!piece || piece.side !== displayGame.turn()) return;
		if (from === to) {
			selected = from;
			return;
		}
		const moved = tryMove(from, to);
		if (!moved) {
			refuseBanned(from, to);
			selected = from;
		}
	}

	/** Shogi: pick up or put back a held piece, then tap a marked square to drop it. */
	function pickHand(from: string) {
		if (displayStatus.over || pendingPromotion || botTurn || (!viewingHistory && thinking)) return;
		selected = selected === from ? null : from;
		if (selected) playSound('select', soundOn);
	}

	function promote(role: string) {
		if (!pendingPromotion) return;
		const uci = pendingPromotion.from + pendingPromotion.to + role;
		if (viewingHistory) commitVariation(uci);
		else commit(uci);
	}

	async function undo() {
		if (pendingPromotion) {
			pendingPromotion = null;
			return;
		}
		if (viewingHistory) {
			backToLive();
			return;
		}
		epoch++;
		thinking = false;
		thinkingArrow = null;
		if (game instanceof BackgammonGame) {
			if (!game.canUndoTurn()) return;
			game.undo();
			selected = null;
			pendingPromotion = null;
			hintArrow = null;
			hintTip = null;
			version++;
			syncPanelsSoon();
			return;
		}
		if (mode === 'bot') {
			let undone = false;
			while (
				game.history().length &&
				(game.status().over || game.turn() !== kidSide || forcedPass() || !undone)
			) {
				if (!game.undo()) break;
				undone = true;
				if (game.turn() === kidSide && !game.status().over && !forcedPass()) break;
			}
			if (!undone) return;
		} else {
			if (!game.undo()) return;
			// Do not stop on a forced pass: it would be made again at once.
			while (forcedPass() && game.undo());
		}
		selected = null;
		hintArrow = null;
		hintTip = null;
		judgements = judgements.slice(0, game.history().length);
		evals = evals.slice(0, game.history().length + 1);
		variations = variations.filter((v) => v.parentPly <= game.history().length);
		pruneNoteState();
		finished = null;
		reviewing = false;
		summaryHidden = false;
		version++;
		syncPanelsSoon();
		void refreshEval();
		void maybeBotMove();
		if (savedId && !game.status().over) {
			await db.games.delete(savedId);
			savedId = null;
		}
	}

	function newGame() {
		requestStart(() => startNewGame());
	}

	function startNewGame() {
		game =
			game.gameType === 'checkers'
				? createGame('checkers', undefined, config.rules)
				: createGame(game.gameType);
		startFen = game.fen();
		resetRound();
	}

	/** Ask before throwing away a game in progress. */
	function requestStart(start: () => void) {
		if (game.history().length > 0 && !game.status().over) {
			pendingStart = start;
			confirmNew = true;
			return;
		}
		start();
	}

	function confirmStart() {
		confirmNew = false;
		const start = pendingStart;
		pendingStart = null;
		start?.();
	}

	async function choose(next: GameType) {
		if (!app.guest) saveDefaultGame(next, app.activeId);
		await setGame(next);
		await app.setPreferredGame(next);
	}

	function judgedPoints(): EvalPoint[] {
		const moves = game.history();
		return evals.filter(
			(e): e is EvalPoint =>
				!!e && !!e.quality && (mode !== 'bot' || moves[e.ply - 1]?.side === kidSide)
		);
	}

	let goScore = $state<GoScore | null>(null);
	let scoring = $state(false);
	let scoreShown = $state(false);

	/** Two passes end a Go game: ask KataGo who owns each point, then show the territory. */
	async function scoreGo() {
		if (!(game instanceof GoGame) || !game.awaitingScore() || scoring) return;
		const target = game;
		scoring = true;
		let ownership: number[];
		let scoreLead: number | null = null;
		try {
			const engine = (await engineFor('go')) as KatagoEngine;
			const scored = await engine.ownership(target.fen());
			ownership = scored.ownership;
			scoreLead = scored.scoreLead;
		} catch {
			ownership = [];
		}
		scoring = false;
		if (game !== target || !target.awaitingScore()) return;
		target.applyOwnership(ownership, scoreLead);
		goScore = target.score;
		scoreShown = true;
		version++;
	}

	let savingEpoch = -1;

	async function saveIfOver() {
		if (game instanceof GoGame && game.awaitingScore()) {
			await scoreGo();
			if (game.awaitingScore()) return;
		}
		const s = game.status();
		if (!s.over || finished || savingEpoch === epoch) return;
		const mine = epoch;
		savingEpoch = mine;
		const activeProfileId = app.active?.id ?? null;
		const view: Side = mode === 'bot' ? kidSide : 'w';
		const result =
			s.winner === 'draw' || s.winner === null ? 'draw' : s.winner === view ? 'win' : 'loss';
		const gameTypeSnap = game.gameType;
		const movesSnap = game
			.history()
			.map((m) => m.uci)
			.join(' ');
		const modeSnap = mode === 'bot' ? ('bot' as const) : ('local' as const);
		const levelSnap = mode === 'bot' ? level : null;
		const setupSnap = gameSetupOf(game);
		const stamp = new Date().toISOString();
		const id = crypto.randomUUID();

		const snapshotRecord = (): Game => {
			const judged = judgedPoints();
			return {
				id,
				profileId: activeProfileId ?? '',
				gameType: gameTypeSnap,
				result,
				moves: movesSnap,
				accuracy: averageAccuracy(judged),
				mode: modeSnap,
				botLevel: levelSnap,
				playerSide: view,
				evals: $state.snapshot(evals).filter((e): e is EvalPoint => !!e),
				moveCounts: judged.length ? countQualities(judged) : emptyCounts(),
				createdAt: stamp,
				updatedAt: new Date().toISOString(),
				notes: storeNotes(noteState.book),
				setup: setupSnap
			};
		};

		// Save the finished game right away so navigating away, reloading, or a slow review queue cannot lose it.
		if (activeProfileId) {
			await db.games.add(snapshotRecord());
			if (mine !== epoch || !game.status().over) {
				await db.games.delete(id);
				return;
			}
			savedId = id;
		}

		// Let in-flight move reviews settle (bounded so a busy engine never blocks the result dialog).
		const settle = Promise.allSettled([...pending]);
		await Promise.race([settle, new Promise((r) => setTimeout(r, 2000))]);
		if (mine !== epoch || !game.status().over || finished) return;

		const record = snapshotRecord();
		if (activeProfileId && savedId === id) {
			await db.games.put(record);
		}
		finished = record;

		// If late analyses finish after the 2s cap, refresh the saved record with final accuracy and evals.
		void settle.then(async () => {
			if (mine !== epoch || savedId !== id) return;
			const finalRecord = snapshotRecord();
			if (activeProfileId) await db.games.put(finalRecord);
			if (finished?.id === id) finished = finalRecord;
		});

		resultTalk = null;
		if (record.mode === 'bot' && config.talk && !gomoku && record.result !== 'draw') {
			if (bubble && (bubble.event === 'botWins' || bubble.event === 'botLoses')) {
				resultTalk = bubble.text;
			} else {
				const said = speak(record.result === 'win' ? 'botLoses' : 'botWins', {
					level,
					locale: i18n.locale,
					ply: game.history().length,
					memory: talkMemory
				});
				if (said) {
					talkMemory = said.memory;
					resultTalk = said.text;
				}
			}
		}
	}

	const resultOutcome = $derived<'win' | 'loss' | 'draw'>(
		!finished || finished.result === 'draw'
			? 'draw'
			: finished.mode === 'local'
				? 'win'
				: finished.result === 'win'
					? 'win'
					: 'loss'
	);
	const resultTitle = $derived.by(() => {
		if (!finished) return '';
		if (finished.result === 'draw') return t('result.tie');
		if (finished.mode === 'bot')
			return finished.result === 'win' ? t('result.kidWin') : t('result.kidLoss');
		const winner = status.winner;
		return winner && winner !== 'draw' ? t('result.sideWins', { side: sideName(winner) }) : banner;
	});
	const resultReason = $derived.by(() => {
		const why = status.reason && REASONS[status.reason] ? t(REASONS[status.reason]) : '';
		if (!othello) return why;
		const discs = t('othello.discs', { black: othelloCounts.black, white: othelloCounts.white });
		return why ? discs + ' · ' + why : discs;
	});
	let resultTalk = $state<string | null>(null);

	// Celebrate a win once per finished game: the kid's win vs the computer, or either winner in 2 Players.
	const won = $derived(
		!!finished && (finished.mode === 'bot' ? finished.result === 'win' : finished.result !== 'draw')
	);
	const wonId = $derived(won && finished ? finished.id : null);
	$effect(() => {
		if (!wonId || (go && scoreShown)) return;
		return celebrate('win');
	});

	const PROMOS: { role: string; key: MessageKey; icon: string }[] = [
		{ role: 'q', key: 'piece.queen', icon: '♕' },
		{ role: 'r', key: 'piece.rook', icon: '♖' },
		{ role: 'b', key: 'piece.bishop', icon: '♗' },
		{ role: 'n', key: 'piece.knight', icon: '♘' }
	];

	const SHOGI_PROMOS: { role: string; id: string; key: MessageKey; icon: string }[] = [
		{ role: '+', id: 'yes', key: 'shogi.promote', icon: '⬆️' },
		{ role: '', id: 'keep', key: 'shogi.keep', icon: '✋' }
	];
	const promos = $derived(shogi ? SHOGI_PROMOS : PROMOS.map((p) => ({ ...p, id: p.role })));

	const QUALITY_EMOJI: Record<string, string> = {
		brilliant: '✨',
		great: '🌟',
		good: '👍',
		inaccuracy: '🤔',
		mistake: '😬',
		blunder: '💥'
	};
	const botName = (lvl: number) => tDynamic('level.' + lvl + '.name');

	const latestBadge = $derived.by((): TextPart[] => {
		for (let i = judgements.length - 1; i >= 0; i--) {
			const j = judgements[i];
			const played = history[i];
			if (j && (mode !== 'bot' || played?.side === kidSide)) {
				const parts: TextPart[] = [];
				const quality = bucketQuality(j.quality);
				if (played) {
					parts.push({
						move: numberedMove(played.label, i + 1, played.side, quality, i + 1)
					});
					parts.push({ text: ' ' });
				}
				parts.push({
					text:
						QUALITY_EMOJI[j.quality] +
						' ' +
						t(('quality.' + j.quality) as MessageKey) +
						' · ' +
						t(('tip.' + j.quality) as MessageKey)
				});
				return parts;
			}
		}
		return [{ text: t('play.coachIdle') }];
	});

	const pairs = $derived.by(() => {
		const rows: {
			n: number;
			w?: PlayedMove;
			wPly?: number;
			b?: PlayedMove;
			bPly?: number;
		}[] = [];
		history.forEach((m, i) => {
			const n = Math.floor(i / 2);
			rows[n] ??= { n: n + 1 };
			if (i % 2 === 0) {
				rows[n].w = m;
				rows[n].wPly = i + 1;
			} else {
				rows[n].b = m;
				rows[n].bPly = i + 1;
			}
		});
		return rows;
	});

	function branchesForRow(wPly?: number, bPly?: number): VariationBranch[] {
		return variations.filter(
			(v) =>
				(wPly !== undefined && v.parentPly === wPly) || (bPly !== undefined && v.parentPly === bPly)
		);
	}

	const startBranches = $derived(variations.filter((v) => v.parentPly === 0));

	function isMoveActive(ply: number | undefined): boolean {
		if (!ply) return false;
		if (activeBranch) return false;
		const cur = viewPly ?? history.length;
		return cur === ply;
	}

	function qualityLabel(ply: number | undefined): string | null {
		if (!ply) return null;
		const j = judgements[ply - 1] ?? null;
		if (!j) return null;
		return t(('quality.' + bucketQuality(j.quality)) as MessageKey);
	}

	function qualityDotColor(ply: number | undefined): string | null {
		if (!ply) return null;
		const j = judgements[ply - 1] ?? null;
		if (!j) return null;
		const q = bucketQuality(j.quality);
		return QUALITY_INFO[q].color;
	}

	const evalPct = $derived(evalShare(evalScore) * 100);
	const whiteAhead = $derived(evalPct >= 50);

	const stripWidthStyle = $derived(
		boardSize.width > 0
			? Math.max(boardSize.width + (showEvalBar ? 34 : 0) + (shogiSides ? 152 : 0), 340) + 'px'
			: undefined
	);

	let historyEl = $state<HTMLOListElement | null>(null);
	$effect(() => {
		void history.length;
		void viewPly;
		void activeBranchId;
		void activeBranchStep;
		if (!historyEl) return;
		if (!viewingHistory) historyEl.scrollTop = historyEl.scrollHeight;
		else
			scrollMoveIntoView(
				historyEl,
				'.move-btn.active, .var-chip.active',
				viewPly === 0 && !activeBranch
			);
	});

	function onHistoryKey(e: KeyboardEvent) {
		if (!history.length) return;
		const key = moveKey(e, historyEl);
		if (!key) return;
		e.preventDefault();
		if (key === 'first') jumpToPly(0);
		else if (key === 'last') {
			if (activeBranch) selectVariationStep(activeBranch.id, activeBranch.moves.length);
			else backToLive();
		} else if (key === 'prev') stepPrev();
		else stepNext();
	}

	function closeActions() {
		playHeader.actionsOpen = false;
	}
	function onActionsClick(event: MouseEvent) {
		const btn = (event.target as HTMLElement | null)?.closest('button');
		if (!btn || btn.disabled) return;
		const id = btn.dataset.testid;
		if (id === 'annotate-toggle' || id === 'flip' || id === 'mirror') return;
		closeActions();
	}
	function onActionsKey(event: KeyboardEvent) {
		if (event.key === 'Escape' && playHeader.actionsOpen) closeActions();
	}
</script>

<svelte:head><title>{t('play.title')}</title></svelte:head>
<svelte:window onkeydown={onActionsKey} />

{#if !page.url.searchParams.has('game')}
	{#if GameChooser}<GameChooser />{/if}
{:else if reviewing && finished}
	{#if Replay}<Replay
			gameType={finished.gameType}
			moves={finished.moves}
			evals={finished.evals}
			accuracy={finished.accuracy}
			moveCounts={finished.moveCounts}
			title={t('play.gameReview')}
			flipped={finished.playerSide === 'b'}
			vsComputer={finished.mode === 'bot'}
			gameId={finished.id}
			notes={finished.notes}
			result={finished.result}
			onclose={() => {
				reviewing = false;
				void reloadNotes();
			}}
			closeLabel={t('play.back')}
		/>{/if}
{:else}
	{#if playHeader.actionsOpen}
		<button
			type="button"
			class="actions-scrim"
			aria-label={t('play.actions')}
			onclick={closeActions}
		></button>
	{/if}
	<div class={['play-layout', { focus: focusMode.on, 'actions-open': playHeader.actionsOpen }]}>
		<h1 class="sr-only">{t('play.board')}</h1>
		<!-- Center Stage: Opponent Bar + [Eval Bar + Board] + Player Bar -->
		<section class="play-center" aria-label={t('play.board')}>
			<div class="opponent-wrap" style:width={stripWidthStyle}>
				<!-- The button underneath is the keyboard control; clicks anywhere on the strip reach it. -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
				<div class="player-strip clickable" data-testid="opponent-bar" onclick={openFromStrip}>
					<button
						type="button"
						class="strip-open"
						data-testid="opponent-bar-open"
						aria-haspopup="dialog"
						aria-label={(mode === 'bot'
							? botName(currentBot.level)
							: t('play.player2', { side: sideName(topSide) })) +
							' · ' +
							t('play.change')}
					></button>
					<div class="strip-left">
						{#if mode === 'bot'}
							<span class="strip-avatar engine" data-testid="engine-avatar" aria-hidden="true">
								<Icon name="computer" size={22} strokeWidth={1.9} />
							</span>
						{:else}
							<span class="strip-avatar" aria-hidden="true">
								<BotAvatar variant="hotseat" size={40} />
							</span>
						{/if}
						<div class="strip-meta">
							<div class="strip-name-row">
								<strong
									class="strip-name"
									data-testid="level-name"
									data-level={mode === 'bot' ? currentBot.level : undefined}
								>
									{mode === 'bot'
										? botName(currentBot.level)
										: t('play.player2', { side: sideName(topSide) })}
								</strong>
							</div>
							<div class="strip-sub-row">
								{#if mode === 'bot'}
									<span class="elo-chip">{t('play.level', { level: currentBot.level })}</span>
									<span
										class="mini-stars"
										aria-label={t('play.level', { level: currentBot.level })}
									>
										{#each Array.from({ length: currentBot.level }, (_v, idx) => idx) as i (i)}
											<Icon name="star-filled" size={10} />
										{/each}
									</span>
								{:else}
									<span class="elo-chip">{t('play.passAndPlay')}</span>
								{/if}
								{#if showEvalBadges}
									<EvalBadge
										score={scoreForSide(evalScore, topSide)}
										game={game.gameType}
										over={status.over}
										testid="eval-badge-top"
									/>
								{/if}
								{#if thinking}
									<span class="thinking-pill badge" data-testid="thinking-badge">
										<span class="pulse-dot"></span>
										{t('play.thinking')}
									</span>
								{:else if engineNote}
									<span class="thinking-pill warn">{t('play.engineFailed')}</span>
								{/if}
								<div class="strip-caps" data-testid="captured">
									{#if backgammon}<span class="go-caps" data-testid="bg-pips-top">
											{t('backgammon.pips', { n: bgPips[topSide] })}
										</span>{/if}
									{#if othello}<span class="go-caps" data-testid="othello-count-top">
											{t('othello.discs', {
												black: othelloCounts.black,
												white: othelloCounts.white
											})}
										</span>{/if}
									{#if go}<span class="go-caps" data-testid="go-captures-top">
											{t('go.captures', { n: topCaptured.length })}
										</span>{/if}
									{#each go ? [] : topCaptured as item, i (i)}
										{#if checkers}
											<span
												class={[
													'cap-ck-disc',
													(item.victimSide === 'w') === darkFirst ? 'dark' : 'light',
													{ stacked: item.stacked, king: item.role === 'king' }
												]}
												aria-label={item.label}
												title={item.label}
											></span>
										{:else if !xiangqiLike}
											<img
												class={['cap-piece', { stacked: item.stacked }]}
												src={item.url}
												alt={item.label}
												title={item.label}
												data-piece={item.pieceKey}
												draggable="false"
											/>
										{:else}
											<span
												class={['cap-xq-disc', item.victimSide === 'w' ? 'red' : 'black']}
												aria-label={item.label}
												title={item.label}
											>
												{item.glyph}
											</span>
										{/if}
									{/each}
									{#if topMatLead > 0}
										<span class="mat-plus">+{topMatLead}</span>
									{/if}
								</div>
							</div>
						</div>
					</div>
					{#if mode === 'bot' && config.talk && !gomoku && bubble}
						<span
							class="bot-bubble"
							data-testid="bot-bubble"
							data-event={bubble.event}
							role="status"
						>
							{#if config.human}<span
									class="bubble-mood"
									data-testid="bot-mood"
									data-mood={bubble.mood}
									role="img"
									aria-label={moodLabel}
									title={moodLabel}
								>
									{MOOD_ICON[bubble.mood]}
								</span>{/if}<span class="bubble-text">{bubble.text}</span>
						</span>
					{/if}
					<span class="strip-change" data-testid="change-opponent" aria-hidden="true">
						<span>{t('play.change')}</span>
						<Icon name="chevron-right" size={14} />
					</span>
				</div>
				{#if engineStatus[game.gameType]}
					<EngineStatusBar
						status={engineStatus[game.gameType]!}
						onretry={() => void retryEngine()}
						game={game.gameType}
					/>
				{/if}
			</div>

			{#if shogiBars}
				<div class="shogi-bar-shell" style:width={stripWidthStyle}>
					{@render shogiHand(topSide, 'bars', 'top')}
				</div>
			{/if}

			<div
				class={['stage-row', { 'no-evalbar': !showEvalBar, 'shogi-sides': shogiSides }]}
				data-testid="board-stage"
			>
				{#if showEvalBar}<div
						class="evalbar"
						style:height={boardSize.height ? boardSize.height + 'px' : undefined}
						data-testid="eval-bar"
						data-score={formatScore(evalScore)}
						role="img"
						aria-label={t('play.evaluation')}
					>
						<div
							class={['eval-fill', { red: game.gameType === 'xiangqi' }]}
							style:transform={'scaleY(' + evalPct / 100 + ')'}
						></div>
						<span class={['eval-num', whiteAhead ? 'bottom' : 'top']} data-testid="eval-score">
							{formatScore(evalScore)}
						</span>
					</div>{/if}
				{#if shogiSides}{@render shogiHand(topSide, 'sides', 'top')}{/if}
				<div class="sr-only" aria-live="polite" aria-atomic="true" data-testid="live-region">
					{liveText}
				</div>
				<div
					class={['board-wrap', { xq: xiangqiLike, bg: backgammon }]}
					bind:this={boardWrap}
					oncontextmenu={onBoardContextMenu}
				>
					{#if go && scoreShown && goScore}
						<div class="go-score" data-testid="go-score" role="status">
							<strong>{t('go.scoreTitle')}</strong>
							<span>{t('side.black')}: {goScore.black} · {t('side.white')}: {goScore.white}</span>
							<span class="muted">{t('go.scoreHint')}</span>
							<button
								type="button"
								class="btn btn-primary"
								data-testid="go-score-done"
								onclick={() => (scoreShown = false)}
							>
								{t('go.seeResult')}
							</button>
						</div>
					{/if}
					{#if drawToast}
						<div class={['draw-toast', drawToast.level]} data-testid="draw-toast" role="status">
							{t(drawToast.text, { n: drawToast.n })}
						</div>
					{/if}
					{#if restored}
						{#if backgammon && bgBoard}
							<BackgammonBoard
								state={bgBoard}
								legalMoves={botTurn || thinking ? [] : bgLegalMoves}
								{selected}
								lastMove={boardState.lastMove}
								hint={hintArrow}
								{flipped}
								interactive={!displayStatus.over && !botTurn && (viewingHistory || !thinking)}
								animateDice={!viewingHistory}
								diceSpeed={config.bgdice}
								checkerStyle={config.bgcheckers}
								sound={soundOn}
								onselect={onTap}
								onresize={(sz: { width: number; height: number }) => (boardSize = sz)}
							/>
						{:else}
							<Board
								{active}
								board={boardState}
								ontap={onTap}
								ondrop={onDrop}
								notes={currentNotes}
								{annotate}
								noteColor={noteTool.color}
								noteMark={noteTool.mark}
								onnotearrow={noteArrow}
								onnotemark={noteMark}
								onnoteremove={noteRemove}
								onresize={(sz: { width: number; height: number }) => (boardSize = sz)}
							/>
						{/if}
					{/if}
					{#if styleOpen}
						<StylePopover
							game={game.gameType}
							anchor={boardWrap}
							onclose={() => (styleOpen = false)}
						/>
					{/if}
				</div>
				{#if shogiSides}{@render shogiHand(bottomSide, 'sides', 'bottom')}{/if}
			</div>

			{#if shogiBars}
				<div class="shogi-bar-shell" style:width={stripWidthStyle}>
					{@render shogiHand(bottomSide, 'bars', 'bottom')}
				</div>
			{/if}

			<div class="player-strip-shell" style:width={stripWidthStyle}>
				<!-- The button underneath is the keyboard control; clicks anywhere on the strip reach it. -->
				<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
				<div class="player-strip clickable" data-testid="player-bar" onclick={openFromStrip}>
					<button
						type="button"
						class="strip-open"
						data-testid="player-bar-open"
						aria-haspopup="dialog"
						aria-label={(app.active
							? app.active.name
							: app.guest
								? t('switcher.guest')
								: t('play.you', { side: sideName(bottomSide) })) +
							' · ' +
							t('play.change')}
					></button>
					<div class="strip-left">
						<span class="strip-avatar" aria-hidden="true">
							{#if app.active}
								<span class="kid-badge">{app.active.avatar}</span>
							{:else}
								<BotAvatar variant="player" size={40} />
							{/if}
						</span>
						<div class="strip-meta">
							<div class="strip-name-row">
								<strong class="strip-name">
									{#if app.active}
										{app.active.name}
									{:else if app.guest}
										{t('switcher.guest')}
									{:else}
										{t('play.you', { side: sideName(bottomSide) })}
									{/if}
								</strong>
							</div>
							<div class="strip-sub-row">
								<span
									class={[
										'side-tag',
										{
											black: darkFirst ? bottomSide === 'w' : bottomSide === 'b',
											red: xiangqiLike && bottomSide === 'w'
										}
									]}
								>
									{sideName(bottomSide)}
								</span>
								{#if showEvalBadges}
									<EvalBadge
										score={scoreForSide(evalScore, bottomSide)}
										game={game.gameType}
										over={status.over}
										testid="eval-badge-bottom"
									/>
								{/if}
								<div class="strip-caps" data-testid="captured-bottom">
									{#if backgammon}<span class="go-caps" data-testid="bg-pips-bottom">
											{t('backgammon.pips', { n: bgPips[bottomSide] })}
										</span>{/if}
									{#if go}<span class="go-caps" data-testid="go-captures-bottom">
											{t('go.captures', { n: bottomCaptured.length })}
										</span>{/if}
									{#each go ? [] : bottomCaptured as item, i (i)}
										{#if checkers}
											<span
												class={[
													'cap-ck-disc',
													(item.victimSide === 'w') === darkFirst ? 'dark' : 'light',
													{ stacked: item.stacked, king: item.role === 'king' }
												]}
												aria-label={item.label}
												title={item.label}
											></span>
										{:else if !xiangqiLike}
											<img
												class={['cap-piece', { stacked: item.stacked }]}
												src={item.url}
												alt={item.label}
												title={item.label}
												data-piece={item.pieceKey}
												draggable="false"
											/>
										{:else}
											<span
												class={['cap-xq-disc', item.victimSide === 'w' ? 'red' : 'black']}
												aria-label={item.label}
												title={item.label}
											>
												{item.glyph}
											</span>
										{/if}
									{/each}
									{#if bottomMatLead > 0}
										<span class="mat-plus">+{bottomMatLead}</span>
									{/if}
								</div>
							</div>
						</div>
					</div>
					<div class={['strip-right', { stacked: !!drawNotice }]}>
						<div
							class={['turn-pill', { check: status.check && !status.over, over: status.over }]}
							data-testid="turn"
							data-side={status.over ? undefined : turn}
							aria-live="polite"
						>
							<span
								class={[
									'turn-dot',
									{
										'dark-side': darkFirst ? turn === 'w' : turn === 'b',
										'red-side': xiangqiLike && turn === 'w'
									}
								]}
							></span>
							<span>{banner}</span>
						</div>
						{#if drawNotice}
							<DrawWatchChip notice={drawNotice} onclick={() => showDrawToast(drawNotice)} />
						{/if}
					</div>
				</div>
				{#if !app.active}
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a
						class="btn quick-profile-link"
						data-testid="choose-profile"
						href={keepParams(resolve('/profiles'))}
						title={t('play.chooseProfile')}
						aria-label={t('play.chooseProfile')}
					>
						<Icon name="switch-user" size={24} />
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{/if}
			</div>
		</section>

		<!-- Structured Right Sidebar Panel -->
		<aside class={['play-panel', { annotating: annotate }]} aria-label={t('play.controls')}>
			<!-- 1. Game Switcher -->
			<!-- 1. Game Picker -->
			<GamePicker
				game={gameType}
				variant="panel"
				testid="game-picker-trigger"
				onpick={(next: GameType | 'all') => {
					if (next !== 'all') void choose(next);
				}}
			/>

			<!-- 2. Opponent Card -->
			<div class="panel-section opponent-block" data-testid="opponent-block">
				<div class="segmented mode-switch" role="group" aria-label={t('play.opponentMode')}>
					<button
						type="button"
						aria-pressed={mode === 'bot'}
						data-testid="mode-bot"
						onclick={() => setMode('bot')}
					>
						<Icon name="bot" size={15} />
						<span>{t('play.vsBot')}</span>
					</button>
					<button
						type="button"
						aria-pressed={mode === 'hotseat'}
						data-testid="mode-hotseat"
						onclick={() => setMode('hotseat')}
					>
						<Icon name="two-players" size={15} />
						<span>{t('play.twoPlayers')}</span>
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
							{mode === 'bot' ? t('play.chooseOpponentTitle') : t('play.passAndPlay')}
						</span>
						<strong class="opp-picker-val">
							{#if mode === 'bot'}
								{botName(currentBot.level)} · ~{currentBot.elo}
							{:else}
								{t('play.twoPlayersDevice')}
							{/if}
						</strong>
					</div>
					<Icon name="chevron-right" size={16} class="muted" />
				</button>

				{#if mode === 'bot'}
					<div class="segmented side-switch" role="group" aria-label={t('play.yourSide')}>
						<button
							type="button"
							aria-pressed={kidSide === 'w'}
							data-testid="side-w"
							onclick={() => setKidSide('w')}
						>
							{t('play.playSide', { side: sideName('w') })}
						</button>
						<button
							type="button"
							aria-pressed={kidSide === 'b'}
							data-testid="side-b"
							onclick={() => setKidSide('b')}
						>
							{t('play.playSide', { side: darkFirst ? t('side.white') : t('side.black') })}
						</button>
					</div>
				{/if}
			</div>

			<!-- 3. Coach Strip -->
			{#if !plain || hintTip}<div class="panel-section coach-section" data-testid="coach">
					<div class="coach-tip" data-testid="move-badge">
						{#if hintTip}
							<span data-testid="hint-tip" data-kind={hintTip?.kind}>
								<MoveText parts={hintParts} />
							</span>
						{:else if !plain}
							<MoveText parts={latestBadge} onselect={jumpToPly} />
						{/if}
					</div>
				</div>{/if}

			{#if xiangqiLike}
				<details class="xq-guide" data-testid="xiangqi-legend">
					<summary>
						<Icon name="book" size={14} />
						<span>{t('play.xqGuide')}</span>
						<Icon name="chevron-down" size={14} class="guide-chev" />
					</summary>
					<div class="legend-grid">
						<span>帥/將 {t('xq.general')}</span><span>仕/士 {t('xq.advisor')}</span><span>
							相/象 {t('xq.elephant')}
						</span>
						<span>傌/馬 {t('xq.horse')}</span><span>俥/車 {t('xq.chariot')}</span><span>
							炮/砲 {t('xq.cannon')}
						</span>
						<span>兵/卒 {t('xq.soldier')}</span>
					</div>
				</details>
			{/if}

			{#if annotate && AnnotateTools}
				<AnnotateTools
					bind:color={noteTool.color}
					bind:mark={noteTool.mark}
					canUndo={noteState.undo.length > 0}
					canClear={currentNotes.length > 0}
					onundo={noteUndo}
					onclear={noteClear}
				/>
			{/if}

			<!-- 4. Move History (clickable past moves + variations + inspect button) -->
			<div class="moves-card">
				<div class="moves-head">
					<span>{t('play.moves')}</span>
					<div class="moves-nav">
						<button
							type="button"
							class="btn-icon step-btn"
							data-testid="step-prev"
							aria-label={t('play.prevMove')}
							onclick={stepPrev}
							disabled={history.length === 0 || (viewPly === 0 && !activeBranch)}
						>
							<Icon name="arrow-left" size={13} />
						</button>
						<button
							type="button"
							class="btn-icon step-btn"
							data-testid="step-next"
							aria-label={t('play.nextMove')}
							onclick={stepNext}
							disabled={!viewingHistory ||
								(!!activeBranch && activeBranchStep >= activeBranch.moves.length)}
						>
							<Icon name="arrow-right" size={13} />
						</button>
						<span class="muted">{t('play.ply', { count: history.length })}</span>
					</div>
				</div>

				{#if viewingHistory}
					<div class="history-banner" data-testid="history-banner">
						<span class="hb-label">
							{#if activeBranch}
								{t('play.variationFrom', { ply: activeBranch.parentPly })}
							{:else}
								{t('play.moveN', { ply: viewPly ?? 0 })}
							{/if}
						</span>
						<div class="hb-actions">
							<button
								type="button"
								class="hb-btn"
								data-testid="history-advise"
								onclick={showHint}
								disabled={displayStatus.over}
							>
								<Icon name="hint" size={12} />
								<span>{t('play.advise')}</span>
							</button>
							<button
								type="button"
								class="hb-btn primary"
								data-testid="back-to-live"
								onclick={backToLive}
							>
								{t('play.live')}
							</button>
						</div>
					</div>
				{/if}

				<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
				<ol
					class="history-table"
					bind:this={historyEl}
					data-testid="move-history"
					tabindex={history.length ? 0 : undefined}
					aria-label={t('play.moves')}
					onkeydown={onHistoryKey}
				>
					{#if history.length === 0}
						<li class="empty-moves" data-testid="empty-moves">{t('play.emptyMoves')}</li>
					{/if}
					{#each startBranches as br (br.id)}
						<li class="var-row" data-testid="variation-branch">
							<span class="var-arrow">↳</span>
							<div class="var-moves">
								{#each br.moves as vm, vi (vi)}
									<button
										type="button"
										class={[
											'var-chip',
											{ active: activeBranchId === br.id && activeBranchStep === vi + 1 }
										]}
										data-testid={'variation-move-' + br.id + '-' + vi}
										onclick={() => selectVariationStep(br.id, vi + 1)}
									>
										{vm.label}
									</button>
								{/each}
							</div>
							<button
								type="button"
								class="var-del"
								aria-label={t('play.dismissVariation')}
								onclick={() => dismissVariation(br.id)}
							>
								<Icon name="close" size={11} />
							</button>
						</li>
					{/each}
					{#each pairs as row (row.n)}
						{@const wDot = qualityDotColor(row.wPly)}
						{@const bDot = qualityDotColor(row.bPly)}
						{@const rowVars = branchesForRow(row.wPly, row.bPly)}
						<li class="move-row">
							<span class="move-num">{row.n}.</span>
							<span class="move-cell">
								{#if row.w && row.wPly}
									<button
										type="button"
										class={['move-btn', { active: isMoveActive(row.wPly) }]}
										data-testid={'move-ply-' + row.wPly}
										onclick={() => jumpToPly(row.wPly!)}
									>
										<span>{row.w.label}</span>
										{#if wDot}<span
												class="q-dot"
												style:background={wDot}
												title={qualityLabel(row.wPly) ?? undefined}
											></span><span class="sr-only">{qualityLabel(row.wPly)}</span>{/if}
									</button>
									{#if !plain}<button
											type="button"
											class="inspect-btn"
											data-testid={'inspect-move-' + row.wPly}
											aria-label={t('play.inspect', { move: row.w.label })}
											title={t('play.inspectTitle')}
											onclick={() => (inspectorPly = row.wPly!)}
										>
											<Icon name="branch" size={12} />
										</button>{/if}
								{/if}
							</span>
							<span class="move-cell">
								{#if row.b && row.bPly}
									<button
										type="button"
										class={['move-btn', { active: isMoveActive(row.bPly) }]}
										data-testid={'move-ply-' + row.bPly}
										onclick={() => jumpToPly(row.bPly!)}
									>
										<span>{row.b.label}</span>
										{#if bDot}<span
												class="q-dot"
												style:background={bDot}
												title={qualityLabel(row.bPly) ?? undefined}
											></span><span class="sr-only">{qualityLabel(row.bPly)}</span>{/if}
									</button>
									{#if !plain}<button
											type="button"
											class="inspect-btn"
											data-testid={'inspect-move-' + row.bPly}
											aria-label={t('play.inspect', { move: row.b.label })}
											title={t('play.inspectTitle')}
											onclick={() => (inspectorPly = row.bPly!)}
										>
											<Icon name="branch" size={12} />
										</button>{/if}
								{/if}
							</span>
						</li>
						{#each rowVars as br (br.id)}
							<li class="var-row" data-testid="variation-branch">
								<span class="var-arrow">↳</span>
								<div class="var-moves">
									{#each br.moves as vm, vi (vi)}
										<button
											type="button"
											class={[
												'var-chip',
												{ active: activeBranchId === br.id && activeBranchStep === vi + 1 }
											]}
											data-testid={'variation-move-' + br.id + '-' + vi}
											onclick={() => selectVariationStep(br.id, vi + 1)}
										>
											{vm.label}
										</button>
									{/each}
								</div>
								<button
									type="button"
									class="var-del"
									aria-label={t('play.dismissVariation')}
									onclick={() => dismissVariation(br.id)}
								>
									<Icon name="close" size={11} />
								</button>
							</li>
						{/each}
					{/each}
				</ol>
			</div>

			<!-- 5. Action Footer -->
			<div class="action-footer" class:go id="play-actions" onclick={onActionsClick}>
				{#if go}
					<button
						type="button"
						class="btn"
						data-testid="go-pass"
						onclick={() => commit(GO_PASS)}
						disabled={displayStatus.over || botTurn || viewingHistory}
					>
						<span>{t('go.pass')}</span>
					</button>
				{/if}
				{#snippet hintButton()}
					<button
						type="button"
						class="btn"
						data-testid="hint"
						onclick={showHint}
						disabled={displayStatus.over || botTurn}
						title={t('play.hintTitle')}
					>
						<Icon name="hint" size={15} />
						<span>{t('play.hint')}</span>
					</button>
				{/snippet}
				{#if !go}{@render hintButton()}{/if}
				<button
					type="button"
					class="btn"
					data-testid="undo"
					onclick={undo}
					disabled={(history.length === 0 || (backgammon && !bgCanUndo)) &&
						!pendingPromotion &&
						!viewingHistory}
				>
					<Icon name={viewingHistory ? 'skip-forward' : 'undo'} size={15} />
					<span>{viewingHistory ? t('play.live') : t('play.undo')}</span>
				</button>
				{#if go}
					<button
						type="button"
						class="btn"
						data-testid="go-resign"
						onclick={() => commit(GO_RESIGN)}
						disabled={displayStatus.over || botTurn || viewingHistory || history.length === 0}
					>
						<span>{t('go.resign')}</span>
					</button>
					{@render hintButton()}
				{/if}
				<button
					type="button"
					class="btn"
					data-testid="focus-toggle"
					aria-pressed={focusMode.on}
					onclick={() => enterFocus()}
				>
					<Icon name="maximize" size={15} />
					<span>{t('play.focus')}</span>
				</button>
				<button type="button" class="btn btn-primary" data-testid="new-game" onclick={newGame}>
					<Icon name="refresh" size={15} />
					<span>{t('play.new')}</span>
				</button>
				<button
					type="button"
					class="btn"
					data-testid="annotate-toggle"
					aria-pressed={annotate}
					onclick={() => void setConfig({ annotate: !annotate })}
				>
					<Icon name="pencil" size={15} />
					<span>{t('note.title')}</span>
				</button>
				<button
					type="button"
					class="btn"
					data-testid="flip"
					onclick={() => void setConfig({ flip: !flipped })}
				>
					<Icon name="flip" size={15} />
					<span>{t('play.flip')}</span>
				</button>
				<button
					type="button"
					class="btn"
					data-testid="mirror"
					aria-pressed={config.mirror}
					onclick={() => void setConfig({ mirror: !config.mirror })}
				>
					<Icon name="mirror" size={15} />
					<span>{t('play.mirror')}</span>
				</button>
			</div>
		</aside>

		{#if focusMode.on}
			<div class="focus-bar">
				<span class="focus-box focus-turn" data-testid="focus-turn" aria-live="polite">
					{hintTip?.kind === 'failed' ? t('play.engineFailed') : banner}
				</span>
				{#if drawNotice}
					<DrawWatchChip notice={drawNotice} onclick={() => showDrawToast(drawNotice)} />
				{/if}
				<div
					class="focus-box focus-tools"
					data-testid="focus-bar"
					role="toolbar"
					aria-label={t('play.controls')}
				>
					<button
						type="button"
						class="btn-icon focus-btn"
						data-testid="focus-hint"
						aria-label={t('play.hint')}
						data-tip={t('play.hintTitle')}
						aria-busy={hintTip?.kind === 'thinking'}
						onclick={showHint}
						disabled={displayStatus.over || botTurn}
					>
						<Icon name="hint" size={18} />
					</button>
					<button
						type="button"
						class="btn-icon focus-btn"
						data-testid="focus-annotate"
						aria-label={t('note.title')}
						data-tip={t('note.title')}
						aria-pressed={annotate}
						onclick={() => void setConfig({ annotate: !annotate })}
					>
						<Icon name="pencil" size={18} />
					</button>
					<button
						type="button"
						class="btn-icon focus-btn"
						data-testid="focus-undo"
						aria-label={t('play.undo')}
						data-tip={t('play.undo')}
						onclick={undo}
						disabled={(history.length === 0 || (backgammon && !bgCanUndo)) &&
							!pendingPromotion &&
							!viewingHistory}
					>
						<Icon name="undo" size={18} />
					</button>
					<button
						type="button"
						class="btn-icon focus-btn"
						data-testid="focus-exit"
						aria-label={t('play.exitFocus')}
						data-tip={t('play.exitFocus') + ' (Esc)'}
						onclick={() => leaveFocus()}
					>
						<Icon name="close" size={18} />
					</button>
				</div>
			</div>
		{/if}

		<!-- Game result dialog, shared by every game -->
		{#if finished && !summaryHidden && !(go && scoreShown)}
			<ResultDialog
				anchor={boardWrap}
				outcome={resultOutcome}
				title={resultTitle}
				reason={resultReason}
				moves={history.length}
				accuracy={plain ? undefined : finished.accuracy}
				talk={resultTalk}
				mascot={page.url.searchParams.get('mascot')}
				onreview={() => {
					if (finished) finished = { ...finished, notes: storeNotes(noteState.book) };
					reviewing = true;
				}}
				onnew={newGame}
				onclose={() => (summaryHidden = true)}
			/>
		{/if}
	</div>
{/if}

{#if OpponentModal}<OpponentModal
		open={opponentModalOpen}
		{gameType}
		darkFirst={game instanceof CheckersGame ? checkersDarkFirst(game.rules) : undefined}
		currentMode={mode}
		currentLevel={level}
		currentSide={kidSide}
		{beatenLevels}
		onclose={() => (opponentModalOpen = false)}
		onstart={applyOpponentChoice}
	/>{/if}

{#if VariantInspector}<VariantInspector
		open={inspectorPly !== null}
		{gameType}
		baseMoves={inspectorPly !== null ? history.slice(0, Math.max(0, inspectorPly - 1)) : []}
		actualMove={inspectorPly !== null ? (history[inspectorPly - 1] ?? null) : null}
		ply={inspectorPly ?? 1}
		{flipped}
		cachedLines={inspectorPly !== null ? (cachedMultiPv[inspectorPly] ?? null) : null}
		onanalyze={(fen: string) => analyzeForInspector(inspectorPly ?? 1, fen)}
		onclose={() => (inspectorPly = null)}
	/>{/if}

{#if confirmNew}
	<NewGameDialog
		anchor={boardWrap}
		moves={history.length}
		mascot={page.url.searchParams.get('mascot')}
		oncontinue={() => (confirmNew = false)}
		onnew={confirmStart}
	/>
{/if}

{#snippet shogiHand(side: Side, layout: 'sides' | 'bars', align: 'top' | 'bottom')}
	<ShogiHand
		{side}
		sideName={sideName(side)}
		pieces={shogiHands[side]}
		kanji={config.kanji}
		{selected}
		enabled={side === displayTurn && !displayStatus.over && !botTurn && !thinking}
		{layout}
		{align}
		height={layout === 'sides' && boardSize.height ? boardSize.height + 'px' : undefined}
		onpick={pickHand}
	/>
{/snippet}

{#if pendingPromotion}
	<div class="modal-backdrop" role="presentation">
		<div
			class="modal-panel dialog-shell promo-modal"
			role="dialog"
			aria-modal="true"
			aria-label={t('play.choosePromotion')}
			data-testid="promotion"
			use:trapDialog={() => (pendingPromotion = null)}
		>
			<div class="modal-head promo-head">
				<h2>{t(shogi ? 'shogi.promoteAsk' : 'play.pickPiece')}</h2>
			</div>
			<div class="modal-body">
				<div class="promo-grid">
					{#each promos as p (p.id)}
						<button
							type="button"
							class="promo-btn"
							data-testid={'promo-' + p.id}
							onclick={() => promote(p.role)}
						>
							<span class="promo-icon">{p.icon}</span>
							<span>{t(p.key)}</span>
						</button>
					{/each}
				</div>
			</div>
		</div>
	</div>
{/if}

<style>
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}

	.play-layout {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 336px;
		gap: 14px;
		height: 100%;
		width: 100%;
		padding: 10px 16px;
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

	.player-strip-shell {
		position: relative;
		width: 100%;
		max-width: 100%;
		flex-shrink: 0;
	}

	.opponent-wrap {
		position: relative;
		width: 100%;
		max-width: 100%;
		flex-shrink: 0;
	}

	.player-strip {
		width: 100%;
		max-width: 100%;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 3px 10px;
		border-radius: 8px;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: var(--shadow);
		flex-shrink: 0;
		min-height: 46px;
	}

	.player-strip.clickable {
		cursor: pointer;
		transition:
			border-color 120ms ease,
			background 120ms ease;
	}

	.player-strip.clickable:hover {
		border-color: var(--accent);
	}

	.player-strip.clickable:active {
		background: var(--surface-2);
	}

	/* Below the strip content, so tooltips and the score badge stay usable. */
	.player-strip {
		position: relative;
		isolation: isolate;
	}

	.strip-open {
		position: absolute;
		inset: 0;
		z-index: -1;
		padding: 0;
		border: 0;
		border-radius: inherit;
		background: transparent;
		cursor: pointer;
	}
	.strip-open:focus-visible {
		outline: none;
	}

	.player-strip.clickable:has(.strip-open:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}

	.strip-avatar {
		width: 40px;
		height: 40px;
		border-radius: 6px;
		overflow: hidden;
		display: grid;
		place-items: center;
		flex-shrink: 0;
	}

	.strip-avatar.engine {
		background: var(--surface-2);
		border: 1px solid var(--border);
		color: var(--text);
	}

	.strip-avatar :global(.bot-avatar) {
		border-radius: 6px;
	}

	.strip-left {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
		flex: 1;
	}

	.kid-badge {
		width: 40px;
		height: 40px;
		border-radius: 6px;
		background: var(--accent-soft);
		display: grid;
		place-items: center;
		font-size: 18px;
		flex-shrink: 0;
	}

	.strip-meta {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 0;
		min-width: 0;
		flex: 1;
	}

	.strip-sub-row {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		min-height: 15px;
		line-height: 1.1;
		flex-wrap: nowrap;
	}

	.bot-bubble {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex: 0 1 auto;
		min-width: 0;
		max-width: 55%;
		margin-left: auto;
		margin-right: 8px;
		padding: 4px 9px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		font-size: 12.5px;
		font-weight: 650;
		line-height: 1.3;
		animation: bubble-life 3.5s ease forwards;
	}
	.bot-bubble::before,
	.bot-bubble::after {
		content: '';
		position: absolute;
		right: 100%;
		top: 50%;
		border: 6px solid transparent;
		border-right-color: var(--border);
		transform: translateY(-50%);
	}
	.bot-bubble::after {
		margin-right: -1px;
		border-width: 5px;
		border-right-color: var(--surface);
	}
	.bubble-mood {
		flex: none;
		font-size: 15px;
		line-height: 1;
	}
	.bubble-text {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	@keyframes bubble-life {
		0% {
			opacity: 0;
			transform: translateX(-4px);
		}
		8%,
		85% {
			opacity: 1;
			transform: none;
		}
		100% {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.bot-bubble {
			animation: bubble-fade 3.5s linear forwards;
		}
		@keyframes bubble-fade {
			0%,
			85% {
				opacity: 1;
			}
			100% {
				opacity: 0;
			}
		}
	}
	.bot-mood {
		flex: none;
		font-size: 16px;
		line-height: 1;
		cursor: help;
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
		line-height: 1.2;
		font-weight: 800;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.elo-chip {
		font-size: 11px;
		font-weight: 700;
		padding: 1px 6px;
		border-radius: 4px;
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

	.thinking-pill.badge {
		gap: 4px;
		padding: 0 6px;
		border-radius: 4px;
		border: 1px solid color-mix(in srgb, var(--accent) 35%, transparent);
		background: var(--accent-soft);
		font-size: 11px;
		line-height: 14px;
		flex-shrink: 0;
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
		gap: 1px;
		min-height: 0;
		font-size: 13px;
		line-height: 1;
		color: var(--muted);
		overflow: hidden;
		min-width: 0;
	}

	.cap-ck-disc {
		width: 15px;
		height: 15px;
		flex-shrink: 0;
		border-radius: 50%;
		box-sizing: border-box;
	}
	.cap-ck-disc.dark {
		background: #3b2a22;
		border: 1.5px solid #1c120d;
	}
	.cap-ck-disc.light {
		background: #f6efe2;
		border: 1.5px solid #b9a98f;
	}
	.cap-ck-disc.king {
		box-shadow: inset 0 0 0 2px #f2b632;
	}
	.cap-ck-disc.stacked {
		margin-left: -8px;
	}
	.cap-piece {
		width: 17px;
		height: 17px;
		flex-shrink: 0;
		object-fit: contain;
		pointer-events: none;
		filter: drop-shadow(0 1px 1px rgba(15, 23, 42, 0.18));
	}

	.cap-piece.stacked {
		margin-left: -5px;
	}

	.cap-xq-disc {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 17px;
		height: 17px;
		border-radius: 50%;
		font-size: 11px;
		font-weight: 800;
		line-height: 1;
		flex-shrink: 0;
		background: var(--xq-board, #f2dcb2);
		border: 1px solid currentColor;
	}

	.cap-xq-disc.red {
		color: var(--xq-red, #b51d1d);
	}

	.cap-xq-disc.black {
		color: var(--xq-black, #18232c);
	}

	.mat-plus {
		margin-left: 4px;
		font-size: 11px;
		font-weight: 800;
		color: var(--text);
	}

	.strip-change {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 28px;
		padding: 0 8px;
		font-size: 12.5px;
		font-weight: 700;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--muted);
		flex-shrink: 0;
	}

	.side-tag {
		font-size: 11px;
		font-weight: 700;
		padding: 1px 7px;
		border-radius: 4px;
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

	.player-strip-shell {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-items: stretch;
		gap: 8px;
	}
	.player-strip-shell:has(.quick-profile-link) {
		grid-template-columns: minmax(0, 1fr) auto;
	}
	.player-strip-shell .player-strip {
		flex: 1;
		min-width: 0;
		width: auto;
	}
	.quick-profile-link {
		align-self: stretch;
		width: auto;
		height: 100%;
		min-width: var(--btn-height-touch);
		min-height: var(--btn-height-touch);
		aspect-ratio: 1;
		padding: 0;
		justify-content: center;
		background: var(--surface);
	}

	.strip-right {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 1px;
		flex-shrink: 0;
	}

	/* Makes room for the draw chip without making the strip taller. */
	.strip-right.stacked .turn-pill {
		padding-block: 1px;
	}

	.draw-toast {
		position: absolute;
		/* Mid-board: the river in xiangqi, and clear of both generals. */
		top: 50%;
		left: 50%;
		translate: -50% -50%;
		z-index: 20;
		width: max-content;
		max-width: calc(100% - 16px);
		padding: 8px 14px;
		border-radius: 8px;
		border: 2px solid var(--accent);
		background: var(--surface);
		color: var(--text);
		box-shadow: var(--shadow-lg);
		font-size: 14px;
		font-weight: 750;
		text-align: center;
		pointer-events: none;
	}

	.draw-toast.warn {
		border-color: #f59e0b;
	}

	.draw-toast.ban {
		border-color: var(--danger);
	}

	.turn-pill {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		padding: 5px 11px;
		border-radius: 6px;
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
	.shogi-bar-shell {
		width: 100%;
		max-width: 100%;
		flex-shrink: 0;
	}

	.stage-row {
		--eval-gutter: 34px;
		--hand-gutter: 0px;
		container-type: size;
		flex: 1;
		min-height: 0;
		min-width: 0;
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
	}

	.stage-row.no-evalbar {
		--eval-gutter: 0px;
	}

	.stage-row.shogi-sides {
		--hand-gutter: 152px;
	}

	.evalbar {
		position: relative;
		width: 26px;
		height: 100%;
		border-radius: 6px;
		background: #2b2d31;
		border: 1px solid var(--border-strong);
		overflow: hidden;
		flex-shrink: 0;
		box-shadow: var(--shadow);
	}

	.eval-fill {
		position: absolute;
		inset: 0;
		background: #f5f3ee;
		transform: scaleY(0.5);
		transform-origin: bottom;
		transition: transform 280ms ease;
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
		background: rgba(255, 255, 255, 0.88);
		border-radius: 3px;
	}

	.eval-num.top {
		top: 2px;
		color: #f8fafc;
	}

	.board-wrap {
		position: relative;
		flex: 0 0 auto;
		width: min(calc(100cqw - var(--eval-gutter) - var(--hand-gutter)), 100cqh);
		height: min(calc(100cqw - var(--eval-gutter) - var(--hand-gutter)), 100cqh);
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.go-score {
		position: absolute;
		z-index: 4;
		left: 50%;
		bottom: 8px;
		transform: translateX(-50%);
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 6px 10px;
		max-width: calc(100% - 16px);
		padding: 8px 10px;
		border: 1px solid var(--border, #d6d3cd);
		border-radius: 8px;
		background: var(--panel, #fff);
		box-shadow: 0 4px 14px rgba(15, 23, 42, 0.16);
		font-size: 14px;
	}

	.go-score .muted {
		color: var(--muted);
		font-size: 12px;
	}

	.board-wrap.xq {
		--xq-h: min(100cqh, calc((100cqw - var(--eval-gutter)) * 10.35 / 9.35));
		height: var(--xq-h);
		width: calc(var(--xq-h) * 9.35 / 10.35);
	}

	.board-wrap.bg {
		--bg-w: min(calc(100cqw - var(--eval-gutter)), calc(100cqh * 840 / 600));
		width: var(--bg-w);
		height: calc(var(--bg-w) * 600 / 840);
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
		border-radius: 10px;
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
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		text-align: left;
		transition:
			background 120ms ease,
			border-color 120ms ease;
	}

	.opp-picker-btn:hover {
		border-color: var(--accent);
		background: var(--accent-soft);
	}

	.opp-picker-text {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
		flex: 1;
	}

	.opp-picker-label {
		font-size: 10.5px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--muted);
	}

	.opp-picker-val {
		font-size: 13.5px;
		font-weight: 800;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.coach-tip {
		padding: 7px 10px;
		border-radius: 6px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
		line-height: 1.35;
	}

	.xq-guide {
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-2);
		padding: 6px 10px;
		flex-shrink: 0;
	}

	.xq-guide summary {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		font-weight: 700;
		color: var(--text);
		cursor: pointer;
		list-style: none;
	}

	.xq-guide summary::-webkit-details-marker {
		display: none;
	}

	.xq-guide :global(.guide-chev) {
		margin-left: auto;
		color: var(--muted);
	}

	.legend-grid {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 4px 8px;
		margin-top: 8px;
		font-size: 11.5px;
		color: var(--muted);
	}

	/* ---------- Move History ---------- */
	.moves-card {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-2);
		overflow: hidden;
	}

	.moves-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 6px 10px;
		border-bottom: 1px solid var(--border);
		font-size: 11.5px;
		font-weight: 800;
		text-transform: uppercase;
		letter-spacing: 0.05em;
		color: var(--muted);
		flex-shrink: 0;
	}

	.moves-nav {
		display: inline-flex;
		align-items: center;
		gap: 4px;
	}

	.step-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
	}

	.step-btn:disabled {
		opacity: 0.35;
	}

	.history-banner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		padding: 5px 8px;
		background: var(--accent-soft);
		border-bottom: 1px solid var(--border);
		font-size: 11.5px;
		font-weight: 800;
		color: var(--accent);
		flex-shrink: 0;
	}

	.hb-label {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.hb-actions {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		flex-shrink: 0;
	}

	.hb-btn {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 2px 7px;
		border-radius: 6px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		font-size: 11px;
		font-weight: 800;
	}

	.hb-btn.primary {
		background: var(--accent);
		border-color: var(--accent);
		color: #ffffff;
	}

	.history-table {
		list-style: none;
		margin: 0;
		padding: 4px 0;
		overflow-y: auto;
		flex: 1;
		min-height: 0;
	}

	.history-table:focus-visible,
	.history-table:has(:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
		border-radius: 5px;
	}

	.empty-moves {
		padding: 18px 12px;
		text-align: center;
		font-size: 12.5px;
		color: var(--muted);
		font-weight: 600;
	}

	.move-row {
		display: grid;
		grid-template-columns: 30px 1fr 1fr;
		align-items: center;
		padding: 2px 6px;
		font-size: 13px;
		font-weight: 700;
	}

	.move-row:nth-child(even) {
		background: rgba(15, 23, 42, 0.03);
	}

	.move-num {
		font-size: 11.5px;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.move-cell {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		min-width: 0;
	}

	.move-btn {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 2px 6px;
		border-radius: 6px;
		border: none;
		background: transparent;
		color: var(--text);
		font-size: 13px;
		font-weight: 700;
		cursor: pointer;
	}

	.move-btn:hover {
		background: var(--surface);
	}

	.move-btn.active {
		background: var(--accent);
		color: #ffffff;
	}

	.inspect-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 22px;
		height: 22px;
		border-radius: 6px;
		border: none;
		background: transparent;
		color: var(--muted);
		opacity: 0.65;
		cursor: pointer;
		flex-shrink: 0;
	}

	.inspect-btn:hover {
		opacity: 1;
		background: var(--surface);
		color: var(--accent);
	}

	.q-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		flex-shrink: 0;
	}

	.var-row {
		display: flex;
		align-items: center;
		gap: 5px;
		padding: 3px 8px 3px 22px;
		background: rgba(2, 132, 199, 0.06);
		border-left: 2px solid #0284c7;
		margin: 1px 6px;
		border-radius: 0 6px 6px 0;
	}

	.var-arrow {
		font-size: 11px;
		color: #0284c7;
		font-weight: 800;
		flex-shrink: 0;
	}

	.var-moves {
		display: flex;
		flex-wrap: wrap;
		gap: 3px;
		flex: 1;
		min-width: 0;
	}

	.var-chip {
		padding: 1px 6px;
		border-radius: 5px;
		border: 1px solid var(--border);
		background: var(--surface);
		font-size: 11.5px;
		font-weight: 700;
		color: var(--text);
		cursor: pointer;
	}

	.var-chip.active {
		background: #0284c7;
		border-color: #0284c7;
		color: #ffffff;
	}

	.var-del {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 18px;
		height: 18px;
		border-radius: 4px;
		border: none;
		background: transparent;
		color: var(--muted);
		flex-shrink: 0;
	}

	.var-del:hover {
		background: var(--surface);
		color: var(--danger);
	}

	.action-footer {
		display: grid;
		grid-template-columns: repeat(6, minmax(0, 1fr));
		grid-auto-rows: 1fr;
		gap: 6px;
		flex-shrink: 0;
	}

	.action-footer .btn[aria-pressed='true'] {
		border-color: var(--text);
		background: var(--surface);
	}
	/* Focus is a mode switch, not a game action: tint it so it stands apart from the neutral buttons. */
	.action-footer .btn[data-testid='focus-toggle'] {
		border-color: color-mix(in srgb, var(--accent) 65%, transparent);
		background: var(--accent-soft);
		color: var(--accent);
	}
	.action-footer .btn[data-testid='focus-toggle']:hover:not(:disabled) {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--accent) 22%, transparent);
	}
	.action-footer .btn {
		grid-column: span 3;
		min-width: 0;
		min-height: 42px;
		font-size: 13px;
		padding: 6px 8px;
		border-radius: 6px;
	}
	.action-footer.go .btn,
	.action-footer .btn[data-testid='annotate-toggle'],
	.action-footer .btn[data-testid='flip'],
	.action-footer .btn[data-testid='mirror'] {
		grid-column: span 2;
		padding-left: 4px;
		padding-right: 4px;
		gap: 4px;
	}
	@media (max-width: 899px), (pointer: coarse) {
		.action-footer .btn {
			min-height: var(--btn-height-touch);
			padding: 8px 4px;
			gap: 5px;
		}
	}

	/* ---------- Post-Game Summary Overlay ---------- */
	.summary-overlay {
		.summary-overlay.celebrate-win {
			border: 2px solid color-mix(in srgb, #f59e0b 70%, var(--border));
			background:
				linear-gradient(color-mix(in srgb, #f59e0b 12%, transparent), transparent 45%),
				var(--card-surface);
		}
		.summary-overlay.celebrate-win .summary-title {
			color: #b45309;
		}
		:global(html[data-resolved-mode='dark']) .summary-overlay.celebrate-win .summary-title {
			color: #fbbf24;
		}
		position: absolute;
		right: 18px;
		bottom: 14px;
		width: 336px;
		z-index: 25;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 14px;
		box-shadow: 0 18px 40px rgba(15, 23, 42, 0.25);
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
		border-radius: 4px;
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
		text-align: center;
	}

	.promo-head {
		display: flex;
		justify-content: center;
		padding: 20px 20px 0;
	}

	.promo-modal .modal-body {
		display: flex;
		flex-direction: column;
		padding: 14px 20px 20px;
	}

	.promo-grid {
		margin-block: auto;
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
		border-radius: 6px;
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
	.play-panel.annotating
		> :is(:global(.picker.panel.panel), .opponent-block, .coach-section, .xq-guide) {
		display: none;
	}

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
			padding: 3px 8px;
			min-height: 46px;
		}
		.play-panel {
			height: auto;
			padding: 8px 10px;
			gap: 6px;
			border-radius: 8px;
		}
		.moves-card,
		.side-switch,
		.xq-guide,
		:global(.picker.panel.panel),
		.mode-switch,
		.opp-picker-btn,
		.opponent-block {
			display: none;
		}
		.opp-picker-btn {
			padding: 6px 8px;
		}
		/* Annotation mode keeps the move list and its prev/next steps reachable. */
		.play-panel.annotating .moves-card {
			display: flex;
			flex: none;
		}
		.play-panel.annotating .history-table {
			max-height: 64px;
		}
		.coach-section,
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
		.stage-row {
			--eval-gutter: 28px;
		}
		.stage-row.shogi-sides {
			--hand-gutter: 112px;
			gap: 6px;
		}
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
			font-size: 12px;
		}
	}

	/* Focus mode: the board area fills the screen. */
	.play-layout.focus {
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr);
		padding: 6px;
		gap: 0;
	}
	.play-layout.focus .play-panel,
	.play-layout.focus .opponent-wrap,
	.play-layout.focus .player-strip-shell,
	.play-layout.focus .evalbar {
		display: none;
	}
	.play-layout.focus .stage-row {
		--eval-gutter: 0px;
		gap: 0;
	}
	.play-layout.focus .stage-row.shogi-sides {
		gap: 8px;
	}
	/* Annotating in focus mode keeps only the drawing tools, beside the board. */
	.play-layout.focus:has(.play-panel.annotating) {
		grid-template-columns: minmax(0, 1fr) 240px;
		gap: 6px;
	}
	.play-layout.focus .play-panel.annotating {
		display: flex;
		align-self: center;
		height: auto;
		max-height: 100%;
		overflow-y: auto;
	}
	@media (min-width: 900px) {
		/* Stays below the turn label and upright toolbar on short screens. */
		.play-layout.focus .play-panel.annotating {
			align-self: end;
			max-height: calc(100% - var(--btn-icon-size) * 5 - 40px);
		}
	}
	.play-layout.focus .play-panel.annotating > :global(:not(.note-tools)) {
		display: none;
	}
	@media (max-width: 899px) {
		.play-layout.focus:has(.play-panel.annotating) {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: minmax(0, 1fr) auto;
		}
	}
	.focus-bar {
		position: absolute;
		top: calc(8px + env(safe-area-inset-top, 0px));
		right: calc(8px + env(safe-area-inset-right, 0px));
		z-index: 30;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 8px;
	}
	.focus-box {
		border-radius: 6px;
		border: 1px solid var(--border);
		background: color-mix(in srgb, var(--surface) 86%, transparent);
		color: var(--text);
		font-size: 12.5px;
		font-weight: 700;
	}
	.focus-turn {
		align-content: center;
		/* As tall as one button plus the toolbar's padding and border. */
		min-height: calc(var(--btn-icon-size) + 8px);
		padding: 0 10px;
		white-space: nowrap;
		max-width: 40vw;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.focus-tools {
		display: flex;
		gap: 2px;
		padding: 3px;
	}
	/* Wide screens have room beside the board, so the toolbar stands upright there. */
	@media (orientation: landscape) {
		.focus-tools {
			flex-direction: column;
		}
	}
	.focus-btn {
		position: relative;
		border-radius: 5px;
		border: none;
		background: transparent;
		color: var(--text);
		cursor: pointer;
	}
	.focus-btn:hover:not(:disabled) {
		background: var(--surface-hover);
	}
	.focus-btn[aria-pressed='true'] {
		background: var(--surface-hover);
		box-shadow: inset 0 0 0 2px var(--text);
	}
	.focus-btn:disabled {
		cursor: default;
	}
	/* Fade the icon, not the button, so its tooltip stays solid. */
	.focus-btn:disabled > :global(svg) {
		opacity: 0.4;
	}
	.focus-btn[aria-busy='true'] > :global(svg) {
		animation: focus-busy 900ms ease-in-out infinite alternate;
	}
	@keyframes focus-busy {
		to {
			opacity: 0.35;
		}
	}
	/* Tooltip under the row in portrait, left of the upright toolbar in landscape. */
	.focus-btn::after {
		content: attr(data-tip);
		position: absolute;
		top: calc(100% + 10px);
		right: 0;
		display: none;
		padding: 5px 9px;
		border-radius: 5px;
		background: var(--text);
		color: var(--surface);
		font-size: 12.5px;
		font-weight: 600;
		line-height: 1.4;
		white-space: nowrap;
		pointer-events: none;
	}
	@media (orientation: landscape) {
		.focus-btn::after {
			top: 50%;
			right: calc(100% + 10px);
			transform: translateY(-50%);
		}
	}
	.focus-btn:focus-visible::after {
		display: block;
	}
	@media (hover: hover) {
		.focus-btn:hover::after {
			display: block;
		}
	}

	.actions-scrim {
		display: none;
	}
	@media (max-width: 899px) {
		.play-layout:not(.focus) .play-panel:not(.annotating) {
			display: none;
		}
		.play-layout.actions-open:not(.focus) .play-panel:not(.annotating) {
			display: flex;
			position: fixed;
			left: 10px;
			right: 10px;
			bottom: calc(56px + env(safe-area-inset-bottom, 0px) + 8px);
			height: auto;
			padding: 0;
			border: 0;
			background: transparent;
			box-shadow: none;
			overflow: visible;
			z-index: 40;
			pointer-events: none;
		}
		.play-layout.actions-open:not(.focus) .play-panel:not(.annotating) .action-footer {
			pointer-events: auto;
		}
		.play-layout:not(.focus) .action-footer {
			display: none;
		}
		.play-layout.actions-open:not(.focus) .action-footer {
			display: grid;
			position: fixed;
			left: 10px;
			right: 10px;
			bottom: calc(56px + env(safe-area-inset-bottom, 0px) + 8px);
			z-index: 40;
			padding: 10px;
			border: 1px solid var(--border);
			border-radius: 8px;
			background: var(--surface);
			box-shadow: var(--shadow-lg);
			animation: actions-up 150ms ease;
		}
		.play-layout.actions-open .play-panel.annotating .action-footer {
			display: grid;
		}
		.actions-scrim {
			display: block;
			position: fixed;
			inset: 0;
			z-index: 35;
			border: 0;
			padding: 0;
			background: transparent;
		}
	}
	@keyframes actions-up {
		from {
			transform: translateY(12px);
			opacity: 0;
		}
		to {
			transform: translateY(0);
			opacity: 1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.play-layout.actions-open:not(.focus) .action-footer {
			animation: none;
		}
	}
</style>
