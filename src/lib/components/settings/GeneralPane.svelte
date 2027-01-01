<script lang="ts">
	import SettingsGroup from './SettingsGroup.svelte';
	import ChoiceRow from './ChoiceRow.svelte';
	import SoundRow from './SoundRow.svelte';
	import FlagIcon from '#lib/components/FlagIcon.svelte';
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { app } from '#lib/app.svelte.js';
	import { chooseAppearance } from '#lib/appearance.js';
	import { config } from '#lib/url-config.svelte.js';
	import { COLOR_MODES } from '#lib/color-mode.js';
	import { LOCALES_INFO, t } from '#lib/i18n/index.svelte.js';

	/** A phone opens language and appearance on their own; a wide screen shows everything. */
	let { only }: { only?: 'language' | 'mode' } = $props();

	const MODE_ICONS: Record<(typeof COLOR_MODES)[number], IconName> = {
		light: 'sun',
		dark: 'moon',
		system: 'monitor'
	};
</script>

{#if only !== 'mode'}
	<SettingsGroup title={only ? undefined : t('settings.language')} testid="language-section">
		{#each LOCALES_INFO as loc (loc.id)}
			<ChoiceRow
				label={loc.label}
				lang={loc.id}
				testid="locale-{loc.id}"
				selected={config.lang === loc.id}
				onclick={() =>
					chooseAppearance({ lang: loc.id }, (id) => app.update(id, { locale: loc.id }))}
			>
				{#snippet lead()}<FlagIcon locale={loc.id} />{/snippet}
			</ChoiceRow>
		{/each}
	</SettingsGroup>
{/if}
{#if only !== 'language'}
	<SettingsGroup title={only ? undefined : t('settings.appearance')} testid="color-mode-section">
		{#each COLOR_MODES as mode (mode)}
			<ChoiceRow
				label={t(`settings.${mode}`)}
				testid="color-mode-{mode}"
				selected={config.scheme === mode}
				onclick={() =>
					chooseAppearance({ scheme: mode }, (id) => app.update(id, { colorMode: mode }))}
			>
				{#snippet lead()}<Icon name={MODE_ICONS[mode]} size={18} />{/snippet}
			</ChoiceRow>
		{/each}
	</SettingsGroup>
{/if}
{#if !only}
	<SettingsGroup>
		<SoundRow hint={t('settings.soundText')} />
	</SettingsGroup>
{/if}
