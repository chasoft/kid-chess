<script lang="ts">
	// Small inline SVG flags (emoji flags don't render on Windows).
	let { locale, size }: { locale: 'vi' | 'en'; size?: number } = $props();
	const width = $derived(size === undefined ? 16 : size * 1.4);
	const id = $props.id();
</script>

<svg class="flag" {width} height={width / 1.4} viewBox="0 0 28 20" aria-hidden="true">
	{#if locale === 'vi'}
		<rect width="28" height="20" rx="2" fill="#da251d" />
		<path
			d="m14 4.2 1.41 4.35h4.57l-3.7 2.69 1.41 4.35L14 12.9l-3.7 2.69 1.41-4.35-3.7-2.69h4.57Z"
			fill="#ff0"
		/>
	{:else}
		<clipPath {id}><rect width="28" height="20" rx="2" /></clipPath>
		<g clip-path="url(#{id})">
			<rect width="28" height="20" fill="#012169" />
			<path d="M0 0 28 20M28 0 0 20" stroke="#fff" stroke-width="4" />
			<path d="M0 0 28 20M28 0 0 20" stroke="#c8102e" stroke-width="1.6" />
			<path d="M14 0v20M0 10h28" stroke="#fff" stroke-width="6.5" />
			<path d="M14 0v20M0 10h28" stroke="#c8102e" stroke-width="4" />
		</g>
	{/if}
</svg>

<style>
	.flag {
		display: inline-block;
		outline: 1px solid rgba(100, 100, 100, 0.45);
		outline-offset: -1px;
		border-radius: 2px;
		overflow: hidden;
		flex-shrink: 0;
		vertical-align: middle;
	}
</style>
