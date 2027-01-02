<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { trapDialog } from '#lib/dialog.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { MAX_TAG_LENGTH, type GameRef, type Rating } from '#lib/library/records.js';
	import { records } from '#lib/library/records.svelte.js';

	let {
		gameRef: item,
		prev,
		next
	}: {
		gameRef: GameRef;
		/** Links to the neighbouring games of the book, null at the ends. */
		prev: string | null;
		next: string | null;
	} = $props();

	const STARS: Rating[] = [1, 2, 3, 4, 5];
	const PRESETS = ['library.preset.study', 'library.preset.traps'] as const;

	const record = $derived(records.get(item.bookId, item.gameIndex));
	const tagCount = $derived(record?.tagIds.length ?? 0);
	const presets = $derived(
		PRESETS.map((k) => t(k)).filter(
			(name) => !records.tags.some((tag) => tag.name.toLowerCase() === name.toLowerCase())
		)
	);
	let editing = $state(false);
	let name = $state('');

	function add(e: SubmitEvent) {
		e.preventDefault();
		void records.addTag(item, name);
		name = '';
	}
</script>

<div class="marks" data-testid="library-marks">
	<button
		type="button"
		class={['icon', 'heart', { on: record?.favorite }]}
		aria-label={t('library.favorite')}
		aria-pressed={!!record?.favorite}
		data-testid="library-favorite"
		onclick={() => void records.toggleFavorite(item)}
	>
		<Icon name={record?.favorite ? 'heart-filled' : 'heart'} size={18} />
	</button>
	<div class="stars" role="group" aria-label={t('library.rating')}>
		{#each STARS as n (n)}
			{@const filled = n <= (record?.rating ?? 0)}
			<button
				type="button"
				class={['star', { on: filled }]}
				aria-label={t('library.stars', { n })}
				aria-pressed={record?.rating === n}
				data-testid={'library-star-' + n}
				onclick={() => void records.rate(item, n)}
			>
				<Icon name={filled ? 'star-filled' : 'star'} size={18} />
			</button>
		{/each}
	</div>
	<button type="button" class="tags" data-testid="library-tags" onclick={() => (editing = true)}>
		{t('library.tags')}{tagCount ? ` (${tagCount})` : ''}
	</button>
	<!-- eslint-disable svelte/no-navigation-without-resolve -->
	<span class="steps">
		<a
			class="icon"
			href={prev ?? undefined}
			aria-disabled={!prev}
			aria-label={t('library.prevGame')}
			title={t('library.prevGame')}
			data-sveltekit-replacestate
			data-testid="library-prev-game"
		>
			<Icon name="skip-back" size={14} />
		</a>
		<a
			class="icon"
			href={next ?? undefined}
			aria-disabled={!next}
			aria-label={t('library.nextGame')}
			title={t('library.nextGame')}
			data-sveltekit-replacestate
			data-testid="library-next-game"
		>
			<Icon name="skip-forward" size={14} />
		</a>
	</span>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
</div>

{#if editing}
	<div class="backdrop" role="presentation" onclick={() => (editing = false)}></div>
	<div
		class="dialog"
		role="dialog"
		aria-modal="true"
		aria-label={t('library.tags')}
		data-testid="library-tag-dialog"
		use:trapDialog={() => (editing = false)}
	>
		<h2>{t('library.tags')}</h2>
		<div class="chips">
			{#each records.tags as tag (tag.id)}
				{@const on = !!record?.tagIds.includes(tag.id)}
				<button
					type="button"
					class={['chip', { on }]}
					aria-pressed={on}
					onclick={() => void records.toggleTag(item, tag.id)}
				>
					{on ? '✓' : '+'}
					{tag.name}
				</button>
			{/each}
			{#each presets as preset (preset)}
				<button type="button" class="chip" onclick={() => void records.addTag(item, preset)}>
					+ {preset}
				</button>
			{/each}
		</div>
		<form onsubmit={add}>
			<input
				bind:value={name}
				maxlength={MAX_TAG_LENGTH}
				placeholder={t('library.newTag')}
				aria-label={t('library.tagName')}
				data-testid="library-new-tag"
			/>
			<button type="submit" class="btn" data-testid="library-add-tag">{t('library.add')}</button>
		</form>
		<button type="button" class="btn btn-primary" onclick={() => (editing = false)}>
			{t('library.done')}
		</button>
	</div>
{/if}

<style>
	.marks {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
	}
	.icon,
	.tags,
	.star {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 32px;
		min-width: 30px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text);
	}
	.tags {
		padding: 0 8px;
		font-size: 12px;
		font-weight: 700;
	}
	.heart.on {
		color: var(--danger);
	}
	.stars {
		display: flex;
	}
	.star {
		min-width: 24px;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--muted);
	}
	.star.on {
		color: #d97706;
	}
	.steps {
		display: flex;
		gap: 2px;
		margin-left: auto;
	}
	a[aria-disabled='true'] {
		opacity: 0.4;
	}
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 60;
		background: rgba(0, 0, 0, 0.4);
	}
	.dialog {
		position: fixed;
		z-index: 61;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		width: min(92vw, 360px);
		max-height: 80dvh;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 16px;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--surface);
		box-shadow: var(--shadow);
	}
	h2 {
		margin: 0;
		font-size: 16px;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.chip {
		min-height: 36px;
		padding: 0 12px;
		border: 1px solid var(--border);
		border-radius: 18px;
		background: var(--surface);
		color: var(--text);
		font-size: 13px;
		font-weight: 700;
	}
	.chip.on {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}
	form {
		display: flex;
		gap: 6px;
	}
	input {
		flex: 1;
		min-width: 0;
		padding: 0 10px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text);
		font-size: 16px;
	}
</style>
