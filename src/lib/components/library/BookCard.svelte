<script lang="ts">
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
	import type { BookEntry } from '#lib/library/model.js';

	let {
		book,
		href,
		number,
		viewed,
		total
	}: {
		book: BookEntry;
		href: string;
		/** Place of the book on its shelf, shown on the cover. */
		number: number;
		viewed: number;
		total: number;
	} = $props();
</script>

<!-- eslint-disable svelte/no-navigation-without-resolve -->
<a class="book" {href} data-testid={'library-book-' + book.id}>
	<span class="cover" data-shelf={book.shelf}>
		<span class="cover-top">
			<small>{book.level ? t(('library.level.' + book.level) as MessageKey) : ''}</small>
			{#if book.kind === 'puzzle'}
				<span class="kind-badge">{t('library.puzzleBadge')}</span>
			{/if}
		</span>
		<b>{number}</b>
	</span>
	<span class="title">{book.title}</span>
	{#if viewed && total}
		<span class="progress" role="img" aria-label={t('library.viewed', { n: viewed, total })}>
			<i style:width={Math.min(100, (viewed / total) * 100) + '%'}></i>
		</span>
	{/if}
</a>

<!-- eslint-enable svelte/no-navigation-without-resolve -->

<style>
	.book {
		display: flex;
		flex-direction: column;
		gap: 5px;
		color: var(--text);
		text-decoration: none;
		font-size: 12px;
		font-weight: 700;
		line-height: 1.3;
	}
	.cover {
		height: 128px;
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		padding: 8px;
		border-radius: 4px 10px 10px 4px;
		border-left: 6px solid rgba(0, 0, 0, 0.25);
		color: #fff;
	}
	.cover-top {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 4px;
	}
	.kind-badge {
		padding: 1px 6px;
		border-radius: 999px;
		background: rgba(0, 0, 0, 0.35);
		font-size: 10px;
		font-weight: 800;
		white-space: nowrap;
	}
	.cover b {
		font-size: 24px;
	}
	.cover[data-shelf='opening'] {
		background: #15803d;
	}
	.cover[data-shelf='middle'] {
		background: #c2410c;
	}
	.cover[data-shelf='endgame'] {
		background: #6d28d9;
	}
	.cover[data-shelf='selected'] {
		background: #b45309;
	}
	.progress {
		height: 5px;
		border-radius: 3px;
		background: var(--border);
		overflow: hidden;
	}
	.progress i {
		display: block;
		height: 100%;
		background: var(--accent);
	}
</style>
