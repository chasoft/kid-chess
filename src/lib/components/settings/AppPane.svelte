<script lang="ts">
	import SettingsGroup from './SettingsGroup.svelte';
	import ChoiceRow from './ChoiceRow.svelte';
	import ChooserRow from './ChooserRow.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { config, setConfig } from '#lib/url-config.svelte.js';
	import { pwa, storeUpdateMode } from '#lib/pwa.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';

	/** A phone already has the chooser action on the settings list. */
	let { chooser }: { chooser: boolean } = $props();
</script>

<SettingsGroup title={t('settings.updates')} testid="updates-setting">
	{#each ['open', 'press'] as const as mode (mode)}
		<ChoiceRow
			label={mode === 'open' ? t('settings.updatesOpen') : t('settings.updatesPress')}
			testid="updates-{mode}"
			selected={config.updates === mode}
			onclick={() => {
				void setConfig({ updates: mode });
				storeUpdateMode(mode);
			}}
		/>
	{/each}
</SettingsGroup>
<SettingsGroup title={t('settings.install')} testid="install-card">
	<div class="s-row status">
		<Icon name={pwa.offlineReady ? 'check' : 'refresh'} size={16} />
		<span class="s-label">
			{pwa.offlineReady ? t('settings.readyOffline') : t('settings.preparingOffline')}
		</span>
		<span class="s-value online">
			<Icon name={pwa.online ? 'wifi' : 'wifi-off'} size={14} />
			{pwa.online ? t('settings.online') : t('settings.offline')}
		</span>
	</div>
	<div class="install">
		{#if pwa.standalone || pwa.installed}
			<p class="notice">{t('settings.installed')}</p>
		{:else if pwa.canInstall}
			<button
				type="button"
				class="btn btn-primary"
				data-testid="install-button"
				onclick={() => pwa.install()}
			>
				<Icon name="download" size={15} />
				<span>{t('settings.installButton')}</span>
			</button>
		{:else if pwa.isIOS}
			<p class="notice" data-testid="ios-install-tip">{t('settings.iosTip')}</p>
		{:else}
			<p class="muted">{t('settings.browserTip')}</p>
		{/if}
	</div>
</SettingsGroup>
{#if chooser}
	<SettingsGroup testid="chooser-setting">
		<ChooserRow />
	</SettingsGroup>
{/if}

<style>
	.status {
		cursor: default;
	}
	:global(.settings-page) .status:hover {
		background: transparent;
	}
	.online {
		display: inline-flex;
		align-items: center;
		gap: 5px;
	}
	.install {
		padding: 12px;
	}
	p {
		margin: 0;
		font-size: 13.5px;
	}
</style>
