<script lang="ts">
	import { formatScore, type Score } from '#lib/engine/types.js';
	import { explainScore } from '#lib/eval-bar.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';

	/** `score` is from this player's point of view. */
	let {
		score,
		game,
		over,
		testid
	}: { score: Score | null; game: GameType; over: boolean; testid: string } = $props();

	const uid = $props.id();
	const text = $derived(formatScore(score));
	const tone = $derived(text === '0.0' ? 'even' : text.startsWith('-') ? 'behind' : 'ahead');
	const label = $derived(t('play.evaluation') + ': ' + text);
	const unit = $derived(
		game === 'go' || game === 'xiangqi' || game === 'checkers' || game === 'othello'
			? game
			: 'chess'
	);
	const meaning = $derived.by(() => {
		const info = explainScore(score, over);
		const values = { n: info.amount };
		if (info.kind === 'even') return t('evalTip.even');
		if (info.kind === 'won') return t('evalTip.won');
		if (info.kind === 'lost') return t('evalTip.lost');
		if (info.kind === 'winning') return t('evalTip.winning');
		if (info.kind === 'losing') return t('evalTip.losing');
		if (info.kind === 'mating') return t('evalTip.mating', values);
		if (info.kind === 'mated') return t('evalTip.mated', values);
		const lead = t(`evalTip.unit.${unit}`, values);
		return t(info.kind === 'ahead' ? 'evalTip.ahead' : 'evalTip.behind', { lead });
	});

	let open = $state(false);
	/** A click keeps the tip open after the mouse leaves. */
	let pinned = false;
	let badge: HTMLButtonElement | undefined = $state();

	function close() {
		open = false;
		pinned = false;
	}

	/** The badge sits inside a clickable player strip; its events must not reach it. */
	function onclick(event: MouseEvent) {
		event.stopPropagation();
		if (pinned) return close();
		pinned = true;
		open = true;
	}

	function onpointerenter(event: PointerEvent) {
		if (event.pointerType === 'mouse') open = true;
	}

	function onpointerleave(event: PointerEvent) {
		if (event.pointerType === 'mouse' && !pinned) open = false;
	}

	/** Show above or below the badge, kept on screen, with the arrow on the badge. */
	function place(node: HTMLElement) {
		// Re-place when the score changes while the tip is open.
		void meaning;
		try {
			node.showPopover();
		} catch {
			// Already showing, or no popover support: position: fixed still works.
		}
		if (!badge) return;
		const at = badge.getBoundingClientRect();
		const width = node.offsetWidth;
		const height = node.offsetHeight;
		const gap = 10;
		const middle = at.left + at.width / 2;
		const left = Math.max(8, Math.min(middle - width / 2, window.innerWidth - width - 8));
		const above = at.bottom + gap + height > window.innerHeight - 8;
		node.style.left = left + 'px';
		node.style.top = (above ? at.top - gap - height : at.bottom + gap) + 'px';
		node.style.setProperty('--arrow', middle - left + 'px');
		node.dataset.side = above ? 'above' : 'below';
	}
</script>

<svelte:window
	onresize={close}
	onkeydown={(event: KeyboardEvent) => {
		if (event.key === 'Escape') close();
	}}
	onpointerdown={(event: PointerEvent) => {
		const target = event.target as Element;
		if (open && !badge?.contains(target) && !target.closest('#' + uid)) close();
	}}
/>

<button
	type="button"
	class={['eval-badge', tone]}
	data-testid={testid}
	data-score={text}
	aria-label={label}
	aria-expanded={open}
	aria-describedby={open ? uid : undefined}
	bind:this={badge}
	{onclick}
	{onpointerenter}
	{onpointerleave}
	onblur={close}
>
	{text}
</button>

{#if open}
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
	<div
		id={uid}
		class="eval-tip"
		role="tooltip"
		popover="manual"
		data-testid="eval-tip"
		onclick={(event) => event.stopPropagation()}
		{@attach place}
	>
		<strong>{t('evalTip.title')}</strong>
		<p>{meaning}</p>
		<p class="hint">{t('evalTip.hint')}</p>
	</div>
{/if}

<style>
	.eval-badge {
		position: relative;
		flex-shrink: 0;
		margin: 0;
		/* The app gives every button a touch height; the tap area comes from ::after instead. */
		min-height: 0;
		padding: 0 6px;
		border: 1px solid var(--border);
		border-radius: 4px;
		background: var(--surface-2);
		color: var(--muted);
		font: inherit;
		font-size: 11px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
		line-height: 14px;
		white-space: nowrap;
		cursor: help;
	}
	/* A larger tap target than the badge itself. */
	.eval-badge::after {
		content: '';
		position: absolute;
		inset: -10px -6px;
	}
	.eval-badge:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.eval-badge.ahead {
		border-color: color-mix(in srgb, #16a34a 45%, transparent);
		background: color-mix(in srgb, #16a34a 14%, var(--surface));
		color: var(--text);
	}
	.eval-badge.behind {
		border-color: color-mix(in srgb, var(--danger) 45%, transparent);
		background: color-mix(in srgb, var(--danger) 12%, var(--surface));
		color: var(--text);
	}

	.eval-tip {
		position: fixed;
		inset: auto;
		z-index: 40;
		width: max-content;
		max-width: min(260px, calc(100vw - 16px));
		margin: 0;
		padding: 10px 12px;
		overflow: visible;
		border: 1px solid var(--accent);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 8px 24px rgba(15, 23, 42, 0.22);
		font-size: 13px;
		font-weight: 500;
		line-height: 1.4;
		text-align: left;
		white-space: normal;
		cursor: default;
	}
	.eval-tip::before {
		content: '';
		position: absolute;
		left: var(--arrow);
		width: 10px;
		height: 10px;
		background: var(--surface);
		border: 0 solid var(--accent);
		transform: translateX(-50%) rotate(45deg);
	}
	.eval-tip:global([data-side='below'])::before {
		top: -6px;
		border-width: 1px 0 0 1px;
	}
	.eval-tip:global([data-side='above'])::before {
		bottom: -6px;
		border-width: 0 1px 1px 0;
	}
	.eval-tip p {
		margin: 4px 0 0;
	}
	.eval-tip .hint {
		color: var(--muted);
		font-size: 12px;
	}
</style>
