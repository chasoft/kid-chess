<script lang="ts">
	import { moveKey, scrollMoveIntoView } from '#lib/move-navigation.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { config, setConfig } from '#lib/url-config.svelte.js';
	import { withParams } from '#lib/url-config.js';
	import ButtonGroup from '#lib/components/ButtonGroup.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import Board from '#lib/board/Board.svelte';
	import {
		clearNotes,
		removeNote,
		emptyNotes,
		pgnNotes,
		toggleNote,
		undoNote,
		type Mark,
		type Note,
		type NoteState
	} from '#lib/annotate/model.js';
	import { loadAnnotateTools, noteTool } from '#lib/annotate/session.svelte.js';
	import type { BoardState } from '#lib/board/renderer.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import Browse from '#lib/components/library/Browse.svelte';
	import GameMarks from '#lib/components/library/GameMarks.svelte';
	import type { GameRef } from '#lib/library/records.js';
	import { records } from '#lib/library/records.svelte.js';
	import { gameTitle } from '#lib/library/view.js';
	import { app } from '#lib/app.svelte.js';
	import { untrack } from 'svelte';
	import type { GameType } from '#lib/types.js';
	import { playSound } from '#lib/sound.js';
	import { loadBook, loadCatalog, listGames, readGame } from '#lib/library/books.js';
	import { BookError, type BookEntry, type GameInfo, type LibGame } from '#lib/library/model.js';
	import {
		formatPath,
		lastPath,
		moveRows,
		nextPath,
		nodeAt,
		parsePath,
		positionAt,
		prevPath,
		siblingsAt
	} from '#lib/library/tree.js';

	const params = $derived(page.url.searchParams);
	const game = $derived<GameType>(
		params.get('game') === 'chess' || params.get('game') === 'xiangqi'
			? (params.get('game') as GameType)
			: config.game === 'chess'
				? 'chess'
				: 'xiangqi'
	);
	const bookId = $derived(params.get('book'));
	const gameIndex = $derived.by(() => {
		const raw = params.get('g');
		return raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
	});
	const pathParam = $derived(params.get('path'));

	function href(patch: Record<string, string | null>, keepGame = true): string {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local copy, never reactive
		const p = new URLSearchParams(params.toString());
		if (keepGame) p.set('game', game);
		for (const [k, v] of Object.entries(patch)) {
			if (v === null) p.delete(k);
			else p.set(k, v);
		}
		return withParams(resolve('/library'), p);
	}

	function go(patch: Record<string, string | null>, replace = false) {
		void goto(resolve(href(patch) as '/'), { replaceState: replace, reset: false });
	}

	let catalog = $state<BookEntry[] | null>(null);
	$effect(() => {
		void loadCatalog().then((c) => (catalog = c));
	});
	const book = $derived((catalog ?? []).find((b) => b.id === bookId && b.game === game) ?? null);

	type Load<T> =
		| { state: 'loading' }
		| { state: 'error'; code: 'broken' | 'unsupported' }
		| { state: 'ready'; value: T };
	let list = $state<Load<GameInfo[]>>({ state: 'loading' });
	let loadedBook = '';
	let bytes: Uint8Array | null = null;
	let attempt = $state(0);

	$effect(() => {
		const b = book;
		void attempt;
		if (!b) {
			loadedBook = '';
			bytes = null;
			return;
		}
		if (loadedBook === b.id && list.state !== 'error') return;
		loadedBook = b.id;
		list = { state: 'loading' };
		void (async () => {
			try {
				const data = await loadBook(b);
				const games = await listGames(b.game, data);
				if (loadedBook !== b.id) return;
				bytes = data;
				list = { state: 'ready', value: games };
			} catch (e) {
				if (loadedBook !== b.id) return;
				list = { state: 'error', code: e instanceof BookError ? e.code : 'broken' };
			}
		})();
	});

	let reader = $state<Load<LibGame>>({ state: 'loading' });
	let readerKey = '';
	$effect(() => {
		const b = book;
		const gi = gameIndex;
		const ready = list.state === 'ready';
		void attempt;
		if (!b || gi === null || !ready || !bytes) return;
		const key = b.id + ':' + gi;
		if (readerKey === key && reader.state !== 'error') return;
		readerKey = key;
		reader = { state: 'loading' };
		const data = bytes;
		void readGame(b.game, data, gi).then(
			(g) => {
				if (readerKey === key) reader = { state: 'ready', value: g };
			},
			(e) => {
				if (readerKey === key)
					reader = { state: 'error', code: e instanceof BookError ? e.code : 'broken' };
			}
		);
	});

	function retry() {
		loadedBook = '';
		readerKey = '';
		attempt++;
	}

	const libGame = $derived(reader.state === 'ready' ? reader.value : null);
	const path = $derived(libGame ? nodeAt(libGame, parsePath(pathParam)).path : []);
	const position = $derived(libGame && book ? positionAt(book.game, libGame, path) : null);
	const current = $derived(libGame ? nodeAt(libGame, path).node : null);
	const comment = $derived(
		libGame ? (path.length ? (current?.comment ?? '') : libGame.comment) : ''
	);
	const rows = $derived(libGame && book ? moveRows(book.game, libGame, path) : []);
	const variations = $derived.by(() => {
		if (!libGame || !path.length) return [];
		const sibs = siblingsAt(libGame, path);
		return sibs.length > 1 ? sibs.map((m, i) => ({ label: m.label, i })) : [];
	});

	// Interactive Puzzle Solve Mode: auto-on for `kind: 'puzzle'` books, toggleable on any game.
	let solveOverride = $state<boolean | null>(null);
	let solveSelected = $state<string | null>(null);
	let solveHint = $state<0 | 1 | 2>(0);
	let solveStatus = $state<'ask' | 'wrong' | 'good' | 'solved'>('ask');
	let replyTimer: ReturnType<typeof setTimeout> | null = null;

	function clearReplyTimer() {
		if (replyTimer) {
			clearTimeout(replyTimer);
			replyTimer = null;
		}
	}

	$effect(() => {
		void bookId;
		void gameIndex;
		solveOverride = null;
		solveSelected = null;
		solveHint = 0;
		solveStatus = 'ask';
		clearReplyTimer();
		return () => clearReplyTimer();
	});

	const canSolve = $derived(!!libGame && libGame.moves.length > 0);
	const solving = $derived(canSolve && (solveOverride ?? book?.kind === 'puzzle'));
	const startSide = $derived(
		libGame && book ? positionAt(book.game, libGame, []).board.turn() : 'w'
	);
	const expectedMoves = $derived(
		!libGame ? [] : path.length === 0 ? libGame.moves : (current?.children ?? [])
	);
	const soundOn = $derived(app.active?.soundEnabled ?? true);

	const solveTargets = $derived.by(() => {
		if (!solving || !position || !solveSelected || solveStatus === 'solved') return [];
		return position.board
			.legalMovesFrom(solveSelected)
			.map((m) => ({ to: m.to, capture: m.capture }));
	});

	const solveHintArrow = $derived.by(() => {
		if (!solving || solveHint < 2 || !expectedMoves.length) return null;
		const uci = expectedMoves[0].uci;
		if (uci.length < 4) return null;
		return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
	});

	const board = $derived.by((): BoardState | null => {
		if (!position || !book) return null;
		const g = position.board;
		const last = g.history().at(-1);
		return {
			gameType: book.game,
			files: g.files,
			ranks: g.ranks,
			intersections: g.intersections,
			pieces: g.pieces(),
			selected: solving ? solveSelected : null,
			targets: solving ? solveTargets : [],
			lastMove: last ? { from: last.from, to: last.to } : lastFromPath(),
			checkedKing: g.checkedKing(),
			flipped: solving && startSide === 'b',
			hintArrow: solveHintArrow,
			ply: path.length,
			over: solving && solveStatus === 'solved'
		};
	});

	function matchUci(played: string, target: string): boolean {
		const a = played.toLowerCase();
		const b = target.toLowerCase();
		if (a === b) return true;
		return a.slice(0, 4) === b.slice(0, 4) && (!b[4] || !a[4] || a[4] === b[4]);
	}

	function trySolveMove(from: string, to: string) {
		if (!solving || !position || !libGame || solveStatus === 'solved') return;
		const g = position.board;
		const legal = g.legalMoves().filter((m) => m.from === from && m.to === to);
		if (!legal.length) return;

		let matchIdx = -1;
		for (let i = 0; i < expectedMoves.length; i++) {
			if (legal.some((m) => matchUci(m.uci, expectedMoves[i].uci))) {
				matchIdx = i;
				break;
			}
		}

		if (matchIdx === -1) {
			solveStatus = 'wrong';
			solveSelected = null;
			playSound('draw', soundOn);
			return;
		}

		const nextP = [...path, matchIdx];
		const node = expectedMoves[matchIdx];
		solveSelected = null;
		solveHint = 0;
		setPath(nextP);

		if (!node.children.length) {
			solveStatus = 'solved';
			playSound('win', soundOn);
			if (gameRef) void records.addView(gameRef);
			return;
		}

		solveStatus = 'good';
		playSound('move', soundOn);
		clearReplyTimer();
		replyTimer = setTimeout(() => {
			replyTimer = null;
			const replyNode = node.children[0];
			const afterReply = [...nextP, 0];
			setPath(afterReply);
			if (!replyNode.children.length) {
				solveStatus = 'solved';
				playSound('win', soundOn);
				if (gameRef) void records.addView(gameRef);
			} else {
				solveStatus = 'ask';
				playSound('move', soundOn);
			}
		}, 350);
	}

	function onBoardTap(square: string) {
		if (!solving || !position || solveStatus === 'solved') return;
		const g = position.board;
		if (solveSelected) {
			if (solveSelected === square) {
				solveSelected = null;
				return;
			}
			if (g.legalMovesFrom(solveSelected).some((m) => m.to === square)) {
				trySolveMove(solveSelected, square);
				return;
			}
		}
		const p = g.pieceAt(square);
		if (p && p.side === g.turn() && g.legalMovesFrom(square).length) {
			solveSelected = square;
			playSound('select', soundOn);
		} else {
			solveSelected = null;
		}
	}

	function onBoardDrop(from: string, to: string) {
		if (!solving || from === to || solveStatus === 'solved') return;
		trySolveMove(from, to);
	}

	function toggleSolveMode() {
		clearReplyTimer();
		const next = !solving;
		solveOverride = next;
		solveSelected = null;
		solveHint = 0;
		solveStatus = 'ask';
		if (next) setPath([]);
	}

	function askSolveHint() {
		if (!expectedMoves.length) return;
		const uci = expectedMoves[0].uci;
		if (solveHint === 0) {
			solveHint = 1;
			solveSelected = uci.slice(0, 2);
		} else {
			solveHint = 2;
			solveSelected = uci.slice(0, 2);
		}
		playSound('select', soundOn);
	}

	function retryPuzzle() {
		clearReplyTimer();
		solveSelected = null;
		solveHint = 0;
		solveStatus = 'ask';
		setPath([]);
	}

	function lastFromPath() {
		if (!current) return null;
		const uci = current.uci;
		return { from: uci.slice(0, 2), to: uci.slice(2, 4) };
	}

	const setPath = (p: number[]) => go({ path: p.length ? formatPath(p) : null }, true);
	function step(kind: 'first' | 'prev' | 'next' | 'last') {
		if (!libGame) return;
		if (kind === 'first') setPath([]);
		else if (kind === 'prev') {
			const p = prevPath(path);
			if (p) setPath(p);
		} else if (kind === 'next') {
			const p = nextPath(libGame, path);
			if (p) setPath(p);
		} else setPath(lastPath(libGame, path));
	}
	let movesEl = $state<HTMLOListElement | null>(null);
	$effect(() => {
		void path;
		void rows;
		scrollMoveIntoView(movesEl, '.move-btn.active, .var-chip.active', path.length === 0);
	});

	function onMovesKey(e: KeyboardEvent) {
		if (!libGame || !rows.length) return;
		const key = moveKey(e, movesEl);
		if (!key) return;
		e.preventDefault();
		step(key);
	}

	const atStart = $derived(path.length === 0);
	const atEnd = $derived(libGame ? nextPath(libGame, path) === null : true);

	/** Count a view once the game has stayed open this long, so a wrong tap does not count. */
	const VIEW_AFTER_MS = 5000;

	$effect(() => {
		if (app.loaded) void records.load(records.profileId);
	});

	const gameRef = $derived.by((): GameRef | null => {
		if (!book || gameIndex === null || list.state !== 'ready') return null;
		const info = list.value[gameIndex];
		if (!info) return null;
		const { title, red, black, result, event } = info;
		return {
			bookId: book.id,
			gameIndex,
			game: book.game,
			info: { title, red, black, result, event }
		};
	});
	const viewing = $derived(
		app.loaded && gameRef && reader.state === 'ready'
			? records.profileId + '/' + gameRef.bookId + ':' + gameRef.gameIndex
			: null
	);
	$effect(() => {
		if (!viewing) return;
		const ref = untrack(() => gameRef!);
		const timer = window.setTimeout(() => void records.addView(ref), VIEW_AFTER_MS);
		return () => window.clearTimeout(timer);
	});

	const title = $derived(
		gameRef ? gameTitle(gameRef.info) || t('library.gameN', { n: gameRef.gameIndex + 1 }) : ''
	);
	const neighbour = (step: number) => {
		const i = (gameIndex ?? 0) + step;
		return list.state === 'ready' && i >= 0 && i < list.value.length
			? href({ g: String(i), path: null })
			: null;
	};

	const noop = () => {};

	// Book arrows/marks from PGN, plus drawings made while reading (kept until another game opens).
	let noteState = $state.raw<NoteState>(emptyNotes());
	$effect(() => {
		void bookId;
		void gameIndex;
		noteState = emptyNotes();
	});
	let AnnotateTools = $state.raw<Awaited<ReturnType<typeof loadAnnotateTools>>['default'] | null>(
		null
	);
	const annotate = $derived(config.annotate);
	$effect(() => {
		if (annotate && !AnnotateTools)
			void loadAnnotateTools().then((m) => (AnnotateTools = m.default));
	});
	const noteKey = $derived('p' + formatPath(path));
	const currentNotes = $derived.by((): readonly Note[] => {
		if (!libGame) return [];
		const own = noteState.book[noteKey] as Note[] | undefined;
		if (own) return own;
		const src = path.length ? current : libGame;
		return src ? pgnNotes(src.arrows, src.squares) : [];
	});
	function editNotes(change: (s: NoteState) => NoteState) {
		// Materialize the book notes first so edits start from what is shown.
		const base = noteState.book[noteKey]
			? noteState
			: { ...noteState, book: { ...noteState.book, [noteKey]: [...currentNotes] } };
		noteState = change(base);
	}
	const noteArrow = (from: string, to: string) =>
		editNotes((s) => toggleNote(s, noteKey, { kind: 'arrow', from, to, color: noteTool.color }));
	const noteMark = (square: string, mark: Mark) =>
		editNotes((s) => toggleNote(s, noteKey, { kind: 'mark', square, mark, color: noteTool.color }));
	const noteRemove = (note: Note, afterFirstTap: boolean) =>
		editNotes((s) => removeNote(s, noteKey, note, afterFirstTap));
	const HEADERS = [
		'Title',
		'Event',
		'Site',
		'Date',
		'Round',
		'White',
		'Red',
		'Black',
		'Result',
		'Opening'
	] as const;
	/** Known headers with a real value; PGN writes unknown ones as ? or ????.??.??. */
	const shownHeaders = (headers: Record<string, string>) =>
		HEADERS.map((k) => [k, headers[k] ?? ''] as const).filter(([, v]) => /[^?.*\s-]/.test(v));
