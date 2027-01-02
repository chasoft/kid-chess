<script lang="ts">
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import FlagIcon from '#lib/components/FlagIcon.svelte';
	import type { SectionId } from './sections.js';
	import { config } from '#lib/url-config.svelte.js';
	import { GAMES, settingApplies, type SettingId } from '#lib/game/catalog.js';
	import { themeName } from '#lib/appearance.js';
	import { themeInfo } from '#lib/themes.js';
	import { pieceSvg } from '#lib/board/piece-art.js';
	import { xiangqiPieceDataUrl } from '#lib/board/xiangqi-styles.js';
	import { pwa } from '#lib/pwa.svelte.js';
	import { LOCALES_INFO, t, tDynamic, type MessageKey } from '#lib/i18n/index.svelte.js';

	/** The current choice of a settings section, drawn at the end of its row in the list. */
	let { id }: { id: SectionId } = $props();

	const chessKeys = ['wK', 'wQ', 'bN', 'bR'];
	const xiangqiPieces = [
		['w', 'k'],
		['w', 'c'],
		['b', 'n'],
		['b', 'r']
	] as const;

	const svgUrl = (svg: string) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);

	const toggles = $derived(
		(
			[
				['coords', 'target', 'settings.coordsTitle', config.coords],
				['kanji', 'target', 'settings.kanjiTitle', config.kanji],
				['evalbar', 'chart', 'settings.evalbarTitle', config.evalbar],
				['threats', 'swords', 'play.showThreats', config.threats],
				['idea', 'sparkles', 'play.showIdea', config.think],
				['boardBackground', 'palette', 'settings.boardBackground', config.boardbg]
			] satisfies [SettingId, IconName, MessageKey, boolean][]
		).filter(([setting, , , on]) => on && settingApplies(setting))
	);

	/** Hides the separator between the rules once the second one drops to its own line. */
	function markWrapped(node: HTMLElement) {
		const rules = [...node.querySelectorAll<HTMLElement>('.rule')];
		const observer = new ResizeObserver(() => {
			node.classList.toggle('wrapped', rules.at(-1)!.offsetTop > rules[0].offsetTop);
		});
		for (const el of [node, ...rules]) observer.observe(el);
		return () => observer.disconnect();
	}
</script>

