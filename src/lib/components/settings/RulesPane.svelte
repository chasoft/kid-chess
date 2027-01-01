<script lang="ts">
	import SettingsGroup from './SettingsGroup.svelte';
	import ChoiceRow from './ChoiceRow.svelte';
	import { settingApplies } from '#lib/game/catalog.js';
	import { config, setConfig } from '#lib/url-config.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';
</script>

{#if settingApplies('checkersRules')}
	<SettingsGroup
		title={t('checkers.rules')}
		footnote={t('checkers.rulesHint')}
		testid="checkers-rules-setting"
	>
		{#each ['8', '10'] as const as rules (rules)}
			<ChoiceRow
				label={rules === '8' ? t('checkers.rules8') : t('checkers.rules10')}
				testid="checkers-rules-{rules}"
				selected={config.rules === rules}
				onclick={() => void setConfig({ rules })}
			/>
		{/each}
	</SettingsGroup>
{/if}
{#if settingApplies('goSize')}
	<SettingsGroup title={t('go.size')} footnote={t('go.sizeHint')} testid="go-size-setting">
		{#each [9, 13] as const as size (size)}
			<ChoiceRow
				label={size === 9 ? t('go.size9') : t('go.size13')}
				testid="go-size-{size}"
				selected={config.size === size}
				onclick={() => void setConfig({ size })}
			/>
		{/each}
	</SettingsGroup>
{/if}
