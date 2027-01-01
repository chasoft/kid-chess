<script lang="ts">
	import type { Snippet } from 'svelte';

	let {
		title,
		footnote,
		testid,
		children
	}: { title?: string; footnote?: string; testid?: string; children: Snippet } = $props();

	const id = $props.id();
</script>

<section class="s-group" data-testid={testid}>
	{#if title}<h3 {id}>{title}</h3>{/if}
	<div class="card s-list" role="group" aria-labelledby={title ? id : undefined}>
		{@render children()}
	</div>
	{#if footnote}<p class="s-foot">{footnote}</p>{/if}
</section>
