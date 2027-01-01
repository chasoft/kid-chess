<script lang="ts">
	import CheckboxOption from '#lib/components/CheckboxOption.svelte';
	import GameChips from '#lib/components/GameChips.svelte';
	import { settingApplies } from '#lib/game/catalog.js';
	import EngineDetails from '#lib/components/EngineDetails.svelte';
	import AppVersion from '#lib/components/AppVersion.svelte';
	import { config, setConfig } from '#lib/url-config.svelte.js';
	import { chooseAppearance } from '#lib/appearance.js';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { clearDefaultGame, readSavedGame } from '#lib/default-game.js';
	import { app } from '#lib/app.svelte.js';
	import { PIECE_STYLES } from '#lib/board/pieces.js';
	import { pieceSvg } from '#lib/board/piece-art.js';
	import {
		XIANGQI_BOARD_STYLES,
		XIANGQI_PIECE_STYLES,
		xiangqiPieceDataUrl
	} from '#lib/board/xiangqi-styles.js';
	import Icon from '#lib/components/Icon.svelte';
	import FlagIcon from '#lib/components/FlagIcon.svelte';
	import XiangqiBoardPreview from '#lib/components/XiangqiBoardPreview.svelte';
	import { pwa, storeUpdateMode } from '#lib/pwa.svelte.js';
	import { storeEvalbar } from '#lib/eval-bar.js';
	import { THEMES } from '#lib/themes.js';
	import { LOCALES_INFO, t, tDynamic } from '#lib/i18n/index.svelte.js';
	import { COLOR_MODES } from '#lib/color-mode.js';
	import type { IconName } from '#lib/components/Icon.svelte';

	const sound = $derived(config.sound);
	let chooserReset = $state(false);

	/** Write config to the URL, and remember it on the active profile as the fallback. */
	const MODE_ICONS: Record<(typeof COLOR_MODES)[number], IconName> = {
		light: 'sun',
		dark: 'moon',
		system: 'monitor'
	};

	const TABS = ['general', 'appearance', 'engines'] as const;
	const TAB_ICONS = { general: 'settings', appearance: 'palette', engines: 'bot' } as const;
	type Tab = (typeof TABS)[number];
	const tab = $derived<Tab>(
		TABS.find((id) => id === page.url.searchParams.get('tab')) ?? 'general'
	);

	function selectTab(next: Tab) {
		const kept = page.url.searchParams
			.toString()
			.split('&')
			.filter((part) => part && !part.startsWith('tab='));
		if (next !== 'general') kept.push('tab=' + next);
		const q = kept.join('&');
		void goto(resolve((q ? '/settings?' + q : '/settings') as '/settings'), {
			replaceState: true,
			reset: false
		});
	}

	function onTabKey(event: KeyboardEvent, index: number) {
		const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
		let next = step ? (index + step + TABS.length) % TABS.length : -1;
		if (event.key === 'Home') next = 0;
		if (event.key === 'End') next = TABS.length - 1;
		if (next < 0) return;
		event.preventDefault();
		selectTab(TABS[next]);
		document.getElementById('settings-tab-' + TABS[next])?.focus();
	}

	let body: HTMLDivElement | undefined = $state();
	$effect(() => {
		if (tab !== 'engines' || !body) return;
		const id = page.url.hash.slice(1);
		if (id.startsWith('engine-')) document.getElementById(id)?.scrollIntoView({ block: 'nearest' });
	});

	const previewPieces = [
		['w', 'k'],
		['w', 'c'],
		['b', 'n'],
		['b', 'r']
	] as const;
</script>

<svelte:head><title>{t('settings.title')}</title></svelte:head>

