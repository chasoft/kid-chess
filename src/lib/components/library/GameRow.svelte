<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { i18n, t } from '#lib/i18n/index.svelte.js';
	import type { GameRef } from '#lib/library/records.js';
	import { records } from '#lib/library/records.svelte.js';
	import { gameTitle, timeAgo } from '#lib/library/view.js';

	let {
		gameRef: item,
		href,
		detail
	}: {
		gameRef: GameRef;
		href: string;
		detail: string;
	} = $props();

	const record = $derived(records.get(item.bookId, item.gameIndex));
	const number = $derived(item.gameIndex + 1);
	const tags = $derived(records.tags.filter((tag) => record?.tagIds.includes(tag.id)));
	const viewed = $derived(!!record?.viewCount);
</script>

<div class="row">
	<!-- eslint-disable svelte/no-navigation-without-resolve -->
	<a class="open" {href} data-testid={'library-game-row-' + item.gameIndex}>
		<span class={['dot', { viewed }]}>
			{#if viewed}<Icon name="check" size={13} />{:else}{number}{/if}
		</span>
		<span class="main">
			<span class="title">{gameTitle(item.info) || t('library.gameN', { n: number })}</span>
			<span class="sub">
				{#if record?.rating}
					<span class="stars" role="img" aria-label={t('library.stars', { n: record.rating })}>
						{'★'.repeat(record.rating)}
					</span>
				{/if}
				{#each tags as tag (tag.id)}<span class="tag">{tag.name}</span>{/each}
				{detail}
			</span>
		</span>
		{#if record?.viewCount && record.lastViewedAt}
			<span class="seen" data-testid="library-seen">
				<span class="count" title={t('library.views', { n: record.viewCount })}>
					<Icon name="eye" size={12} />
					{record.viewCount}×
				</span>
				<span>{timeAgo(record.lastViewedAt, Date.now(), i18n.locale)}</span>
			</span>
		{/if}
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
	<button
		type="button"
		class={['heart', { on: record?.favorite }]}
		aria-label={t('library.favorite')}
		aria-pressed={!!record?.favorite}
		data-testid={'library-fav-' + item.bookId + '-' + item.gameIndex}
		onclick={() => void records.toggleFavorite(item)}
	>
		<Icon name={record?.favorite ? 'heart-filled' : 'heart'} size={20} />
	</button>
</div>

<style>
	.row {
		display: flex;
		align-items: stretch;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface);
	}
	.open {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 56px;
		padding: 6px 4px 6px 10px;
		color: var(--text);
		text-decoration: none;
	}
	.dot {
		flex: none;
		width: 28px;
		height: 28px;
		display: grid;
		place-items: center;
		border: 2px solid var(--border);
		border-radius: 50%;
		font-size: 11px;
		font-weight: 800;
	}
	.dot.viewed {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	.main {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.title,
	.sub {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.title {
		font-size: 14px;
		font-weight: 700;
	}
	.sub {
		font-size: 12px;
		color: var(--muted);
	}
	.stars {
		color: #d97706;
		margin-right: 4px;
	}
	.tag {
		display: inline-block;
		margin-right: 4px;
		padding: 0 6px;
		border: 1px solid var(--border);
		border-radius: 10px;
	}
	.seen {
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		font-size: 11px;
		font-weight: 600;
		color: var(--muted);
	}
	.count {
		display: inline-flex;
		align-items: center;
		gap: 3px;
	}
	.heart {
		flex: none;
		width: 44px;
		display: grid;
		place-items: center;
		border: 0;
		border-radius: 8px;
		background: transparent;
		color: var(--muted);
	}
	.heart.on {
		color: var(--danger);
	}
</style>
