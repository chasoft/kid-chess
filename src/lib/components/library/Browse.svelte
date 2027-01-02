<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { pieceSvg } from '#lib/board/piece-art.js';
	import { xiangqiPieceDataUrl } from '#lib/board/xiangqi-styles.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
	import {
		LEVELS,
		SHELVES,
		type BookEntry,
		type GameInfo,
		type ShelfId
	} from '#lib/library/model.js';
	import type { GameRef } from '#lib/library/records.js';
	import { records } from '#lib/library/records.svelte.js';
	import { storedLibraryFluid, storeLibraryFluid } from '#lib/library/width.js';
	import { loadCounts, loadIndex, type BookIndex } from '#lib/library/search-index.js';
	import { fold, gameTitle, matcher, PAGE_SIZE, pageCount } from '#lib/library/view.js';
	import { config } from '#lib/url-config.svelte.js';
	import type { GameType } from '#lib/types.js';
	import BookCard from './BookCard.svelte';
	import Favorites from './Favorites.svelte';
	import GameRow from './GameRow.svelte';
	import Pager from './Pager.svelte';

	type ListState =
		| { state: 'loading' }
		| { state: 'error'; code: 'broken' | 'unsupported' }
		| { state: 'ready'; value: GameInfo[] };

	let {
		game,
		catalog,
		params,
		list,
		href,
		go,
		retry
	}: {
		game: GameType;
		catalog: BookEntry[] | null;
		params: Pick<URLSearchParams, 'get'>;
		/** Games of the open book. */
		list: ListState;
		href: (patch: Record<string, string | null>, keepGame?: boolean) => string;
		go: (patch: Record<string, string | null>, replace?: boolean) => void;
		retry: () => void;
	} = $props();

	const SHELF_ICON: Record<ShelfId, 'book' | 'swords' | 'trophy' | 'star'> = {
		opening: 'book',
		middle: 'swords',
		endgame: 'trophy',
		selected: 'star'
	};
	const shelfName = (s: ShelfId) => t(('library.shelf.' + s) as MessageKey);
	const CLEAR = {
		view: null,
		tab: null,
		tag: null,
		shelf: null,
		book: null,
		g: null,
		path: null,
		page: null,
		q: null
	};

	const shelf = $derived<ShelfId | null>(
		SHELVES.includes(params.get('shelf') as ShelfId) ? (params.get('shelf') as ShelfId) : null
	);
	const bookId = $derived(params.get('book'));
	const view = $derived(params.get('view') === 'fav' ? 'fav' : null);
	const query = $derived((params.get('q') ?? '').trim());
	const pageParam = $derived.by(() => {
		const raw = params.get('page');
		return raw !== null && /^\d+$/.test(raw) ? Number(raw) : null;
	});
	const section = $derived(query ? null : view ? 'fav' : (shelf ?? (bookId ? null : 'home')));

	const books = $derived((catalog ?? []).filter((b) => b.game === game));
	const book = $derived(books.find((b) => b.id === bookId) ?? null);
	const shelves = $derived(
		Object.fromEntries(SHELVES.map((s) => [s, books.filter((b) => b.shelf === s)])) as Record<
			ShelfId,
			BookEntry[]
		>
	);

	let counts = $state.raw<Record<string, number>>({});
	$effect(() => {
		void loadCounts().then((c) => (counts = c));
	});

	const viewed = $derived.by(() => {
		const out: Record<string, number> = {};
		for (const r of records.records.values())
			if (r.viewCount) out[r.bookId] = (out[r.bookId] ?? 0) + 1;
		return out;
	});

	// Wide screens can drop the page width limit.
	let fluid = $state(storedLibraryFluid());
	function toggleWidth() {
		fluid = !fluid;
		storeLibraryFluid(fluid);
	}

	// ---- Home ----
	const recent = $derived(
		[...records.records.values()]
			.filter((r) => r.lastViewedAt && books.some((b) => b.id === r.bookId))
			.sort((a, b) => b.lastViewedAt! - a.lastViewedAt!)
			.slice(0, 4)
	);
	const last = $derived(recent[0] ?? null);
	const lastBook = $derived(last ? (books.find((b) => b.id === last.bookId) ?? null) : null);
	const openGame = (id: string, index: number) =>
		href({ book: id, g: String(index), path: null, shelf: null });

	// ---- Shelf ----
	let level = $state('all');
	let status = $state('all');
	let sort = $state('number');
	let limit = $derived.by(() => {
		void shelf;
		void game;
		return 24;
	});
	const statusOf = (b: BookEntry) =>
		!viewed[b.id] ? 'new' : viewed[b.id] >= (counts[b.id] ?? Infinity) ? 'done' : 'reading';
	const shelfBooks = $derived.by(() => {
		if (!shelf) return [];
		const found = shelves[shelf].filter(
			(b) => (level === 'all' || b.level === level) && (status === 'all' || statusOf(b) === status)
		);
		return sort === 'title'
			? found.sort((a, b) => fold(a.title).localeCompare(fold(b.title)))
			: found;
	});
	const hasLevels = $derived(!!shelf && shelves[shelf].some((b) => b.level));

	// ---- Open book ----
	const games = $derived(list.state === 'ready' ? list.value : []);
	const firstNew = $derived.by(() => {
		if (!book) return 0;
		const i = games.findIndex((g) => !records.get(book.id, g.index)?.viewCount);
		return i < 0 ? 0 : i;
	});
	const pages = $derived(pageCount(games.length));
	const bookPage = $derived(Math.min(pageParam ?? Math.floor(firstNew / PAGE_SIZE), pages - 1));
	const bookViewed = $derived(book ? (viewed[book.id] ?? 0) : 0);
	const ref = (b: BookEntry, index: number, info: GameRef['info']): GameRef => ({
		bookId: b.id,
		gameIndex: index,
		game: b.game,
		info
	});
	const infoOf = (g: GameInfo): GameRef['info'] => ({
		title: g.title,
		red: g.red,
		black: g.black,
		result: g.result,
		event: g.event
	});
	const detailOf = (info: GameRef['info']) =>
		[info.red || info.black ? info.title || info.event : info.event, info.result]
			.filter((v) => v && v !== '*')
			.join(' · ');

	// ---- Search ----
	// Writable: follows the URL (back button) and takes what is typed.
	let typed = $derived(params.get('q') ?? '');
	let timer = 0;
	function onsearch() {
		window.clearTimeout(timer);
		const value = typed;
		timer = window.setTimeout(() => go({ ...CLEAR, q: value.trim() ? value : null }, true), 250);
	}
	let index = $state.raw<{ game: GameType; data: BookIndex | null } | null>(null);
	$effect(() => {
		const g = game;
		if (query) void loadIndex(g).then((data) => (index = { game: g, data }));
	});
	const haystack = $derived.by(() => {
		if (!index?.data || index.game !== game) return [];
		const out: { book: BookEntry; index: number; info: GameRef['info']; text: string }[] = [];
		for (const b of books) {
			(index.data[b.id] ?? []).forEach(([title, red, black, result, event], i) => {
				const info = { title, red, black, result, event };
				const text = fold([title, red, black, event, b.title].join(' '));
				out.push({ book: b, index: i, info, text });
			});
		}
		return out;
	});
	const foundBooks = $derived.by(() => {
		const hit = matcher(query);
		return query ? books.filter((b) => hit(b.title + ' ' + (b.author ?? ''))) : [];
	});
	const foundGames = $derived.by(() => {
		if (!query) return [];
		const hit = matcher(query);
		const names = new Map(records.tags.map((x) => [x.id, x.name]));
		return haystack.filter((h) => {
			const tags = records.get(h.book.id, h.index)?.tagIds.map((id) => names.get(id)) ?? [];
			return hit(tags.length ? h.text + ' ' + tags.join(' ') : h.text);
		});
	});
	let found = $derived.by(() => {
		void query;
		return 20;
	});

	const pieceImage = (g: GameType) =>
		g === 'chess'
			? 'data:image/svg+xml;charset=utf-8,' +
				encodeURIComponent(pieceSvg(config.pieces, 'wN') ?? '')
			: xiangqiPieceDataUrl(config.xqpieces, 'w', 'k');
