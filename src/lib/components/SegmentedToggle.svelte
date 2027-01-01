<script lang="ts" generics="T extends string">
	import type { Snippet } from 'svelte';

	let {
		label,
		value,
		options,
		onchange,
		icon,
		leading
	}: {
		label: string;
		value: T;
		options: { value: T; label: string; ariaLabel?: string; testid: string; lang?: string }[];
		onchange: (value: T) => void;
		icon?: Snippet<[T]>;
		leading?: Snippet<[T]>;
	} = $props();
</script>

<div class="segment-toggle" role="group" aria-label={label}>
	{#each options as option (option.value)}
		<button
			type="button"
			aria-pressed={value === option.value}
			class={['btn-icon', 'segment-btn', { labeled: !!leading }]}
			aria-label={option.ariaLabel ?? option.label}
			title={option.ariaLabel ?? option.label}
			lang={option.lang}
			data-testid={option.testid}
			onclick={() => onchange(option.value)}
		>
			{#if icon}
				{@render icon(option.value)}
				<span class="segment-label">{option.label}</span>
			{:else if leading}
				{@render leading(option.value)}
				<span class="segment-label">{option.label}</span>
			{:else}
				<span class="segment-label always">{option.label}</span>
			{/if}
		</button>
	{/each}
</div>

<style>
	.segment-toggle {
		display: inline-flex;
		gap: 4px;
		padding: 3px;
		align-items: center;
		box-sizing: border-box;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		flex-shrink: 0;
	}
	.segment-toggle button {
		gap: 6px;
		border: 0;
		border-radius: 5px;
		background: transparent;
		color: var(--text);
		cursor: pointer;
	}
	.segment-toggle button.labeled {
		gap: 3px;
	}
	.segment-label {
		display: none;
		font-size: 14px;
		font-weight: 750;
		white-space: nowrap;
	}
	.segment-label.always {
		display: inline;
	}
	.segment-toggle button[aria-pressed='true'] {
		background: var(--accent);
		color: var(--accent-text);
	}
	/* Icon only: every button is a square as wide as a flag with half the side padding of a square icon button. */
	@media (max-width: 899px) {
		.segment-toggle .segment-btn {
			--segment-size: calc(20px + (var(--btn-icon-size) - 16px) / 2);
			width: var(--segment-size);
			min-width: var(--segment-size);
			height: var(--segment-size);
			min-height: var(--segment-size);
		}
		.segment-toggle .segment-btn :global(.flag) {
			width: 20px;
			height: calc(20px / 1.4);
		}
	}
	@media (min-width: 900px) {
		.segment-label {
			display: inline;
		}
		.segment-toggle .segment-btn {
			width: auto;
			height: auto;
			padding: 0 12px;
			aspect-ratio: auto;
		}
	}
</style>
