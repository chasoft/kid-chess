<script lang="ts">
	import EngineDetails from '#lib/components/EngineDetails.svelte';
	import AppVersion from '#lib/components/AppVersion.svelte';
	import { config, setConfig } from '#lib/url-config.svelte.js';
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
	import XiangqiBoardPreview from '#lib/components/XiangqiBoardPreview.svelte';
	import { pwa } from '#lib/pwa.svelte.js';
	import { THEMES } from '#lib/themes.js';
	import { LOCALES_INFO, t, tDynamic } from '#lib/i18n/index.svelte.js';
	import { COLOR_MODES } from '#lib/color-mode.js';
	import type { IconName } from '#lib/components/Icon.svelte';

	const sound = $derived(config.sound);
	let chooserReset = $state(false);

	/** Write config to the URL, and remember it on the active profile as the fallback. */
	function choose(
		patch: Parameters<typeof setConfig>[0],
		persist: (id: string) => Promise<unknown>
	) {
		void setConfig(patch);
		const id = app.active?.id;
		if (id) void persist(id);
	}
	const MODE_ICONS: Record<(typeof COLOR_MODES)[number], IconName> = {
		light: 'sun',
		dark: 'moon',
		system: 'monitor'
	};

	const previewPieces = [
		['w', 'k'],
		['w', 'c'],
		['b', 'n'],
		['b', 'r']
	] as const;
</script>

<svelte:head><title>{t('settings.title')}</title></svelte:head>

<div class="page-scroll">
	<div class="page-inner">
		<div class="page-header">
			<h1 class="page-title">
				<Icon name="settings" size={22} />
				<span>{t('settings.heading')}</span>
			</h1>
		</div>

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
							onclick={() => choose({ lang: loc.id }, (id) => app.update(id, { locale: loc.id }))}
						>
							<span>{loc.label}</span>
							{#if config.lang === loc.id}<Icon name="check" size={15} strokeWidth={2.8} />{/if}
						</button>
					{/each}
				</div>
			</section>

			<section class="card" data-testid="color-mode-section">
				<h2>
					<Icon name={config.mode === 'dark' ? 'moon' : 'sun'} size={17} />
					<span>{t('settings.appearance')}</span>
				</h2>
				<div class="choice-row" role="group" aria-label={t('settings.appearance')}>
					{#each COLOR_MODES as mode (mode)}
						<button
							type="button"
							class="choice-btn"
							aria-pressed={config.mode === mode}
							data-testid="color-mode-{mode}"
							onclick={() => choose({ mode }, (id) => app.update(id, { colorMode: mode }))}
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
								choose({ theme: theme.id }, (id) => app.update(id, { theme: theme.id }))}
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

			<section class="card span-2" data-testid="piece-style-section">
				<h2>
					<Icon name="chess" size={17} />
					<span>{t('settings.chessPieces')}</span>
				</h2>
				<div class="piece-style-grid">
					{#each PIECE_STYLES as style (style.id)}
						<button
							type="button"
							class="theme-card piece-style-card"
							aria-pressed={config.pieces === style.id}
							data-testid="piece-style-{style.id}"
							onclick={() =>
								choose({ pieces: style.id }, (id) => app.update(id, { pieceStyle: style.id }))}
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

			<section class="card span-2" data-testid="xiangqi-piece-style-section">
				<h2>
					<Icon name="chess" size={17} />
					<span>{t('settings.xiangqiPieces')}</span>
				</h2>
				<div class="piece-style-grid">
					{#each XIANGQI_PIECE_STYLES as style (style.id)}
						<button
							type="button"
							class="theme-card piece-style-card"
							aria-pressed={config.xqpieces === style.id}
							data-testid="xiangqi-piece-style-{style.id}"
							onclick={() =>
								choose({ xqpieces: style.id }, (id) =>
									app.update(id, { xiangqiPieceStyle: style.id })
								)}
						>
							<span class="piece-preview xq-preview" aria-hidden="true">
								{#each previewPieces as [side, role] (side + role)}
									<span class="piece-cell">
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

			<section class="card span-2" data-testid="xiangqi-board-style-section">
				<h2>
					<Icon name="chess" size={17} />
					<span>{t('settings.xiangqiBoard')}</span>
				</h2>
				<div class="piece-style-grid board-style-grid">
					{#each XIANGQI_BOARD_STYLES as style (style.id)}
						<button
							type="button"
							class="theme-card piece-style-card"
							aria-pressed={config.xqboard === style.id}
							data-testid="xiangqi-board-style-{style.id}"
							onclick={() =>
								choose({ xqboard: style.id }, (id) =>
									app.update(id, { xiangqiBoardStyle: style.id })
								)}
						>
							<span class="board-preview" aria-hidden="true">
								<XiangqiBoardPreview boardStyle={style.id} pieceStyle={config.xqpieces} />
							</span>
							<div class="theme-meta">
								<span>{tDynamic('xqBoard.' + style.id + '.name')}</span>
								{#if config.xqboard === style.id}
									<Icon name="check" size={15} strokeWidth={2.8} />
								{/if}
							</div>
							<span class="theme-tag">{tDynamic('xqBoard.' + style.id + '.tag')}</span>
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
						class={['btn', { 'btn-primary': sound }]}
						aria-pressed={sound}
						data-testid="sound-toggle"
						onclick={() => choose({ sound: !sound }, () => app.setSound(!sound))}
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
					{chooserReset || !readSavedGame() ? t('settings.chooserReset') : t('settings.chooser')}
				</button>
			</section>

			<section class="card span-2" data-testid="engines-section">
				<h2>
					<Icon name="bot" size={17} />
					<span>{t('settings.engines')}</span>
				</h2>
				<EngineDetails />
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
		<div style="margin-top: 12px"><AppVersion /></div>
	</div>
</div>

<style>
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
	.xq-preview .piece-cell {
		background: var(--xq-board, #f2dcb2);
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
</style>