{#if id === 'language'}
	<span class="preview">
		<FlagIcon locale={config.lang} />
		<span class="name">{LOCALES_INFO.find((l) => l.id === config.lang)?.label}</span>
	</span>
{:else if id === 'mode'}
	<span class="preview">
		<Icon
			name={config.scheme === 'light' ? 'sun' : config.scheme === 'dark' ? 'moon' : 'monitor'}
			size={16}
		/>
		<span class="name">{t(`settings.${config.scheme}`)}</span>
	</span>
{:else if id === 'theme'}
	<span class="preview drawing">
		<span class="colors" aria-hidden="true">
			{#each themeInfo(config.theme).swatches as color, i (i)}
				<span style:background={color}></span>
			{/each}
		</span>
		<span class="name">{themeName(themeInfo(config.theme))}</span>
	</span>
{:else if id === 'chess'}
	<span class="preview drawing">
		<span class="pieces" aria-hidden="true">
			{#each chessKeys as key, i (key)}
				<span class={['cell', { dark: i % 2 === 1 }]}>
					<img src={svgUrl(pieceSvg(config.pieces, key) ?? '')} alt="" />
				</span>
			{/each}
		</span>
		<span class="name">{tDynamic('pieces.' + config.pieces + '.name')}</span>
	</span>
{:else if id === 'xiangqi'}
	<span class="preview drawing">
		<span class="xq-pieces" aria-hidden="true">
			{#each xiangqiPieces as [side, role] (side + role)}
				<img src={xiangqiPieceDataUrl(config.xqpieces, side, role)} alt="" />
			{/each}
		</span>
		<span class="name">{tDynamic('xqBoard.' + config.xqboard + '.name')}</span>
	</span>
{:else if id === 'board'}
	<span class="preview toggles">
		{#each toggles as [setting, icon, label] (setting)}
			<span class="chip" title={t(label)}>
				<Icon name={icon} size={14} />
				<span class="sr-only">{t(label)}</span>
			</span>
		{/each}
	</span>
{:else if id === 'rules'}
	<span class="preview rules" {@attach markWrapped}>
		{#if settingApplies('checkersRules')}
			<span class="rule">
				<Icon name="checkers" size={14} />
				{t(config.rules === '8' ? 'checkers.rules8' : 'checkers.rules10')}
			</span>
		{/if}
		{#if settingApplies('goSize')}
			<span class="rule">
				{#if settingApplies('checkersRules')}
					<span class="separator" aria-hidden="true">૰</span>
				{/if}
				<Icon name="go" size={14} />
				{t('game.go')}
				{t(config.size === 9 ? 'go.size9' : 'go.size13')}
			</span>
		{/if}
	</span>
{:else if id === 'engines'}
	<span class="preview engines" aria-hidden="true">
		{#each GAMES as game (game.type)}
			<span class="engine" style:--light={game.color} style:--dark={game.colorDark}>
				<Icon name={game.icon} size={14} />
			</span>
		{/each}
	</span>
{:else if id === 'app' && pwa.offlineReady}
	<span class="preview">
		<Icon name="wifi-off" size={16} />
		<span class="name">{t('settings.readyOffline')}</span>
	</span>
{:else if id === 'about' && pwa.waiting}
	<span class="preview">
		<span class="name">{t('update.available')}</span>
	</span>
{/if}

<style>
	.preview {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 2px 8px;
		min-width: 0;
		color: var(--muted);
		font-size: 13.5px;
		text-align: right;
	}
	.colors,
	.pieces,
	.xq-pieces {
		display: flex;
		flex: none;
	}
	.colors {
		gap: 3px;
	}
	.colors span {
		width: 18px;
		height: 18px;
		border: 1px solid var(--border);
		border-radius: 5px;
	}
	.pieces {
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: 6px;
	}
	.cell {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		background: var(--board-light, #eeeed2);
	}
	.cell.dark {
		background: var(--board-dark, #769656);
	}
	.cell img {
		width: 24px;
		height: 24px;
	}
	.xq-pieces {
		gap: 2px;
	}
	.xq-pieces img {
		width: 26px;
		height: 26px;
	}
	.toggles,
	.engines {
		gap: 4px;
	}
	.chip,
	.engine {
		display: grid;
		flex: none;
		place-items: center;
		width: 24px;
		height: 24px;
		border-radius: 6px;
	}
	.chip {
		border: 1px solid var(--accent);
		background: var(--accent-soft);
		color: var(--text);
	}
	.engine {
		color: var(--light);
		background: color-mix(in srgb, currentColor 14%, transparent);
	}
	:global([data-resolved-mode='dark']) .engine {
		color: var(--dark);
	}
	/* One line when both fit; the title keeps its width so the rules wrap first. */
	.rules {
		column-gap: 20px;
	}
	.rule {
		position: relative;
	}
	/* Sits in the gap, so showing or hiding it never changes where the line breaks. */
	.separator {
		position: absolute;
		right: 100%;
		width: 20px;
		text-align: center;
	}
	.rules:global(.wrapped) .separator {
		visibility: hidden;
	}
	:global(.s-row:has(.rules) .s-label) {
		flex: 1 0 auto;
	}
	/* Inline, so the icon stays with the first word if a tiny screen wraps the name. */
	.rule :global(svg) {
		display: inline;
		margin-right: 5px;
		vertical-align: -2px;
	}
	/* Phones stack the name under the drawing so the row's title stays on one line. */
	@media (max-width: 479px) {
		.drawing {
			flex-direction: column;
			align-items: flex-end;
		}
	}
	@media (max-width: 359px) {
		.engines {
			max-width: 80px;
		}
	}
</style>
