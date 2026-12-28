<script lang="ts">
	import { pwa } from '#lib/pwa.svelte.js';
</script>

{#if pwa.updateReady}
	<div class="update-banner" role="status" data-testid="update-banner">
		<span>🎉 A new version of Kid Chess is ready!</span>
		<button type="button" class="btn btn-primary" onclick={() => pwa.applyUpdate()}>Update</button>
	</div>
{/if}
