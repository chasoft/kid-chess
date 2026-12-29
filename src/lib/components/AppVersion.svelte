<script lang="ts">
	import { version } from '$app/env';
	import { t } from '#lib/i18n/index.svelte.js';
</script>

<p data-testid="app-version">{t('app.version', { version })}</p>

<style>
	p {
		margin: 12px 0 0;
		color: var(--muted);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
		text-align: center;
		user-select: text;
	}
</style>
