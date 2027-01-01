<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';

	let {
		label,
		selected,
		testid,
		lang,
		onclick,
		lead
	}: {
		label: string;
		selected: boolean;
		testid: string;
		lang?: string;
		onclick: () => void;
		lead?: Snippet;
	} = $props();
</script>

<button type="button" class="s-row" aria-pressed={selected} data-testid={testid} {lang} {onclick}>
	{@render lead?.()}
	<span class="s-label">{label}</span>
	<span class="s-check" aria-hidden="true">
		{#if selected}<Icon name="check" size={18} strokeWidth={2.8} />{/if}
	</span>
</button>