</script>

{#snippet card(b: BookEntry)}
	<BookCard
		book={b}
		href={href({ book: b.id, shelf: b.shelf, page: null })}
		number={shelves[b.shelf].findIndex((x) => x.id === b.id) + 1}
		viewed={viewed[b.id] ?? 0}
		total={counts[b.id] ?? 0}
	/>
{/snippet}

{#snippet empty(s: ShelfId)}
	<div class="empty" data-testid="library-empty-shelf">
		<Icon name={SHELF_ICON[s]} size={36} />
		<p>{t('library.emptyShelf')}</p>
	</div>
{/snippet}

<div class={['browse page-body', { fluid }]}>
	<h1 class="sr-title">{t('library.title')}</h1>
	<div class="top">
		<input
			type="search"
			bind:value={typed}
			oninput={onsearch}
			placeholder={t('library.search')}
			aria-label={t('library.searchLabel')}
			data-testid="library-search"
		/>
		<div class="game-switch" role="group" aria-label={t('game.choose')}>
			{#each ['chess', 'xiangqi'] as const as g (g)}
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a
					class={['seg', { active: game === g }]}
					href={href({ game: g, book: null, g: null, path: null, page: null, tag: null }, false)}
					aria-current={game === g ? 'true' : undefined}
					data-testid={'library-game-' + g}
				>
					<img src={pieceImage(g)} alt="" width="26" height="26" />
					<span>{g === 'chess' ? t('game.chess') : t('game.xiangqi')}</span>
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{/each}
		</div>
		<button
			type="button"
			class="width-toggle"
			aria-pressed={fluid}
			aria-label={t('library.fullWidth')}
			title={t('library.fullWidth')}
			data-testid="library-width-toggle"
			onclick={toggleWidth}
		>
			<Icon name={fluid ? 'width-fixed' : 'width-fluid'} size={20} />
		</button>
	</div>

	<nav class="sections" aria-label={t('library.title')}>
		<!-- eslint-disable svelte/no-navigation-without-resolve -->
		<a class={{ active: section === 'home' }} href={href(CLEAR)} data-testid="library-nav-home">
			<Icon name="book" size={16} /><span>{t('library.home')}</span>
		</a>
		{#each SHELVES as s (s)}
			<a
				class={{ active: section === s }}
				href={href({ ...CLEAR, shelf: s })}
				data-testid={'library-shelf-' + s}
			>
				<Icon name={SHELF_ICON[s]} size={16} /><span>{shelfName(s)}</span>
			</a>
		{/each}
		<a
			class={{ active: section === 'fav' }}
			href={href({ ...CLEAR, view: 'fav' })}
			data-testid="library-nav-fav"
		>
			<Icon name="heart" size={16} /><span>{t('library.favorites')}</span>
		</a>
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</nav>

	<div class="view" data-testid="library-view">
		{#if bookId}
			<!-- eslint-disable svelte/no-navigation-without-resolve -->
			<a
				class="btn back"
				href={href({ book: null, page: null, shelf: view || query ? null : shelf })}
				data-testid="library-back"
			>
				<Icon name="arrow-left" size={14} />
				<span>
					{view ? t('library.favorites') : query || !shelf ? t('library.title') : shelfName(shelf)}
				</span>
			</a>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{#if !book}
				{#if catalog}
					<p class="state" data-testid="library-missing">{t('library.missingBook')}</p>
				{/if}
			{:else}
				<header class="book-head">
					<span class="tile" data-shelf={book.shelf}>
						<Icon name={SHELF_ICON[book.shelf]} size={28} />
					</span>
					<div class="book-info">
						<h2 data-testid="library-book-title">{book.title}</h2>
						<small>
							{[book.author, book.level ? t(('library.level.' + book.level) as MessageKey) : '']
								.filter(Boolean)
								.join(' · ')}
						</small>
						{#if games.length}
							<small data-testid="library-progress">
								{t('library.viewed', { n: bookViewed, total: games.length })}
							</small>
							<!-- eslint-disable svelte/no-navigation-without-resolve -->
							<a
								class="btn btn-primary"
								href={href({ g: String(firstNew), path: null })}
								data-testid="library-continue"
							>
								{bookViewed
									? t('library.resume', { n: firstNew + 1 })
									: t('library.start', { n: firstNew + 1 })}
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{/if}
					</div>
					<button
						type="button"
						class={['heart', { on: records.books.get(book.id)?.favorite }]}
						aria-label={t('library.favoriteBook')}
						aria-pressed={!!records.books.get(book.id)?.favorite}
						data-testid="library-favorite-book"
						onclick={() => void records.toggleBook(book.id)}
					>
						<Icon
							name={records.books.get(book.id)?.favorite ? 'heart-filled' : 'heart'}
							size={22}
						/>
					</button>
				</header>
				{#if list.state === 'loading'}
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
					{#if pages > 1}
						<Pager
							page={bookPage}
							count={pages}
							range={(p) => p * PAGE_SIZE + 1 + '–' + Math.min((p + 1) * PAGE_SIZE, games.length)}
							onpage={(p) => go({ page: String(p) }, true)}
						/>
					{/if}
					<div class="rows" data-testid="library-games" data-count={games.length}>
						{#each games.slice(bookPage * PAGE_SIZE, (bookPage + 1) * PAGE_SIZE) as g (g.index)}
							<GameRow
								gameRef={ref(book, g.index, infoOf(g))}
								href={href({ g: String(g.index), path: null, page: String(bookPage) })}
								detail={detailOf(infoOf(g))}
							/>
						{/each}
					</div>
				{/if}
			{/if}
		{:else if query}
			<h2>{t('library.booksFound', { n: foundBooks.length })}</h2>
			{#if foundBooks.length}
				<div class="strip">
					{#each foundBooks.slice(0, 30) as b (b.id)}{@render card(b)}{/each}
				</div>
			{/if}
			<h2>{t('library.gamesFound', { n: foundGames.length })}</h2>
			{#if index && !index.data}
				<p class="state">{t('library.noIndex')}</p>
			{:else if !index}
				<p class="state"><span class="dot-loader"></span></p>
			{:else if !foundGames.length}
				<p class="state" data-testid="library-no-match">{t('library.noMatch')}</p>
			{/if}
			<div class="rows" data-testid="library-results">
				{#each foundGames.slice(0, found) as h (h.book.id + ':' + h.index)}
					<GameRow
						gameRef={ref(h.book, h.index, h.info)}
						href={openGame(h.book.id, h.index)}
						detail={h.book.title + ' · ' + t('library.gameN', { n: h.index + 1 })}
					/>
				{/each}
			</div>
			{#if foundGames.length > found}
				<button type="button" class="btn" onclick={() => (found += 20)}>{t('library.more')}</button>
			{/if}
		{:else if view}
			<Favorites
				{game}
				{books}
				tab={params.get('tab') === 'books' ? 'books' : 'games'}
				tagId={params.get('tag')}
				page={pageParam ?? 0}
				{go}
				gameHref={openGame}
				bookCard={card}
			/>
		{:else if shelf}
			<h2>{shelfName(shelf)}</h2>
			{#if catalog && shelves[shelf].length === 0}
				{@render empty(shelf)}
			{:else}
				<div class="filters">
					{#if hasLevels}
						<select bind:value={level} aria-label={t('library.level')}>
							<option value="all">{t('library.level.all')}</option>
							{#each LEVELS as l (l)}
								<option value={l}>{t(('library.level.' + l) as MessageKey)}</option>
							{/each}
						</select>
					{/if}
					<select bind:value={status} aria-label={t('library.status')}>
						<option value="all">{t('library.status.all')}</option>
						<option value="new">{t('library.status.new')}</option>
						<option value="reading">{t('library.status.reading')}</option>
						<option value="done">{t('library.status.done')}</option>
					</select>
					<select bind:value={sort} aria-label={t('library.sort')}>
						<option value="number">{t('library.sort.number')}</option>
						<option value="title">{t('library.sort.title')}</option>
					</select>
					<small>{t('library.bookCount', { n: shelfBooks.length })}</small>
				</div>
				<div class="grid" data-testid="library-books">
					{#each shelfBooks.slice(0, limit) as b (b.id)}{@render card(b)}{/each}
				</div>
				{#if catalog && !shelfBooks.length}
					<p class="state">{t('library.noMatch')}</p>
				{/if}
				{#if shelfBooks.length > limit}
					<button type="button" class="btn" onclick={() => (limit += 24)}>
						{t('library.more')}
					</button>
				{/if}
			{/if}
		{:else}
			{#if last && lastBook}
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a
					class="continue"
					href={openGame(last.bookId, last.gameIndex)}
					data-testid="library-continue"
				>
					<span class="tile" data-shelf={lastBook.shelf}>
						<Icon name={SHELF_ICON[lastBook.shelf]} size={28} />
					</span>
					<span class="book-info">
						<small>{t('library.continue')}</small>
						<strong>{lastBook.title}</strong>
						<small>
							{gameTitle(last.info) || t('library.gameN', { n: last.gameIndex + 1 })}
						</small>
					</span>
					<Icon name="play" size={20} />
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
				<h2>{t('library.recent')}</h2>
				<div class="rows" data-testid="library-recent">
					{#each recent.slice(0, 3) as r (r.bookId + ':' + r.gameIndex)}
						<GameRow
							gameRef={r}
							href={openGame(r.bookId, r.gameIndex)}
							detail={(books.find((b) => b.id === r.bookId)?.title ?? '') +
								' · ' +
								t('library.gameN', { n: r.gameIndex + 1 })}
						/>
					{/each}
				</div>
			{/if}
			{#each SHELVES as s (s)}
				<section data-testid={'library-home-' + s}>
					<div class="section-head">
						<h2>{shelfName(s)}</h2>
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						{#if shelves[s].length}
							<a href={href({ ...CLEAR, shelf: s })}>
								{t('library.seeAll', { n: shelves[s].length })}
							</a>
						{/if}
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</div>
					{#if shelves[s].length}
						<div class="strip">
							{#each shelves[s].slice(0, 10) as b (b.id)}{@render card(b)}{/each}
						</div>
					{:else if catalog}
						<p class="none">{t('library.noBooks')}</p>
					{/if}
				</section>
			{/each}
		{/if}
	</div>
</div>

<style>
	.browse {
		flex: 1;
		min-height: 0;
		display: grid;
		grid-template-columns: 180px minmax(0, 1fr);
		grid-template-rows: auto minmax(0, 1fr);
		grid-template-areas: 'nav top' 'nav view';
		gap: 12px 16px;
		overflow: hidden;
	}
	.sr-title {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}
	.top {
		grid-area: top;
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	input[type='search'] {
		flex: 1;
		min-width: 160px;
		min-height: 44px;
		padding: 0 16px;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background: var(--surface);
		color: var(--text);
		font-size: 16px;
	}
	.game-switch {
		display: flex;
		gap: 4px;
		padding: 3px;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background: var(--surface);
	}
	.seg {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 4px 10px;
		border-radius: 7px;
		font-size: 13px;
		font-weight: 800;
		color: var(--text);
		text-decoration: none;
	}
	.seg img {
		width: 26px;
		height: 26px;
	}
	.seg.active {
		background: var(--accent);
		color: var(--accent-text);
	}
	.width-toggle {
		display: none;
		place-items: center;
		width: 44px;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background: var(--surface);
		color: var(--text);
	}
	/* Narrower than this, the page already fills the window. */
	@media (min-width: 1100px) {
		.width-toggle {
			display: grid;
		}
	}
	.sections {
		grid-area: nav;
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-height: 0;
		overflow-y: auto;
	}
	.sections a {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: 40px;
		padding: 0 10px;
		border-radius: 8px;
		font-size: 13px;
		font-weight: 700;
		color: var(--text);
		text-decoration: none;
	}
	.sections a.active {
		background: var(--accent);
		color: var(--accent-text);
	}
	.view {
		grid-area: view;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding-bottom: 8px;
	}
	.view > :global(*) {
		flex-shrink: 0;
	}
	h2 {
		margin: 4px 0 0;
		font-size: 16px;
	}
	small {
		color: var(--muted);
		font-size: 12px;
		font-weight: 600;
	}
	.rows {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
		gap: 6px;
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
		gap: 12px;
	}
	.strip {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 104px;
		gap: 10px;
		overflow-x: auto;
		padding-bottom: 4px;
	}
	.section-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 8px;
	}
	.section-head a {
		color: var(--accent);
		font-size: 13px;
		font-weight: 700;
	}
	.none {
		margin: 0;
		color: var(--muted);
		font-size: 13px;
		font-weight: 600;
	}
	.filters {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
	}
	select {
		min-height: 36px;
		padding: 0 8px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text);
	}
	.back {
		align-self: flex-start;
	}
	.continue,
	.book-head {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		color: var(--text);
		text-decoration: none;
	}
	.book-info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
	}
	.book-info h2 {
		margin: 0;
	}
	.tile {
		flex: none;
		width: 56px;
		height: 56px;
		display: grid;
		place-items: center;
		border-radius: 8px;
		color: #fff;
		background: #15803d;
	}
	.tile[data-shelf='middle'] {
		background: #c2410c;
	}
	.tile[data-shelf='endgame'] {
		background: #6d28d9;
	}
	.tile[data-shelf='selected'] {
		background: #b45309;
	}
	.heart {
		align-self: flex-start;
		width: 40px;
		height: 40px;
		display: grid;
		place-items: center;
		border: 0;
		background: transparent;
		color: var(--muted);
	}
	.heart.on {
		color: var(--danger);
	}
	.empty,
	.state {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		margin: 0;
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
	@media (max-width: 899px) {
		.browse {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: auto auto minmax(0, 1fr);
			grid-template-areas: 'top' 'nav' 'view';
			gap: 8px;
			padding: 10px 12px;
		}
		.sections {
			flex-direction: row;
			overflow-x: auto;
			scrollbar-width: none;
		}
		.sections a {
			flex: none;
			border: 1px solid var(--border);
			background: var(--surface);
		}
		.seg span {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
		.grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 8px;
		}
	}
</style>
