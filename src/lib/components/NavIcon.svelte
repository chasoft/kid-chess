<script lang="ts">
	// Two-tone nav icons: the main shape uses currentColor, the second tone is a lighter tint.
	let {
		name,
		size = 22
	}: { name: 'play' | 'library' | 'progress' | 'profiles' | 'settings'; size?: number } = $props();
</script>

<svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" class="nav-icon">
	{#if name === 'play'}
		<!-- knight -->
		<path
			d="M5.5 21h13v-1.8c0-3.2-.4-5.6-1.6-7.6-.8-1.4-1.2-2.6-1.2-4.2l1.6-1.2-2.1-1.1C14.4 3.6 12.6 2.8 10.6 2.6l-.3 1.6C8.2 4.8 6.6 6.2 5.4 8.1L4 10.2c-.4.6-.1 1.4.6 1.5l2.6.3-2.1 2.3c-.6.7-.4 1.6.4 1.9l1.9.6c-.6 1.4-1.3 2.6-1.9 4.2Z"
			fill="currentColor"
		/>
		<path d="M5.5 21h13v-1.8H6.1Z" fill="var(--tone)" />
		<circle cx="9.6" cy="7.6" r="0.9" fill="var(--tone)" />
		<path
			d="M8.2 12.6c1.6.3 3 .1 4.2-.7"
			stroke="var(--tone)"
			stroke-width="0.9"
			fill="none"
			stroke-linecap="round"
		/>
	{:else if name === 'library'}
		<!-- stacked books -->
		<rect x="3" y="15.2" width="18" height="5" rx="1.2" fill="currentColor" />
		<rect x="4.5" y="9.8" width="15.5" height="4.8" rx="1.2" fill="currentColor" opacity="0.78" />
		<rect x="3.6" y="4.4" width="14" height="4.8" rx="1.2" fill="currentColor" opacity="0.6" />
		<rect x="5.4" y="15.2" width="1.6" height="5" fill="var(--tone)" />
		<rect x="6.8" y="9.8" width="1.6" height="4.8" fill="var(--tone)" />
		<rect x="6" y="4.4" width="1.6" height="4.8" fill="var(--tone)" />
	{:else if name === 'progress'}
		<!-- trophy with star -->
		<path d="M7 3.5h10v5.2a5 5 0 0 1-10 0Z" fill="currentColor" />
		<path
			d="M7 5H4.2v1.6A3.4 3.4 0 0 0 7.6 10M17 5h2.8v1.6A3.4 3.4 0 0 1 16.4 10"
			stroke="currentColor"
			stroke-width="1.6"
			fill="none"
		/>
		<path d="M10.8 13.4h2.4v3.4h-2.4z" fill="currentColor" />
		<rect x="7.5" y="16.6" width="9" height="3.6" rx="1" fill="currentColor" />
		<path
			d="m12 4.6.95 1.9 2.1.3-1.52 1.48.36 2.1L12 9.4l-1.88.98.36-2.1L8.96 6.8l2.1-.3Z"
			fill="var(--tone)"
		/>
		<rect x="7.5" y="18.6" width="9" height="1.6" rx="0.8" fill="var(--tone)" />
	{:else if name === 'profiles'}
		<!-- kid face -->
		<circle cx="12" cy="13" r="8" fill="currentColor" />
		<path
			d="M6.2 8.6C7 5.4 9.2 3.6 12 3.6s5 1.8 5.8 5c-1.8-.4-3.4-1.2-4.4-2.4-.9 1.3-3.6 2.4-7.2 2.4Z"
			fill="currentColor"
		/>
		<circle cx="9.2" cy="13" r="1.15" fill="var(--tone)" />
		<circle cx="14.8" cy="13" r="1.15" fill="var(--tone)" />
		<path
			d="M9 16.2c.8 1.2 1.8 1.8 3 1.8s2.2-.6 3-1.8"
			stroke="var(--tone)"
			stroke-width="1.4"
			fill="none"
			stroke-linecap="round"
		/>
		<circle cx="6.9" cy="15.2" r="1" fill="var(--tone)" opacity="0.7" />
		<circle cx="17.1" cy="15.2" r="1" fill="var(--tone)" opacity="0.7" />
	{:else}
		<!-- gear -->
		<path
			d="M10.4 2.8h3.2l.5 2.3c.6.2 1.1.5 1.6.9l2.2-.8 1.6 2.8-1.8 1.5c.1.6.1 1.2 0 1.8l1.8 1.5-1.6 2.8-2.2-.8c-.5.4-1 .7-1.6.9l-.5 2.3h-3.2l-.5-2.3c-.6-.2-1.1-.5-1.6-.9l-2.2.8-1.6-2.8 1.8-1.5a5 5 0 0 1 0-1.8L4.5 8l1.6-2.8 2.2.8c.5-.4 1-.7 1.6-.9Z"
			fill="currentColor"
		/>
		<circle cx="12" cy="10.4" r="3" fill="var(--tone)" />
	{/if}
</svg>

<style>
	.nav-icon {
		--tone: #ffffff;
		display: block;
		flex-shrink: 0;
	}
	:global(html[data-resolved-mode='dark']) .nav-icon {
		--tone: rgba(15, 23, 42, 0.55);
	}
</style>
