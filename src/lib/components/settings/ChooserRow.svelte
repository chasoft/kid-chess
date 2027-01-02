<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { clearDefaultGame, readSavedGame } from '#lib/default-game.js';
	import { app } from '#lib/app.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let { lead }: { lead?: Snippet } = $props();

	let cleared = $state(false);
	const done = $derived(cleared || !readSavedGame(app.activeId));
</script>

<button
	type="button"
	class="s-row"
	data-testid="reset-chooser"
	aria-pressed={done}
	onclick={() => {
		clearDefaultGame(app.activeId);
		cleared = true;
	}}
>
	{@render lead?.()}
	<span class="s-label">{t('settings.chooserReset')}</span>
	<span class="s-check" aria-hidden="true">
		{#if done}<Icon name="check" size={18} strokeWidth={2.8} />{/if}
	</span>
</button>
