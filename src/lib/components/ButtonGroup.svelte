<script lang="ts">
	import type { Snippet } from 'svelte';

	let { label, children }: { label: string; children: Snippet } = $props();
</script>

<div class="btn-group" role="group" aria-label={label}>
	{@render children()}
</div>

<style>
	/* Joined buttons that split whatever width they are given. */
	.btn-group {
		display: flex;
		min-width: 0;
	}
	.btn-group > :global(.btn) {
		flex: 1 1 0;
		min-width: 0;
		padding: 0;
	}
	.btn-group > :global(.btn:not(:first-child)) {
		margin-left: calc(-1 * var(--btn-border-width));
		border-top-left-radius: 0;
		border-bottom-left-radius: 0;
	}
	.btn-group > :global(.btn:not(:last-child)) {
		border-top-right-radius: 0;
		border-bottom-right-radius: 0;
	}
	/* Keeps the shared border and focus ring of the active button on top. */
	.btn-group > :global(.btn:is(:hover:not(:disabled), :focus-visible)) {
		position: relative;
		z-index: 1;
	}
</style>
