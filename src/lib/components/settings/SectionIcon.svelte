<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/components/Icon.svelte';

	const props: { name: IconName; color: string } = $props();
</script>

<span class="tile" style:background={props.color} aria-hidden="true">
	<Icon name={props.name} size={17} />
</span>

<style>
	.tile {
		display: grid;
		flex: none;
		place-items: center;
		width: 30px;
		height: 30px;
		border-radius: 8px;
		color: #fff;
	}
</style>