</script>

<svelte:head><title>{t('library.title')} · aChess</title></svelte:head>

<div class="library" data-testid="library-page">
	{#if book && gameIndex !== null}
		<!-- Reader -->
		<div class="reader" data-testid="library-reader" data-ply={path.length}>
			<div class="stage" data-testid="library-stage">
				{#if board}<Board
						{board}
						ontap={solving ? onBoardTap : noop}
						ondrop={solving ? onBoardDrop : noop}
						notes={currentNotes}
						{annotate}
						noteColor={noteTool.color}
						noteMark={noteTool.mark}
						onnotearrow={noteArrow}
						onnotemark={noteMark}
						onnoteremove={noteRemove}
					/>{/if}
			</div>
			<aside class={['panel', { annotating: annotate }]}>
				<div class="panel-head">
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a
						class="btn back"
						href={href({ g: null, path: null, ...(params.has('shelf') ? {} : { book: null }) })}
						data-testid="library-back"
					>
						<Icon name="arrow-left" size={14} />
						<span>{t('library.backToGames')}</span>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
					<strong class="panel-title" data-testid="library-reader-title">
						{title || book.title}
					</strong>
				</div>
				{#if gameRef}
					<GameMarks {gameRef} prev={neighbour(-1)} next={neighbour(1)} />
				{/if}
				{#if reader.state === 'loading' || list.state === 'loading'}
					<p class="state" data-testid="library-loading">
						<span class="dot-loader"></span>{t('library.loading')}
					</p>
				{:else if reader.state === 'error' || list.state === 'error'}
					{@const code =
						reader.state === 'error' ? reader.code : list.state === 'error' ? list.code : 'broken'}
					<div class="state" data-testid="library-error" data-code={code}>
						<p>{code === 'unsupported' ? t('library.unsupported') : t('library.broken')}</p>
						<button type="button" class="btn" data-testid="library-retry" onclick={retry}>
							{t('library.retry')}
						</button>
					</div>
				{:else if libGame}
					<dl class="headers" data-testid="library-headers">
						{#each shownHeaders(libGame.headers) as [k, v] (k)}
							<div>
								<dt>{t(`library.header.${k}`)}</dt>
								<dd>{v}</dd>
							</div>
						{/each}
					</dl>
					<ButtonGroup label={t('replay.controls')}>
						<button
							type="button"
							class="btn"
							data-testid="library-first"
							aria-label={t('replay.first')}
							onclick={() => step('first')}
							disabled={atStart}
						>
							<Icon name="skip-back" size={15} />
						</button>
						<button
							type="button"
							class="btn"
							data-testid="library-prev"
							aria-label={t('replay.prev')}
							onclick={() => step('prev')}
							disabled={atStart}
						>
							<Icon name="arrow-left" size={15} />
						</button>
						<button
							type="button"
							class="btn"
							data-testid="library-next"
							aria-label={t('replay.next')}
							onclick={() => step('next')}
							disabled={atEnd}
						>
							<Icon name="arrow-right" size={15} />
						</button>
						<button
							type="button"
							class="btn"
							data-testid="library-last"
							aria-label={t('replay.last')}
							onclick={() => step('last')}
							disabled={atEnd}
						>
							<Icon name="skip-forward" size={15} />
						</button>
						<button
							type="button"
							class="btn note-toggle"
							data-testid="annotate-toggle"
							aria-pressed={annotate}
							aria-label={t('note.title')}
							title={t('note.title')}
							onclick={() => void setConfig({ annotate: !annotate })}
						>
							<Icon name="pencil" size={15} />
						</button>
						{#if canSolve}
							<button
								type="button"
								class="btn note-toggle"
								data-testid="library-solve-toggle"
								aria-pressed={solving}
								aria-label={t('library.solveMode')}
								title={t('library.solveMode')}
								onclick={toggleSolveMode}
							>
								<Icon name="sparkles" size={15} />
							</button>
						{/if}
					</ButtonGroup>
					{#if solving}
						<section class="puzzle-box" data-testid="library-puzzle" data-status={solveStatus}>
							<p class="puzzle-prompt">
								{t('library.solvePrompt', {
									side:
										book.game === 'xiangqi'
											? t(startSide === 'w' ? 'skills.side.red' : 'skills.side.black')
											: t(startSide === 'w' ? 'skills.side.white' : 'skills.side.black')
								})}
							</p>
							{#if solveStatus === 'wrong'}
								<p class="puzzle-msg warn" role="status">{t('drill.tryAgain')}</p>
							{:else if solveStatus === 'good'}
								<p class="puzzle-msg info" role="status">{t('library.solveKeepGoing')}</p>
							{:else if solveStatus === 'solved'}
								<p class="puzzle-msg ok" role="status">{t('library.solveDone')}</p>
							{/if}
							<div class="puzzle-actions">
								{#if solveStatus === 'solved'}
									{#if neighbour(1)}
										<!-- eslint-disable svelte/no-navigation-without-resolve -->
										<a
											class="btn btn-primary"
											data-testid="library-puzzle-next"
											href={neighbour(1)}
										>
											<span>{t('library.nextPuzzle')}</span>
											<Icon name="arrow-right" size={15} />
										</a>
										<!-- eslint-enable svelte/no-navigation-without-resolve -->
									{/if}
									<button type="button" class="btn" onclick={retryPuzzle}>
										{t('library.solveAgain')}
									</button>
								{:else}
									<button
										type="button"
										class="btn"
										data-testid="library-puzzle-hint"
										onclick={askSolveHint}
									>
										<Icon name="hint" size={14} />
										<span>{t('drill.hint')}</span>
									</button>
									<button
										type="button"
										class="btn"
										data-testid="library-puzzle-solution"
										onclick={toggleSolveMode}
									>
										<Icon name="eye" size={14} />
										<span>{t('library.showSolution')}</span>
									</button>
								{/if}
							</div>
						</section>
					{/if}
					{#if !solving && variations.length}
						<div class="vars" data-testid="library-variations">
							<span class="vars-label">{t('library.variations')}</span>
							{#each variations as v (v.i)}
								<button
									type="button"
									class={['var-chip', { active: path[path.length - 1] === v.i }]}
									data-testid={'library-var-' + v.i}
									onclick={() => setPath([...path.slice(0, -1), v.i])}
								>
									{v.label}
								</button>
							{/each}
						</div>
					{/if}
					{#if annotate && AnnotateTools}
						<AnnotateTools
							bind:color={noteTool.color}
							bind:mark={noteTool.mark}
							canUndo={noteState.undo.length > 0}
							canClear={currentNotes.length > 0}
							onundo={() => editNotes(undoNote)}
							onclear={() => editNotes((s) => clearNotes(s, noteKey))}
						/>
					{/if}
					{#if !solving}
						<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
						<ol
							class="moves"
							bind:this={movesEl}
							data-testid="library-moves"
							tabindex={rows.length ? 0 : undefined}
							aria-label={t('play.moves')}
							onkeydown={onMovesKey}
						>
							{#each rows as row (row.n + ':' + (row.w?.label ?? '') + (row.b?.label ?? ''))}
								<li class="move-row">
									<span class="move-num">{row.n}.</span>
									{#each ['w', 'b'] as side (side)}
										{@const cell = side === 'w' ? row.w : row.b}
										<span class="move-cell">
											{#if cell}
												<button
													type="button"
													class={[
														'move-btn',
														{ active: formatPath(cell.path) === formatPath(path) }
													]}
													data-testid={'library-move-' + formatPath(cell.path)}
													onclick={() => setPath(cell.path)}
												>
													{cell.label}{#if cell.comment}<span class="c-dot" aria-hidden="true"
														></span>{/if}
												</button>
											{/if}
										</span>
									{/each}
								</li>
								{#each row.vars as v, vi (vi)}
									<li class="var-row" data-testid="library-var-row">
										<span class="var-arrow">↳</span>
										{#each v.moves as m (formatPath(m.path))}
											<button
												type="button"
												class="var-chip"
												data-testid={'library-alt-' + formatPath(m.path)}
												onclick={() => setPath(m.path)}
											>
												{m.n}{m.side === 'b' ? '…' : '.'}
												{m.label}
											</button>
										{/each}
									</li>
								{/each}
							{/each}
						</ol>
					{/if}
					<section class="comment" data-testid="library-comment" aria-label={t('library.comment')}>
						<h2>{t('library.comment')}</h2>
						<p data-testid="library-comment-text">{comment || t('library.noComment')}</p>
					</section>
				{/if}
			</aside>
		</div>
	{:else}
		<Browse {game} {catalog} {params} {list} {href} {go} {retry} />
	{/if}
</div>

<style>
	.library {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	.puzzle-box {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 10px 12px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	.puzzle-prompt {
		margin: 0;
		font-size: 13.5px;
		font-weight: 800;
		line-height: 1.4;
	}
	.puzzle-msg {
		margin: 0;
		padding: 7px 10px;
		border-radius: 6px;
		font-size: 13px;
		font-weight: 800;
	}
	.puzzle-msg.ok {
		background: rgba(21, 128, 61, 0.14);
		color: #14532d;
	}
	.puzzle-msg.warn {
		background: rgba(220, 38, 38, 0.12);
		color: #7f1d1d;
	}
	.puzzle-msg.info {
		background: rgba(29, 78, 216, 0.1);
		color: #1e3a8a;
	}
	:global(html[data-resolved-mode='dark']) .puzzle-msg.ok {
		background: rgba(74, 222, 128, 0.16);
		color: #86efac;
	}
	:global(html[data-resolved-mode='dark']) .puzzle-msg.warn {
		background: rgba(248, 113, 113, 0.16);
		color: #fca5a5;
	}
	:global(html[data-resolved-mode='dark']) .puzzle-msg.info {
		background: rgba(147, 197, 253, 0.14);
		color: #bfdbfe;
	}
	.puzzle-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.puzzle-actions .btn {
		flex: 1 1 110px;
		justify-content: center;
		text-decoration: none;
	}
	.btn {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 6px 10px;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		font-weight: 700;
		font-size: 13px;
		text-decoration: none;
	}
	.btn:disabled {
		opacity: 0.45;
	}
	.state {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 10px;
		padding: 28px 16px;
		color: var(--muted);
		font-weight: 700;
		text-align: center;
	}
	.state p {
		margin: 0;
	}
	.dot-loader {
		width: 18px;
		height: 18px;
		border-radius: 50%;
		border: 3px solid var(--border);
		border-top-color: var(--accent);
	}
	.reader {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: minmax(0, 1fr) 336px;
		gap: 14px;
		padding: 12px 16px;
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
		gap: 8px;
		min-height: 0;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 12px;
		overflow: hidden;
	}
	.panel-head {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.panel-title {
		font-size: 14px;
		font-weight: 800;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.headers {
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 4px 12px;
		font-size: 12px;
	}
	.headers div {
		display: flex;
		gap: 4px;
	}
	.headers dt {
		color: var(--muted);
		font-weight: 700;
	}
	.headers dd {
		margin: 0;
		font-weight: 700;
	}
	.panel :global(.btn-group > .btn) {
		min-height: 34px;
	}
	.vars {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
	}
	.vars-label {
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
	}
	.moves {
		list-style: none;
		margin: 0;
		padding: 4px;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		border-radius: 8px;
		background: var(--bg);
		border: 1px solid var(--border);
	}
	.moves:focus-visible,
	.moves:has(:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: -2px;
	}
	.move-row {
		display: grid;
		grid-template-columns: 32px 1fr 1fr;
		align-items: center;
	}
	.move-num {
		color: var(--muted);
		font-size: 12px;
		font-weight: 700;
		text-align: right;
		padding-right: 6px;
	}
	.move-btn {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 4px 8px;
		border-radius: 6px;
		border: 1px solid transparent;
		background: transparent;
		font-size: 13px;
		font-weight: 700;
		color: var(--text);
	}
	.move-btn.active {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.c-dot {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: currentColor;
	}
	.var-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		padding: 2px 4px 2px 32px;
	}
	.var-arrow {
		color: var(--muted);
	}
	.var-chip {
		padding: 3px 7px;
		border-radius: 4px;
		border: 1px solid var(--border);
		background: var(--surface);
		font-size: 12px;
		font-weight: 700;
		color: var(--text);
	}
	.var-chip.active {
		border-color: var(--accent);
		background: var(--accent);
		color: var(--accent-text);
	}
	.comment {
		flex: 0 0 30%;
		min-height: 72px;
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 8px 10px;
		background: var(--surface-2);
	}
	.comment h2 {
		margin: 0 0 4px;
		font-size: 12px;
		color: var(--muted);
	}
	.comment p {
		margin: 0;
		font-size: 13.5px;
		line-height: 1.45;
		white-space: pre-wrap;
	}
	@media (max-width: 899px) {
		.reader {
			grid-template-columns: 1fr;
			grid-template-rows: minmax(0, 1.3fr) minmax(0, 1fr);
			padding: 6px 8px;
			gap: 6px;
		}
		.panel {
			border-radius: 8px;
			padding: 8px;
		}
		.headers {
			display: none;
		}
		.comment {
			flex-basis: 24%;
			min-height: 56px;
		}
	}
	@media (min-width: 900px) {
		.library > :global(.browse:not(.fluid)) {
			width: 100%;
			max-width: var(--page-content-width);
			margin-inline: auto;
		}
	}

	.stage :global(.board-host) {
		flex: 1;
		height: auto;
	}
	.note-toggle[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: var(--text);
	}

	/* Annotation mode: the drawing tools take the top of the side panel. */
	.panel.annotating > :global(.note-tools) {
		order: -1;
	}
	.panel.annotating > :not(:global(.note-tools), .moves, :global(.btn-group)) {
		display: none;
	}
	.panel.annotating > :global(.btn-group) {
		order: 2;
	}
</style>
