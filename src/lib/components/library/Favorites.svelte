<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { BookEntry } from '#lib/library/model.js';
	import { MAX_TAG_LENGTH } from '#lib/library/records.js';
	import { records } from '#lib/library/records.svelte.js';
	import { PAGE_SIZE, pageCount } from '#lib/library/view.js';
	import type { GameType } from '#lib/types.js';
	import type { Snippet } from 'svelte';
	import GameRow from './GameRow.svelte';
	import Pager from './Pager.svelte';

	let {
		game,
		books,
		tab,
		tagId,
		page,
		go,
		gameHref,
		bookCard
	}: {
		game: GameType;
		books: BookEntry[];
		tab: 'games' | 'books';
		tagId: string | null;
		page: number;
		go: (patch: Record<string, string | null>, replace?: boolean) => void;
		gameHref: (bookId: string, index: number) => string;
		bookCard: Snippet<[BookEntry]>;
	} = $props();

	let sort = $state<'rating' | 'viewed'>('rating');
	let minRating = $state(0);

	const byId = $derived(new Map(books.map((b) => [b.id, b] as const)));
	const favorites = $derived(
		[...records.records.values()].filter((r) => r.favorite && r.game === game && byId.has(r.bookId))
	);
	const tag = $derived(records.tags.find((x) => x.id === tagId) ?? null);
	const shown = $derived(
		favorites
			.filter((r) => (!tag || r.tagIds.includes(tag.id)) && r.rating >= minRating)
			.sort((a, b) =>
				sort === 'viewed'
					? (b.lastViewedAt ?? 0) - (a.lastViewedAt ?? 0)
					: b.rating - a.rating || (b.lastViewedAt ?? 0) - (a.lastViewedAt ?? 0)
			)
	);
	const pages = $derived(pageCount(shown.length));
	const current = $derived(Math.min(page, pages - 1));
	const favoriteBooks = $derived(books.filter((b) => records.books.get(b.id)?.favorite));

	// Writable: follows the chosen tag until the player types.
	let name = $derived(tag?.name ?? '');
	let armed = $derived.by(() => {
		void tagId;
		return false;
	});
	let taken = $derived.by(() => {
		void tagId;
		return false;
	});

	async function rename(e: SubmitEvent) {
		e.preventDefault();
		if (tag) taken = !(await records.renameTag(tag.id, name));
	}

	async function remove() {
		if (!tag) return;
		if (!armed) {
			armed = true;
			return;
		}
		await records.deleteTag(tag.id);
		go({ tag: null, page: null }, true);
	}

	const setTab = (value: 'games' | 'books') =>
		go({ tab: value === 'books' ? value : null, tag: null, page: null }, true);
</script>

<div class="tabs" role="group" aria-label={t('library.tab')}>
	<button
		type="button"
		class={['chip', { on: tab === 'games' }]}
		aria-pressed={tab === 'games'}
		data-testid="library-tab-games"
		onclick={() => setTab('games')}
	>
		{t('library.tabGames')}
	</button>
	<button
		type="button"
		class={['chip', { on: tab === 'books' }]}
		aria-pressed={tab === 'books'}
		data-testid="library-tab-books"
		onclick={() => setTab('books')}
	>
		{t('library.tabBooks')}
	</button>
</div>

{#if tab === 'books'}
	{#if favoriteBooks.length}
		<div class="grid">
			{#each favoriteBooks as b (b.id)}{@render bookCard(b)}{/each}
		</div>
	{:else}
		<p class="none">{t('library.noFavoriteBooks')}</p>
	{/if}
{:else}
	<div class="tagrow" data-testid="library-tagrow">
		<button
			type="button"
			class={['chip', { on: !tag }]}
			aria-pressed={!tag}
			data-testid="library-tag-all"
			onclick={() => go({ tag: null, page: null }, true)}
		>
			{t('library.all')}
			{favorites.length}
		</button>
		{#each records.tags as x (x.id)}
			<button
				type="button"
				class={['chip', { on: tag?.id === x.id }]}
				aria-pressed={tag?.id === x.id}
				data-testid="library-tag-chip"
				onclick={() => go({ tag: x.id, page: null }, true)}
			>
				{x.name}
				{favorites.filter((r) => r.tagIds.includes(x.id)).length}
			</button>
		{/each}
	</div>

	{#if tag}
		<form class="tools" onsubmit={rename}>
			<input bind:value={name} maxlength={MAX_TAG_LENGTH} aria-label={t('library.tagName')} />
			<button type="submit" class="btn">{t('library.rename')}</button>
			<button
				type="button"
				class="btn btn-danger"
				data-testid="library-delete-tag"
				onclick={remove}
			>
				<Icon name="trash" size={14} />
				{armed ? t('library.deleteAgain') : t('library.deleteTag')}
			</button>
			{#if taken}<span class="warn" role="alert">{t('library.nameTaken')}</span>{/if}
		</form>
	{/if}

	<div class="tools">
		<select
			bind:value={sort}
			aria-label={t('library.sort')}
			onchange={() => go({ page: null }, true)}
		>
			<option value="rating">{t('library.topRated')}</option>
			<option value="viewed">{t('library.lastViewed')}</option>
		</select>
		<select
			bind:value={minRating}
			aria-label={t('library.rating')}
			onchange={() => go({ page: null }, true)}
		>
			<option value={0}>{t('library.anyRating')}</option>
			{#each [3, 4, 5] as n (n)}
				<option value={n}>{t('library.starsUp', { n })}</option>
			{/each}
		</select>
	</div>

	{#if shown.length}
		<div class="rows" data-testid="library-favorites" data-count={shown.length}>
			{#each shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE) as r (r.bookId + ':' + r.gameIndex)}
				<GameRow
					gameRef={r}
					href={gameHref(r.bookId, r.gameIndex)}
					detail={byId.get(r.bookId)!.title + ' · ' + t('library.gameN', { n: r.gameIndex + 1 })}
				/>
			{/each}
		</div>
		{#if pages > 1}
			<Pager page={current} count={pages} onpage={(p) => go({ page: String(p) }, true)} />
		{/if}
	{:else}
		<p class="none" data-testid="library-no-favorites">{t('library.noFavorites')}</p>
	{/if}
{/if}

<style>
	.tabs,
	.tools,
	.tagrow {
		display: flex;
		gap: 6px;
		align-items: center;
	}
	.tools {
		flex-wrap: wrap;
	}
	.tagrow {
		overflow-x: auto;
		flex-shrink: 0;
		padding-bottom: 2px;
	}
	.chip {
		flex: none;
		min-height: 36px;
		padding: 0 14px;
		border: 1px solid var(--border);
		border-radius: 18px;
		background: var(--surface);
		color: var(--text);
		font-size: 13px;
		font-weight: 700;
		white-space: nowrap;
	}
	.chip.on {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	input,
	select {
		min-height: 36px;
		min-width: 0;
		padding: 0 10px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text);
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
	.none {
		margin: 0;
		padding: 24px 12px;
		color: var(--muted);
		font-weight: 700;
		text-align: center;
	}
	.warn {
		color: var(--danger);
		font-size: 12px;
		font-weight: 700;
	}
</style>
