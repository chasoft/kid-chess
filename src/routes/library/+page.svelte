<script lang="ts">
	import { moveKey, scrollMoveIntoView } from '#lib/move-navigation.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { config, setConfig } from '#lib/url-config.svelte.js';
	import { withParams } from '#lib/url-config.js';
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
	import { pieceSvg } from '#lib/board/piece-art.js';
	import { xiangqiPieceDataUrl } from '#lib/board/xiangqi-styles.js';
	import type { BoardState } from '#lib/board/renderer.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';
	import { loadBook, loadCatalog, listGames, readGame } from '#lib/library/books.js';
	import {
		BookError,
		SHELVES,
		type BookEntry,
		type GameInfo,
		type LibGame,
		type ShelfId
	} from '#lib/library/model.js';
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

	const SHELF_ICON: Record<ShelfId, 'book' | 'swords' | 'trophy' | 'star'> = {
		opening: 'book',
		middle: 'swords',
		endgame: 'trophy',
		selected: 'star'
	};

	const params = $derived(page.url.searchParams);
	const game = $derived<GameType>(
		params.get('game') === 'chess' || params.get('game') === 'xiangqi'
			? (params.get('game') as GameType)
			: config.game === 'chess'
				? 'chess'
				: 'xiangqi'
	);
	const shelf = $derived<ShelfId | null>(
		SHELVES.includes(params.get('shelf') as ShelfId) ? (params.get('shelf') as ShelfId) : null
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
	const books = $derived((catalog ?? []).filter((b) => b.game === game && b.shelf === shelf));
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
			selected: null,
			targets: [],
			lastMove: last ? { from: last.from, to: last.to } : lastFromPath(),
			checkedKing: g.checkedKing(),
			flipped: false,
			ply: path.length,
			over: false
		};
	});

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

	// Virtual game list: only rows near the viewport are rendered.
	const ROW = 56;
	let scrollTop = $state(0);
	let viewH = $state(600);
	const games = $derived(list.state === 'ready' ? list.value : []);
	const first = $derived(Math.max(0, Math.floor(scrollTop / ROW) - 6));
	const visible = $derived(games.slice(first, first + Math.ceil(viewH / ROW) + 12));

	function gameTitle(g: GameInfo): string {
		if (g.red || g.black) return (g.red || '?') + ' – ' + (g.black || '?');
		return g.title || t('library.gameN', { n: g.index + 1 });
	}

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
	const shelfName = (s: ShelfId) => t(('library.shelf.' + s) as MessageKey);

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
						ontap={noop}
						ondrop={noop}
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
					<a class="btn back" href={href({ g: null, path: null })} data-testid="library-back">
						<Icon name="arrow-left" size={14} />
						<span>{t('library.backToGames')}</span>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
					<strong class="panel-title" data-testid="library-reader-title">
						{list.state === 'ready' && list.value[gameIndex]
							? gameTitle(list.value[gameIndex])
							: book.title}
					</strong>
				</div>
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
					</div>
					{#if variations.length}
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
												class={['move-btn', { active: formatPath(cell.path) === formatPath(path) }]}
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
					<section class="comment" data-testid="library-comment" aria-label={t('library.comment')}>
						<h2>{t('library.comment')}</h2>
						<p data-testid="library-comment-text">{comment || t('library.noComment')}</p>
					</section>
				{/if}
			</aside>
		</div>
	{:else}
		<div class="browse page-body">
			<header class="browse-head">
				<h1 class="page-title"><Icon name="book" size={22} /><span>{t('library.title')}</span></h1>
				<div class="game-switch" role="group" aria-label={t('game.choose')}>
					{#each ['chess', 'xiangqi'] as g (g)}
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						<a
							class={['seg', { active: game === g }]}
							href={href({ game: g, book: null, g: null, path: null }, false)}
							aria-current={game === g ? 'true' : undefined}
							data-testid={'library-game-' + g}
						>
							<img
								src={g === 'chess'
									? 'data:image/svg+xml;charset=utf-8,' +
										encodeURIComponent(pieceSvg(config.pieces, 'wN') ?? '')
									: xiangqiPieceDataUrl(config.xqpieces, 'w', 'k')}
								alt=""
								width="36"
								height="36"
							/>
							<span>{g === 'chess' ? t('game.chess') : t('game.xiangqi')}</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/each}
				</div>
			</header>

			{#if bookId && shelf}
				<div class="crumb">
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a
						class="btn back"
						href={href({ book: null, g: null, path: null })}
						data-testid="library-back"
					>
						<Icon name="arrow-left" size={14} /><span>{shelfName(shelf)}</span>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
					<strong data-testid="library-book-title">{book?.title ?? ''}</strong>
				</div>
				{#if !book && catalog}
					<p class="state" data-testid="library-missing">{t('library.missingBook')}</p>
				{:else if list.state === 'loading'}
					<p class="state" data-testid="library-loading">
						<span class="dot-loader"></span>{t('library.loading')}
					</p>
				{:else if list.state === 'error'}
					<div class="state" data-testid="library-error" data-code={list.code}>
						<p>{list.code === 'unsupported' ? t('library.unsupported') : t('library.broken')}</p>
						<button type="button" class="btn" data-testid="library-retry" onclick={retry}>
							{t('library.retry')}
						</button>
					</div>
				{:else if games.length === 0}
					<p class="state" data-testid="library-no-games">{t('library.noGames')}</p>
				{:else}
					<div
						class="games"
						data-testid="library-games"
						data-count={games.length}
						bind:clientHeight={viewH}
						onscroll={(e) => (scrollTop = e.currentTarget.scrollTop)}
					>
						<div style:height={games.length * ROW + 'px'} class="games-space">
							{#each visible as g (g.index)}
								<!-- eslint-disable svelte/no-navigation-without-resolve -->
								<a
									class="game-row"
									style:top={g.index * ROW + 'px'}
									href={href({ g: String(g.index), path: null })}
									data-testid={'library-game-row-' + g.index}
								>
									<span class="game-index">{g.index + 1}</span>
									<span class="game-main">
										<span class="game-title">{gameTitle(g)}</span>
										{#if g.event || g.title}<span class="game-sub">
												{g.title && (g.red || g.black) ? g.title : g.event}
											</span>{/if}
									</span>
									<span class="game-result">{g.result}</span>
									<Icon name="chevron-right" size={16} />
								</a>
								<!-- eslint-enable svelte/no-navigation-without-resolve -->
							{/each}
						</div>
					</div>
				{/if}
			{:else if shelf}
				<div class="crumb">
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a class="btn back" href={href({ shelf: null, book: null })} data-testid="library-back">
						<Icon name="arrow-left" size={14} /><span>{t('library.title')}</span>
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
					<strong>{shelfName(shelf)}</strong>
				</div>
				{#if catalog && books.length === 0}
					<div class="empty" data-testid="library-empty-shelf">
						<Icon name={SHELF_ICON[shelf]} size={36} />
						<p>{t('library.emptyShelf')}</p>
					</div>
				{:else}
					<ul class="book-grid" data-testid="library-books">
						{#each books as b (b.id)}
							<li>
								<!-- eslint-disable svelte/no-navigation-without-resolve -->
								<a class="book" href={href({ book: b.id })} data-testid={'library-book-' + b.id}>
									<span class="book-cover"><Icon name="book" size={26} /></span>
									<span class="book-title">{b.title}</span>
								</a>
								<!-- eslint-enable svelte/no-navigation-without-resolve -->
							</li>
						{/each}
					</ul>
				{/if}
			{:else}
				<div class="shelves" data-testid="library-shelves">
					{#each SHELVES as s (s)}
						{@const count = (catalog ?? []).filter((b) => b.game === game && b.shelf === s).length}
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						<a
							class="shelf"
							href={href({ shelf: s, book: null, g: null, path: null })}
							data-testid={'library-shelf-' + s}
						>
							<span class="shelf-icon" data-shelf={s}><Icon name={SHELF_ICON[s]} size={28} /></span>
							<span class="shelf-name">{shelfName(s)}</span>
							<span class="shelf-count">
								{count === 0 ? t('library.noBooks') : t('library.bookCount', { n: count })}
							</span>
							<span class="shelf-board" aria-hidden="true"></span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/each}
				</div>
			{/if}
		</div>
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
	.browse {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
		overflow: hidden;
	}
	.browse-head {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		flex-shrink: 0;
	}
	.game-switch {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 6px;
		width: min(100%, 560px);
		padding: 6px;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background: var(--surface);
		box-shadow: var(--shadow);
	}
	.seg {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
		min-height: 60px;
		padding: 8px 16px;
		border-radius: 6px;
		font-weight: 800;
		font-size: 20px;
		color: var(--text);
		text-decoration: none;
	}
	.seg img {
		width: 36px;
		height: 36px;
		flex-shrink: 0;
	}
	.seg:hover:not(.active) {
		background: var(--surface-hover);
	}
	.seg.active {
		background: var(--accent);
		color: var(--accent-text);
	}
	@media (min-width: 900px) {
		.browse-head {
			margin: 4px 0 8px;
		}
		.browse-head h1 {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
	}
	@media (max-width: 899px) {
		.browse {
			padding: 16px 20px;
		}
		.seg {
			min-height: 52px;
			gap: 8px;
			padding: 6px 8px;
			font-size: 17px;
		}
		.seg img {
			width: 30px;
			height: 30px;
		}
	}
	.shelves {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 14px;
		align-content: start;
	}
	.shelf {
		position: relative;
		display: grid;
		grid-template-columns: auto 1fr;
		grid-template-rows: auto auto;
		column-gap: 12px;
		align-items: center;
		min-height: 120px;
		padding: 16px 16px 22px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		text-decoration: none;
	}
	.shelf-icon {
		grid-row: span 2;
		width: 52px;
		height: 52px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 6px;
		background: var(--accent-soft);
		color: var(--text);
	}
	.shelf-name {
		font-size: 17px;
		font-weight: 800;
	}
	.shelf-count {
		font-size: 13px;
		color: var(--muted);
		font-weight: 600;
	}
	.shelf-board {
		position: absolute;
		left: 10px;
		right: 10px;
		bottom: 8px;
		height: 6px;
		border-radius: 2px;
		background: var(--border);
	}
	.crumb {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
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
	.book-grid {
		list-style: none;
		margin: 0;
		padding: 0;
		overflow-y: auto;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: 12px;
	}
	.book {
		display: flex;
		flex-direction: column;
		gap: 6px;
		color: var(--text);
		text-decoration: none;
		font-weight: 700;
		font-size: 13px;
	}
	.book-cover {
		height: 120px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--accent-soft);
		color: var(--text);
	}
	.empty,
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
	.empty p {
		white-space: pre-line;
		text-wrap: balance;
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
	.games {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
	}
	.games-space {
		position: relative;
	}
	.game-row {
		position: absolute;
		left: 0;
		right: 0;
		height: 56px;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 0 12px;
		border-bottom: 1px solid var(--border);
		color: var(--text);
		text-decoration: none;
	}
	.game-index {
		min-width: 32px;
		color: var(--muted);
		font-weight: 700;
		font-size: 12px;
	}
	.game-main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.game-title,
	.game-sub {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.game-title {
		font-weight: 700;
		font-size: 14px;
	}
	.game-sub {
		font-size: 12px;
		color: var(--muted);
	}
	.game-result {
		font-weight: 700;
		font-size: 12px;
		color: var(--muted);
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
	.controls {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 6px;
	}
	.controls .btn {
		justify-content: center;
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
		.shelves {
			grid-template-columns: 1fr;
		}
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
	}
	@media (min-width: 900px) {
		.library .browse > :global(*) {
			width: 100%;
			max-width: var(--page-content-width);
			margin-inline: auto;
		}
	}

	.shelf-icon[data-shelf='opening'] {
		color: #15803d;
		background: #dcfce7;
	}
	.shelf-icon[data-shelf='middle'] {
		color: #c2410c;
		background: #ffedd5;
	}
	.shelf-icon[data-shelf='endgame'] {
		color: #6d28d9;
		background: #ede9fe;
	}
	.shelf-icon[data-shelf='selected'] {
		color: #b45309;
		background: #fef3c7;
	}
	:global(html[data-resolved-mode='dark']) .shelf-icon[data-shelf='opening'] {
		color: #86efac;
		background: rgba(22, 163, 74, 0.22);
	}
	:global(html[data-resolved-mode='dark']) .shelf-icon[data-shelf='middle'] {
		color: #fdba74;
		background: rgba(234, 88, 12, 0.22);
	}
	:global(html[data-resolved-mode='dark']) .shelf-icon[data-shelf='endgame'] {
		color: #c4b5fd;
		background: rgba(124, 58, 237, 0.25);
	}
	:global(html[data-resolved-mode='dark']) .shelf-icon[data-shelf='selected'] {
		color: #fcd34d;
		background: rgba(217, 119, 6, 0.22);
	}
	.stage :global(.board-host) {
		flex: 1;
		height: auto;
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
