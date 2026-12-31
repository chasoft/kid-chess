<script lang="ts">
	import MoveBadge from './MoveBadge.svelte';
	import type { TextPart } from '#lib/move-text.js';

	let {
		parts,
		onselect
	}: {
		parts: TextPart[];
		onselect?: (ply: number) => void;
	} = $props();
</script>

{#each parts as part, i (i)}{#if 'move' in part}<MoveBadge
			move={part.move}
			{onselect}
		/>{:else}{part.text}{/if}{/each}
