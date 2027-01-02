<script lang="ts">
	import SettingsGroup from './SettingsGroup.svelte';
	import SwitchRow from './SwitchRow.svelte';
	import { settingApplies } from '#lib/game/catalog.js';
	import { config, setConfig } from '#lib/url-config.svelte.js';
	import { storeEvalbar } from '#lib/eval-bar.js';
	import { t } from '#lib/i18n/index.svelte.js';
</script>

<SettingsGroup testid="board-display-setting">
	{#if settingApplies('coords')}
		<SwitchRow
			setting="coords"
			testid="toggle-coords"
			label={t('settings.coordsTitle')}
			checked={config.coords}
			onchange={(coords: boolean) => void setConfig({ coords })}
		/>
	{/if}
	{#if settingApplies('kanji')}
		<SwitchRow
			setting="kanji"
			testid="toggle-kanji"
			label={t('settings.kanjiTitle')}
			checked={config.kanji}
			onchange={(kanji: boolean) => void setConfig({ kanji })}
		/>
	{/if}
	{#if settingApplies('evalbar')}
		<SwitchRow
			setting="evalbar"
			testid="toggle-evalbar"
			label={t('settings.evalbarTitle')}
			hint={t('settings.evalbarHint')}
			checked={config.evalbar}
			onchange={(evalbar: boolean) => {
				void setConfig({ evalbar });
				storeEvalbar(evalbar);
			}}
		/>
	{/if}
	{#if settingApplies('threats')}
		<SwitchRow
			setting="threats"
			testid="threats"
			label={t('play.showThreats')}
			hint={t('play.showThreatsHint')}
			checked={config.threats}
			onchange={(threats: boolean) => void setConfig({ threats })}
		/>
	{/if}
	{#if settingApplies('idea')}
		<SwitchRow
			setting="idea"
			testid="toggle-thinking-arrow"
			label={t('play.showIdea')}
			hint={t('play.showIdeaHint')}
			checked={config.think}
			onchange={(think: boolean) => void setConfig({ think })}
		/>
	{/if}
	{#if settingApplies('boardBackground')}
		<SwitchRow
			setting="boardBackground"
			testid="toggle-boardbg"
			label={t('settings.boardBackground')}
			checked={config.boardbg}
			onchange={(boardbg: boolean) => void setConfig({ boardbg })}
		/>
	{/if}
</SettingsGroup>