<div class="settings-page">
	<div class="settings-head">
		<h1 class="page-title">
			<Icon name="settings" size={22} />
			<span>{t('settings.heading')}</span>
		</h1>
		<div class="tabs" role="tablist" aria-label={t('settings.heading')}>
			{#each TABS as id, i (id)}
				<button
					type="button"
					role="tab"
					id="settings-tab-{id}"
					class="tab"
					aria-selected={tab === id}
					aria-controls="settings-panel"
					tabindex={tab === id ? 0 : -1}
					data-testid="settings-tab-{id}"
					data-tab={id}
					onclick={() => selectTab(id)}
					onkeydown={(e) => onTabKey(e, i)}
				>
					<Icon name={TAB_ICONS[id]} size={22} />
					<span>{t(`settings.tab.${id}`)}</span>
				</button>
			{/each}
		</div>
	</div>

	<div class="page-scroll page-body" bind:this={body}>
		<div
			class={['page-inner', { wide: tab === 'appearance' || tab === 'engines' }]}
			role="tabpanel"
			id="settings-panel"
			aria-labelledby="settings-tab-{tab}"
		>
			{#if tab === 'general'}
				<div class="page-grid">
					<section class="card" data-testid="language-section">
						<h2>
							<Icon name="globe" size={17} />
							<span>{t('settings.language')}</span>
						</h2>
						<div class="choice-row" role="group" aria-label={t('settings.language')}>
							{#each LOCALES_INFO as loc (loc.id)}
								<button
									type="button"
									class="choice-btn"
									aria-pressed={config.lang === loc.id}
									data-testid="locale-{loc.id}"
									lang={loc.id}
									onclick={() =>
										chooseAppearance({ lang: loc.id }, (id) => app.update(id, { locale: loc.id }))}
								>
									<FlagIcon locale={loc.id} />
									<span>{loc.label}</span>
									{#if config.lang === loc.id}<Icon name="check" size={15} strokeWidth={2.8} />{/if}
								</button>
							{/each}
						</div>
					</section>
					<section class="card">
						<h2>
							<Icon name={sound ? 'volume' : 'volume-x'} size={17} />
							<span>{t('settings.sound')}</span>
						</h2>
						{#if app.active}
							<p class="muted" style="margin: 0 0 12px; font-size: 13.5px">
								{t('settings.soundText')}
							</p>
							<button
								type="button"
								class="btn"
								aria-pressed={sound}
								data-testid="sound-toggle"
								onclick={() => chooseAppearance({ sound: !sound }, () => app.setSound(!sound))}
							>
								<Icon name={sound ? 'volume' : 'volume-x'} size={16} />
								<span>{sound ? t('settings.soundOn') : t('settings.soundOff')}</span>
							</button>
						{:else}
							<p class="muted" style="margin: 0; font-size: 13.5px">
								{t('settings.soundNeedProfile')}
							</p>
						{/if}
					</section>
					{#if settingApplies('checkersRules')}
						<section class="card" data-testid="checkers-rules-setting">
							<h2>
								<Icon name="checkers" size={17} />
								<span>{t('checkers.rules')}</span>
							</h2>
							<GameChips setting="checkersRules" />
							<p class="muted" style="margin: 0 0 12px; font-size: 13.5px">
								{t('checkers.rulesHint')}
							</p>
							<div class="choice-row" role="group" aria-label={t('checkers.rules')}>
								{#each ['8', '10'] as const as rules (rules)}
									<button
										type="button"
										class="choice-btn"
										aria-pressed={config.rules === rules}
										data-testid="checkers-rules-{rules}"
										onclick={() => void setConfig({ rules })}
									>
										<span>{rules === '8' ? t('checkers.rules8') : t('checkers.rules10')}</span>
										{#if config.rules === rules}<Icon
												name="check"
												size={15}
												strokeWidth={2.8}
											/>{/if}
									</button>
								{/each}
							</div>
						</section>
					{/if}
					{#if settingApplies('goSize')}
						<section class="card" data-testid="go-size-setting">
							<h2>
								<Icon name="go" size={17} />
								<span>{t('go.size')}</span>
							</h2>
							<GameChips setting="goSize" />
							<p class="muted" style="margin: 0 0 12px; font-size: 13.5px">{t('go.sizeHint')}</p>
							<div class="choice-row" role="group" aria-label={t('go.size')}>
								{#each [9, 13] as const as size (size)}
									<button
										type="button"
										class="choice-btn"
										aria-pressed={config.size === size}
										data-testid="go-size-{size}"
										onclick={() => void setConfig({ size })}
									>
										<span>{size === 9 ? t('go.size9') : t('go.size13')}</span>
										{#if config.size === size}<Icon name="check" size={15} strokeWidth={2.8} />{/if}
									</button>
								{/each}
							</div>
						</section>
					{/if}
					{#if settingApplies('coords') || settingApplies('evalbar') || settingApplies('threats') || settingApplies('idea')}
						<section class="card" data-testid="board-display-setting">
							<h2>
								<Icon name="eye" size={17} />
								<span>{t('play.showOnBoard')}</span>
							</h2>
							<div class="board-display-options">
								{#if settingApplies('coords')}
									<div class="display-option">
										<CheckboxOption
											testid="toggle-coords"
											label={t('settings.coordsTitle')}
											checked={config.coords}
											onchange={(checked: boolean) => void setConfig({ coords: checked })}
										/>
										<GameChips setting="coords" />
									</div>
								{/if}
								{#if settingApplies('evalbar')}
									<div class="display-option">
										<CheckboxOption
											testid="toggle-evalbar"
											label={t('settings.evalbarTitle')}
											hint={t('settings.evalbarHint')}
											checked={config.evalbar}
											onchange={(checked: boolean) => {
												void setConfig({ evalbar: checked });
												storeEvalbar(checked);
											}}
										/>
										<GameChips setting="evalbar" />
									</div>
								{/if}
								{#if settingApplies('threats')}
									<div class="display-option">
										<CheckboxOption
											testid="threats"
											label={t('play.showThreats')}
											hint={t('play.showThreatsHint')}
											checked={config.threats}
											onchange={(checked: boolean) => void setConfig({ threats: checked })}
										/>
										<GameChips setting="threats" />
									</div>
								{/if}
								{#if settingApplies('idea')}
									<div class="display-option">
										<CheckboxOption
											testid="toggle-thinking-arrow"
											label={t('play.showIdea')}
											hint={t('play.showIdeaHint')}
											checked={config.think}
											onchange={(checked: boolean) => void setConfig({ think: checked })}
										/>
										<GameChips setting="idea" />
									</div>
								{/if}
							</div>
						</section>
					{/if}
					{#if settingApplies('boardBackground')}
						<section class="card" data-testid="board-background-setting">
							<h2 id="board-background-heading">{t('settings.boardBackground')}</h2>
							<GameChips setting="boardBackground" />
							<div
								class="board-display-options"
								role="radiogroup"
								aria-labelledby="board-background-heading"
							>
								<div class="bg-choice">
									<span class="bg-swatch wood" aria-hidden="true"></span>
									<CheckboxOption
										type="radio"
										name="board-background"
										value="1"
										testid="board-background-on"
										label={t('settings.boardBackgroundOn')}
										checked={config.boardbg}
										onchange={() => void setConfig({ boardbg: true })}
									/>
								</div>
								<div class="bg-choice">
									<span class="bg-swatch lines" aria-hidden="true"></span>
									<CheckboxOption
										type="radio"
										name="board-background"
										value="0"
										testid="board-background-off"
										label={t('settings.boardBackgroundOff')}
										checked={!config.boardbg}
										onchange={() => void setConfig({ boardbg: false })}
									/>
								</div>
							</div>
						</section>
					{/if}
					<section class="card" data-testid="updates-setting">
						<h2>
							<Icon name="download" size={17} />
							<span>{t('settings.updates')}</span>
						</h2>
						<div class="choice-row" role="group" aria-label={t('settings.updates')}>
							{#each ['open', 'press'] as const as mode (mode)}
								<button
									type="button"
									class="choice-btn"
									aria-pressed={config.updates === mode}
									data-testid="updates-{mode}"
									onclick={() => {
										void setConfig({ updates: mode });
										storeUpdateMode(mode);
									}}
								>
									<span>
										{mode === 'open' ? t('settings.updatesOpen') : t('settings.updatesPress')}
									</span>
									{#if config.updates === mode}<Icon
											name="check"
											size={15}
											strokeWidth={2.8}
										/>{/if}
								</button>
							{/each}
						</div>
					</section>
					<section class="card" data-testid="chooser-setting">
						<h2>
							<Icon name="chess" size={17} />
							<span>{t('settings.chooser')}</span>
						</h2>
						<button
							type="button"
							class="btn"
							data-testid="reset-chooser"
							onclick={() => {
								clearDefaultGame();
								chooserReset = true;
							}}
						>
							{chooserReset || !readSavedGame()
								? t('settings.chooserReset')
								: t('settings.chooser')}
						</button>
					</section>
					<section class="card" data-testid="install-card">
						<h2>
							<Icon name="download" size={17} />
							<span>{t('settings.install')}</span>
						</h2>
						<p
							style="margin: 0 0 12px; font-size: 13.5px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap"
						>
							<span style="display: inline-flex; align-items: center; gap: 5px; font-weight: 700">
								<Icon name={pwa.offlineReady ? 'check' : 'refresh'} size={15} />
								{pwa.offlineReady ? t('settings.readyOffline') : t('settings.preparingOffline')}
							</span>
							<span class="muted">·</span>
							<span class="muted" style="display: inline-flex; align-items: center; gap: 5px">
								<Icon name={pwa.online ? 'wifi' : 'wifi-off'} size={14} />
								{pwa.online ? t('settings.online') : t('settings.offline')}
							</span>
						</p>
						<div>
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
								<p class="notice" data-testid="ios-install-tip">
									{t('settings.iosTip')}
								</p>
							{:else}
								<p class="muted" style="margin: 0; font-size: 13px">
									{t('settings.browserTip')}
								</p>
							{/if}
						</div>
					</section>
				</div>
				<div class="version-row">
					<AppVersion />
					{#if pwa.waiting}
						<div class="update-line" data-testid="settings-update">
							<span>
								{t('update.available')}{#if pwa.nextVersion}: {pwa.nextVersion.version}{/if}
							</span>
							<button
								type="button"
								class="btn btn-primary"
								data-testid="settings-update-now"
								onclick={() => void pwa.updateNow()}
							>
								{t('update.now')}
							</button>
						</div>
					{/if}
				</div>
			{:else if tab === 'appearance'}
				<div class="page-grid appearance-grid">
					<section class="card" data-testid="color-mode-section">
						<h2>
							<Icon name={config.scheme === 'dark' ? 'moon' : 'sun'} size={17} />
							<span>{t('settings.appearance')}</span>
						</h2>
						<div class="choice-row" role="group" aria-label={t('settings.appearance')}>
							{#each COLOR_MODES as mode (mode)}
								<button
									type="button"
									class="choice-btn"
									aria-pressed={config.scheme === mode}
									data-testid="color-mode-{mode}"
									onclick={() =>
										chooseAppearance({ scheme: mode }, (id) => app.update(id, { colorMode: mode }))}
								>
									<Icon name={MODE_ICONS[mode]} size={16} />
									<span>{t(`settings.${mode}`)}</span>
								</button>
							{/each}
						</div>
					</section>
					<section class="card span-2">
						<h2>
							<Icon name="palette" size={17} />
							<span>{t('settings.theme')}</span>
						</h2>
						{#if app.active}
							<p class="muted" style="margin: -4px 0 12px; font-size: 13px">
								{t('settings.savedFor', { name: app.active.name })}
							</p>
						{/if}
						<div class="theme-grid">
							{#each THEMES as theme (theme.id)}
								<button
									type="button"
									class="theme-card"
									aria-pressed={config.theme === theme.id}
									data-testid="theme-{theme.id}"
									onclick={() =>
										chooseAppearance({ theme: theme.id }, (id) =>
											app.update(id, { theme: theme.id })
										)}
								>
									<span class="swatches" aria-hidden="true">
										{#each theme.swatches as color (color)}
											<span style="background: {color}"></span>
										{/each}
									</span>
									<div class="theme-meta">
										<span>{tDynamic('theme.' + theme.id + '.name')}</span>
										{#if config.theme === theme.id}
											<Icon name="check" size={15} strokeWidth={2.8} />
										{/if}
									</div>
									<span class="theme-tag">{tDynamic('theme.' + theme.id + '.tag')}</span>
								</button>
							{/each}
						</div>
					</section>
					{#if settingApplies('chessPieces')}
						<section class="card span-2" data-testid="piece-style-section">
							<h2>
								<Icon name="chess" size={17} />
								<span>{t('settings.chessPieces')}</span>
							</h2>
							<GameChips setting="chessPieces" />
							<div class="piece-style-grid">
								{#each PIECE_STYLES as style (style.id)}
									<button
										type="button"
										class="theme-card piece-style-card"
										aria-pressed={config.pieces === style.id}
										data-testid="piece-style-{style.id}"
										onclick={() =>
											chooseAppearance({ pieces: style.id }, (id) =>
												app.update(id, { pieceStyle: style.id })
											)}
									>
										<span class="piece-preview" aria-hidden="true">
											{#each ['wK', 'wQ', 'bN', 'bR'] as key, i (key)}
												<span class={['piece-cell', { dark: i % 2 === 1 }]}>
													<img
														src={'data:image/svg+xml;charset=utf-8,' +
															encodeURIComponent(pieceSvg(style.id, key) ?? '')}
														alt=""
													/>
												</span>
											{/each}
										</span>
										<div class="theme-meta">
											<span>{tDynamic('pieces.' + style.id + '.name')}</span>
											{#if config.pieces === style.id}
												<Icon name="check" size={15} strokeWidth={2.8} />
											{/if}
										</div>
										<span class="theme-tag">{tDynamic('pieces.' + style.id + '.tag')}</span>
									</button>
								{/each}
							</div>
						</section>
					{/if}
					{#if settingApplies('xiangqiPieces')}
						<section class="card span-2" data-testid="xiangqi-piece-style-section">
							<h2>
								<Icon name="chess" size={17} />
								<span>{t('settings.xiangqiPieces')}</span>
							</h2>
							<GameChips setting="xiangqiPieces" />
							<div class="piece-style-grid">
								{#each XIANGQI_PIECE_STYLES as style (style.id)}
									<button
										type="button"
										class="theme-card piece-style-card"
										aria-pressed={config.xqpieces === style.id}
										data-testid="xiangqi-piece-style-{style.id}"
										onclick={() =>
											chooseAppearance({ xqpieces: style.id }, (id) =>
												app.update(id, { xiangqiPieceStyle: style.id })
											)}
									>
										<span class="xq-strip" aria-hidden="true">
											{#each previewPieces as [side, role] (side + role)}
												<span class="xq-spot">
													<img src={xiangqiPieceDataUrl(style.id, side, role)} alt="" />
												</span>
											{/each}
										</span>
										<div class="theme-meta">
											<span>{tDynamic('xqPieces.' + style.id + '.name')}</span>
											{#if config.xqpieces === style.id}
												<Icon name="check" size={15} strokeWidth={2.8} />
											{/if}
										</div>
										<span class="theme-tag">{tDynamic('xqPieces.' + style.id + '.tag')}</span>
									</button>
								{/each}
							</div>
						</section>
					{/if}
					{#if settingApplies('xiangqiBoard')}
						<section class="card span-2" data-testid="xiangqi-board-style-section">
							<h2>
								<Icon name="chess" size={17} />
								<span>{t('settings.xiangqiBoard')}</span>
							</h2>
							<GameChips setting="xiangqiBoard" />
							<div class="piece-style-grid board-style-grid">
								{#each XIANGQI_BOARD_STYLES as style (style.id)}
									<button
										type="button"
										class="theme-card piece-style-card board-style-card"
										aria-pressed={config.xqboard === style.id}
										data-testid="xiangqi-board-style-{style.id}"
										onclick={() =>
											chooseAppearance({ xqboard: style.id }, (id) =>
												app.update(id, { xiangqiBoardStyle: style.id })
											)}
									>
										<span class="board-preview" aria-hidden="true">
											<XiangqiBoardPreview boardStyle={style.id} pieceStyle={config.xqpieces} />
										</span>
										<span class="board-style-text">
											<div class="theme-meta">
												<span>{tDynamic('xqBoard.' + style.id + '.name')}</span>
												{#if config.xqboard === style.id}
													<Icon name="check" size={15} strokeWidth={2.8} />
												{/if}
											</div>
											<span class="theme-tag">{tDynamic('xqBoard.' + style.id + '.tag')}</span>
										</span>
									</button>
								{/each}
							</div>
						</section>
					{/if}
				</div>
			{:else}
				<section class="card span-2" data-testid="engines-section">
					<h2>
						<Icon name="bot" size={17} />
						<span>{t('settings.engines')}</span>
					</h2>
					<EngineDetails />
				</section>
			{/if}
		</div>
	</div>
</div>

<style>
	.board-display-options {
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.display-option :global(.applies) {
		margin: 0 0 8px 28px;
	}
	.bg-choice {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.bg-swatch {
		width: 28px;
		height: 22px;
		flex: none;
		border: 1px solid var(--border-strong);
		border-radius: 4px;
	}
	.bg-swatch.wood {
		background:
			linear-gradient(90deg, transparent 46%, rgba(70, 48, 24, 0.55) 46% 54%, transparent 54%),
			linear-gradient(transparent 46%, rgba(70, 48, 24, 0.55) 46% 54%, transparent 54%), #d7b07a;
	}
	.bg-swatch.lines {
		background:
			linear-gradient(90deg, transparent 46%, var(--border-strong) 46% 54%, transparent 54%),
			linear-gradient(transparent 46%, var(--border-strong) 46% 54%, transparent 54%),
			var(--surface);
	}
	.settings-page {
		flex: 1;
		min-height: 0;
		display: flex;
		flex-direction: column;
	}
	.settings-head {
		flex-shrink: 0;
		display: flex;
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
		gap: 8px 16px;
		padding: 16px 24px 10px;
		border-bottom: 1px solid var(--border);
	}
	.tabs {
		display: flex;
		gap: 4px;
		padding: 3px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-2);
	}
	.tabs .tab {
		display: inline-flex;
		flex-direction: row;
		flex: 1 1 0;
		justify-content: center;
		white-space: nowrap;
		align-items: center;
		gap: 7px;
		min-height: 44px;
		padding: 11px 16px;
		border: var(--btn-border-width) solid transparent;
		border-radius: 5px;
		background: transparent;
		color: var(--muted);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}
	.tabs .tab[aria-selected='true'] {
		border-color: var(--accent);
		background: var(--surface);
		color: var(--text);
	}
	@media (hover: hover) {
		.tabs .tab:hover:not([aria-selected='true']) {
			background: var(--surface-hover);
			color: var(--text);
		}
	}
	.tabs .tab:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.version-row {
		display: flex;
		align-items: center;
		justify-content: center;
		flex-wrap: wrap;
		gap: 8px 16px;
	}
	.update-line {
		display: flex;
		align-items: center;
		gap: 10px;
		font-weight: 700;
	}
	.choice-btn {
		min-height: 44px;
	}
	.choice-row {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.choice-btn {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		min-height: 40px;
		padding: 0 14px;
		border-radius: 6px;
		border: 1px solid var(--border-strong);
		background: var(--surface-2);
		color: var(--text);
		font: inherit;
		font-weight: 700;
		cursor: pointer;
	}
	.choice-btn:hover {
		background: var(--surface-hover);
	}
	.choice-btn[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--text);
		box-shadow: inset 0 0 0 1px var(--accent);
	}
	.piece-style-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
		gap: 10px;
	}
	.piece-preview {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		border-radius: 6px;
		overflow: hidden;
		border: 1px solid var(--border);
	}
	.piece-cell {
		display: flex;
		align-items: center;
		justify-content: center;
		aspect-ratio: 1;
		background: var(--board-light, #eeeed2);
	}
	.piece-cell.dark {
		background: var(--board-dark, #769656);
	}
	.piece-cell img {
		display: block;
		width: 88%;
		height: 88%;
	}
	/* One continuous board strip: a horizontal line and one vertical line per piece, so pieces sit on intersections. */
	.xq-strip {
		--xq-line-color: var(--xq-line, #3e2513);
		position: relative;
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		align-items: center;
		padding: 6px 0;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--xq-board, #f2dcb2);
		overflow: hidden;
	}
	.xq-strip::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: 50%;
		border-top: 1px solid var(--xq-line-color);
		opacity: 0.7;
	}
	.xq-spot {
		position: relative;
		display: flex;
		justify-content: center;
	}
	.xq-spot::before {
		content: '';
		position: absolute;
		top: -6px;
		bottom: -6px;
		left: 50%;
		border-left: 1px solid var(--xq-line-color);
		opacity: 0.7;
	}
	.xq-spot img {
		position: relative;
		display: block;
		width: 100%;
		max-width: 52px;
		height: auto;
		aspect-ratio: 1;
	}
	.board-style-card {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		column-gap: 12px;
	}
	.board-style-card .board-preview {
		width: 140px;
	}
	.board-style-text {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	.board-style-grid {
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
	}
	.board-preview {
		display: block;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--xq-board, #f2dcb2);
		color: var(--xq-line, #3e2513);
		overflow: hidden;
	}

	@media (min-width: 900px) {
		.appearance-grid {
			gap: 10px;
		}
		.appearance-grid .card {
			padding: 10px 14px;
		}
		.appearance-grid .card h2 {
			margin-bottom: 8px;
		}
		.appearance-grid :global(.theme-grid),
		.appearance-grid .piece-style-grid {
			grid-template-columns: repeat(6, minmax(0, 1fr));
			gap: 8px;
		}
		.appearance-grid :global(.theme-card) {
			padding: 8px;
			gap: 5px;
		}
		.appearance-grid [data-testid='xiangqi-piece-style-section'] .piece-style-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
		.appearance-grid .board-style-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 560px) {
		.tabs .tab {
			gap: 5px;
			padding: 11px 6px;
			font-size: 13px;
		}
		.appearance-grid :global(.theme-grid),
		.appearance-grid .piece-style-grid {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 8px;
		}
		.appearance-grid .board-style-grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	.tabs .tab {
		color: var(--tab-color);
	}
	.tabs .tab[data-tab='general'] {
		--tab-color: #0f766e;
	}
	.tabs .tab[data-tab='appearance'] {
		--tab-color: #c2410c;
	}
	.tabs .tab[data-tab='engines'] {
		--tab-color: #6d28d9;
	}
	.tabs .tab[aria-selected='true'] {
		border-color: var(--tab-color);
		background: color-mix(in srgb, var(--tab-color) 14%, var(--surface));
		color: var(--tab-color);
	}
	:global(html[data-resolved-mode='dark']) .tabs .tab[data-tab='general'] {
		--tab-color: #5eead4;
	}
	:global(html[data-resolved-mode='dark']) .tabs .tab[data-tab='appearance'] {
		--tab-color: #fdba74;
	}
	:global(html[data-resolved-mode='dark']) .tabs .tab[data-tab='engines'] {
		--tab-color: #c4b5fd;
	}
	.choice-btn :global(.flag) {
		margin-right: 2px;
	}
	@media (min-width: 561px) {
		.appearance-grid :global(.theme-grid),
		.appearance-grid .piece-style-grid,
		.appearance-grid .board-style-grid {
			grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		}
		.appearance-grid .board-style-grid {
			grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
		}
	}

	.card h2 :global(svg) {
		color: #0f766e;
	}
	[data-testid='language-section'] h2 :global(svg) {
		color: #2563eb;
	}
	[data-testid='updates-setting'] h2 :global(svg),
	[data-testid='install-card'] h2 :global(svg) {
		color: #c2410c;
	}
	[data-testid='engines-section'] h2 :global(svg) {
		color: #6d28d9;
	}
	:global(html[data-resolved-mode='dark']) .card h2 :global(svg) {
		color: #5eead4;
	}

	.page-inner.wide {
		max-width: none;
	}
</style>
