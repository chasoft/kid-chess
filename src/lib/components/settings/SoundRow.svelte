<script lang="ts">
	import type { Snippet } from 'svelte';
	import SwitchRow from './SwitchRow.svelte';
	import { app } from '#lib/app.svelte.js';
	import { chooseAppearance } from '#lib/appearance.js';
	import { config } from '#lib/url-config.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let { lead, hint }: { lead?: Snippet; hint?: string } = $props();
</script>

<SwitchRow
	{lead}
	testid="sound-toggle"
	label={t('settings.sound')}
	hint={app.active || app.guest ? hint : t('settings.soundNeedProfile')}
	checked={config.sound}
	disabled={!app.active && !app.guest}
	onchange={(sound: boolean) => chooseAppearance({ sound }, () => app.setSound(sound))}
/>
