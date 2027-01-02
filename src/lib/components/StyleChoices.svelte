<script lang="ts">
	import { app } from '#lib/app.svelte.js';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { chooseAppearance, chooseTheme, themeName } from '#lib/appearance.js';
	import { config } from '#lib/url-config.svelte.js';
	import {
		storeBackgammonCheckers,
		storeBackgammonDiceSpeed,
		storeCheckersPieces,
		storeGoStones,
		storeOthelloDiscs,
		storeShogiHands,
		withParams
	} from '#lib/url-config.js';
	import { PIECE_STYLES } from '#lib/board/pieces.js';
	import { pieceSvg } from '#lib/board/piece-art.js';
	import {
		XIANGQI_BOARD_STYLES,
		XIANGQI_PIECE_STYLES,
		xiangqiPieceDataUrl
	} from '#lib/board/xiangqi-styles.js';
	import { shogiPieceCanvas } from '#lib/board/shogi-pieces.js';
	import { setConfig } from '#lib/url-config.svelte.js';
	import Icon from '#lib/components/Icon.svelte';
	import XiangqiBoardPreview from '#lib/components/XiangqiBoardPreview.svelte';
	import { CLASSIC_THEMES, isClassicTheme, themeInfo } from '#lib/themes.js';
	import { t, tDynamic } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';

	let { game, onleave }: { game: GameType; onleave: () => void } = $props();

	const xiangqiLike = $derived(game === 'xiangqi' || game === 'jieqi');
	const previewPieces = [
		['w', 'k'],
		['w', 'c'],
		['b', 'n'],
		['b', 'r']
	] as const;

	// The full list lives in Settings; keep this popover short.
	const quickThemes = $derived(
		isClassicTheme(config.theme) ? CLASSIC_THEMES : [...CLASSIC_THEMES, themeInfo(config.theme)]
	);

	const moreHref = $derived.by(() => {
		const params = new SvelteURLSearchParams(page.url.searchParams.toString());
		params.set('tab', 'theme');
		return withParams('/settings', params);
	});
</script>

{#if game === 'chess'}
	<section class="style-group" data-testid="quick-chess-pieces">
		<h3>{t('settings.chessPieces')}</h3>
		<div class="tile-grid">
			{#each PIECE_STYLES as style (style.id)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.pieces === style.id}
					data-testid="quick-piece-style-{style.id}"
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
					<span class="tile-name">
						{tDynamic('pieces.' + style.id + '.name')}
						{#if config.pieces === style.id}<Icon name="check" size={13} strokeWidth={2.8} />{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
{/if}

{#if game === 'shogi'}
	<section class="style-group" data-testid="quick-shogi-pieces">
		<h3>{t('settings.shogiPieces')}</h3>
		<div class="tile-grid">
			{#each [false, true] as kanji (kanji)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.kanji === kanji}
					data-testid="quick-shogi-{kanji ? 'kanji' : 'moves'}"
					onclick={() => void setConfig({ kanji })}
				>
					<span class="shogi-preview" aria-hidden="true">
						{#each ['king', 'rook', 'silver', 'knight'] as role (role)}
							<img src={shogiPieceCanvas(80, role, kanji).toDataURL()} alt="" />
						{/each}
					</span>
					<span class="tile-name">
						{t(kanji ? 'shogi.style.kanji' : 'shogi.style.moves')}
						{#if config.kanji === kanji}<Icon name="check" size={13} strokeWidth={2.8} />{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
	<section class="style-group" data-testid="quick-shogi-hands">
		<h3>{t('settings.shogiHands')}</h3>
		<div class="tile-grid">
			{#each ['sides', 'bars'] as const as hands (hands)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.hands === hands}
					data-testid="quick-shogi-hands-{hands}"
					onclick={() => {
						void setConfig({ hands });
						storeShogiHands(hands);
					}}
				>
					<span class="hands-preview" data-layout={hands} aria-hidden="true">
						<span class="hp-tray"></span>
						<span class="hp-board"></span>
						<span class="hp-tray"></span>
					</span>
					<span class="tile-name">
						{t(`shogi.hands.${hands}`)}
						{#if config.hands === hands}<Icon name="check" size={13} strokeWidth={2.8} />{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
{/if}

{#if game === 'backgammon'}
	<section class="style-group" data-testid="quick-backgammon-checkers">
		<h3>{t('settings.backgammonCheckers')}</h3>
		<div class="tile-grid">
			{#each ['2d', '3d'] as const as style (style)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.bgcheckers === style}
					data-testid="quick-bg-checkers-{style}"
					onclick={() => {
						void setConfig({ bgcheckers: style });
						storeBackgammonCheckers(style);
					}}
				>
					<span class="bg-checker-preview" aria-hidden="true">
						<svg viewBox="0 0 64 32" width="64" height="32">
							{#if style === '3d'}
								<defs>
									<radialGradient id="sc-bg-w" cx="34%" cy="28%" r="68%">
										<stop offset="0%" stop-color="#ffffff" />
										<stop offset="55%" stop-color="#f2e6d0" />
										<stop offset="100%" stop-color="#b49b76" />
									</radialGradient>
									<radialGradient id="sc-bg-b" cx="32%" cy="26%" r="68%">
										<stop offset="0%" stop-color="#615247" />
										<stop offset="50%" stop-color="#2e241e" />
										<stop offset="100%" stop-color="#0d0a08" />
									</radialGradient>
								</defs>
								<circle cx="20.5" cy="18" r="11" fill="rgba(22,11,4,0.3)" />
								<circle
									cx="19"
									cy="16"
									r="11"
									fill="url(#sc-bg-w)"
									stroke="#9c8360"
									stroke-width="1"
								/>
								<circle
									cx="19"
									cy="16"
									r="7"
									fill="none"
									stroke="rgba(130,104,70,0.35)"
									stroke-width="1"
								/>
								<circle cx="46.5" cy="18" r="11" fill="rgba(22,11,4,0.3)" />
								<circle
									cx="45"
									cy="16"
									r="11"
									fill="url(#sc-bg-b)"
									stroke="#4a3d34"
									stroke-width="1"
								/>
								<circle
									cx="45"
									cy="16"
									r="7"
									fill="none"
									stroke="rgba(255,235,210,0.14)"
									stroke-width="1"
								/>
							{:else}
								<circle cx="19" cy="16" r="11" fill="#fbf7ee" stroke="#a69175" stroke-width="1.5" />
								<circle cx="19" cy="16" r="7.5" fill="none" stroke="#e3d5be" stroke-width="1.2" />
								<circle cx="45" cy="16" r="11" fill="#2a231e" stroke="#6b5b4e" stroke-width="1.5" />
								<circle cx="45" cy="16" r="7.5" fill="none" stroke="#433830" stroke-width="1.2" />
							{/if}
						</svg>
					</span>
					<span class="tile-name">
						{t(`backgammon.checkers.${style}`)}
						{#if config.bgcheckers === style}<Icon name="check" size={13} strokeWidth={2.8} />{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
	<section class="style-group" data-testid="quick-backgammon-dice">
		<h3>{t('settings.backgammonDice')}</h3>
		<div class="tile-grid">
			{#each ['slow', 'normal', 'fast'] as const as speed (speed)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.bgdice === speed}
					data-testid="quick-bg-dice-{speed}"
					onclick={() => {
						void setConfig({ bgdice: speed });
						storeBackgammonDiceSpeed(speed);
					}}
				>
					<span class="tile-name">
						{t(`backgammon.dice.${speed}`)}
						{#if config.bgdice === speed}<Icon name="check" size={13} strokeWidth={2.8} />{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
{/if}

{#if game === 'othello'}
	<section class="style-group" data-testid="quick-othello-discs">
		<h3>{t('settings.othelloDiscs')}</h3>
		<div class="tile-grid">
			{#each ['2d', '3d'] as const as style (style)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.othellodiscs === style}
					data-testid="quick-othello-discs-{style}"
					onclick={() => {
						void setConfig({ othellodiscs: style });
						storeOthelloDiscs(style);
					}}
				>
					<span class="disc-preview othello-preview" aria-hidden="true">
						<svg viewBox="0 0 64 32" width="64" height="32">
							{#if style === '3d'}
								<defs>
									<radialGradient id="sc-oth-b" cx="32%" cy="28%" r="70%">
										<stop offset="0%" stop-color="#5a636e" />
										<stop offset="45%" stop-color="#22272c" />
										<stop offset="100%" stop-color="#0b0e11" />
									</radialGradient>
									<radialGradient id="sc-oth-w" cx="32%" cy="28%" r="70%">
										<stop offset="0%" stop-color="#ffffff" />
										<stop offset="55%" stop-color="#f2eee6" />
										<stop offset="100%" stop-color="#b8b1a3" />
									</radialGradient>
								</defs>
								<circle cx="20.5" cy="18.5" r="10.5" fill="rgba(4,18,10,0.4)" />
								<circle cx="19" cy="17.2" r="10.5" fill="#d5cfc2" />
								<circle cx="19" cy="15.5" r="10.5" fill="url(#sc-oth-b)" />
								<circle
									cx="19"
									cy="15.5"
									r="7.4"
									fill="none"
									stroke="rgba(255,255,255,0.16)"
									stroke-width="0.9"
								/>
								<circle cx="46.5" cy="18.5" r="10.5" fill="rgba(4,18,10,0.4)" />
								<circle cx="45" cy="17.2" r="10.5" fill="#23282e" />
								<circle cx="45" cy="15.5" r="10.5" fill="url(#sc-oth-w)" />
								<circle
									cx="45"
									cy="15.5"
									r="7.4"
									fill="none"
									stroke="rgba(90,82,68,0.25)"
									stroke-width="0.9"
								/>
							{:else}
								<circle
									cx="19"
									cy="16"
									r="10.5"
									fill="#1f2428"
									stroke="#0b0d10"
									stroke-width="1.2"
								/>
								<circle cx="19" cy="16" r="7.5" fill="none" stroke="#3e464f" stroke-width="1" />
								<circle
									cx="45"
									cy="16"
									r="10.5"
									fill="#f8f6f0"
									stroke="#b5afa2"
									stroke-width="1.2"
								/>
								<circle cx="45" cy="16" r="7.5" fill="none" stroke="#ded8cb" stroke-width="1" />
							{/if}
						</svg>
					</span>
					<span class="tile-name">
						{t(`othello.discs.${style}`)}
						{#if config.othellodiscs === style}<Icon
								name="check"
								size={13}
								strokeWidth={2.8}
							/>{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
{/if}

{#if game === 'checkers'}
	<section class="style-group" data-testid="quick-checkers-pieces">
		<h3>{t('settings.checkersPieces')}</h3>
		<div class="tile-grid">
			{#each ['2d', '3d'] as const as style (style)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.checkerspieces === style}
					data-testid="quick-checkers-pieces-{style}"
					onclick={() => {
						void setConfig({ checkerspieces: style });
						storeCheckersPieces(style);
					}}
				>
					<span class="disc-preview checkers-preview" aria-hidden="true">
						<svg viewBox="0 0 64 32" width="64" height="32">
							{#if style === '3d'}
								<defs>
									<radialGradient id="sc-chk-d" cx="32%" cy="28%" r="70%">
										<stop offset="0%" stop-color="#785846" />
										<stop offset="48%" stop-color="#432e23" />
										<stop offset="100%" stop-color="#140c08" />
									</radialGradient>
									<radialGradient id="sc-chk-l" cx="32%" cy="28%" r="70%">
										<stop offset="0%" stop-color="#ffffff" />
										<stop offset="52%" stop-color="#f5ead6" />
										<stop offset="100%" stop-color="#b39973" />
									</radialGradient>
								</defs>
								<circle cx="20.5" cy="18.5" r="10.5" fill="rgba(18,9,3,0.38)" />
								<circle cx="19" cy="17.2" r="10.5" fill="#23160f" />
								<circle cx="19" cy="15.5" r="10.5" fill="url(#sc-chk-d)" />
								<circle
									cx="19"
									cy="15.5"
									r="7.4"
									fill="none"
									stroke="rgba(255,224,194,0.2)"
									stroke-width="1"
								/>
								<circle cx="46.5" cy="18.5" r="10.5" fill="rgba(18,9,3,0.38)" />
								<circle cx="45" cy="17.4" r="10.5" fill="#a8906d" />
								<circle cx="45" cy="15.3" r="10.5" fill="url(#sc-chk-l)" />
								<circle
									cx="45"
									cy="15.3"
									r="7.4"
									fill="none"
									stroke="rgba(120,94,58,0.32)"
									stroke-width="1"
								/>
								<polygon
									points="40.5,17.8 40.5,13.6 42.8,15.5 45,12.4 47.2,15.5 49.5,13.6 49.5,17.8"
									fill="#f4ba36"
									stroke="#7c4c06"
									stroke-width="0.9"
									stroke-linejoin="round"
								/>
							{:else}
								<circle
									cx="19"
									cy="16"
									r="10.5"
									fill="#3b2a22"
									stroke="#1c120d"
									stroke-width="1.2"
								/>
								<circle cx="19" cy="16" r="7.4" fill="none" stroke="#6b4c3b" stroke-width="1.1" />
								<circle
									cx="45"
									cy="16"
									r="10.5"
									fill="#f6efe2"
									stroke="#b9a98f"
									stroke-width="1.2"
								/>
								<circle cx="45" cy="16" r="7.4" fill="none" stroke="#d8cbb4" stroke-width="1.1" />
								<polygon
									points="40.5,18.4 40.5,14.2 42.8,16.1 45,13 47.2,16.1 49.5,14.2 49.5,18.4"
									fill="#f2b632"
									stroke="#9a6a0a"
									stroke-width="0.8"
								/>
							{/if}
						</svg>
					</span>
					<span class="tile-name">
						{t(`checkers.pieces.${style}`)}
						{#if config.checkerspieces === style}<Icon
								name="check"
								size={13}
								strokeWidth={2.8}
							/>{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
{/if}

{#if game === 'go'}
	<section class="style-group" data-testid="quick-go-stones">
		<h3>{t('settings.goStones')}</h3>
		<div class="tile-grid">
			{#each ['2d', '3d'] as const as style (style)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.gostones === style}
					data-testid="quick-go-stones-{style}"
					onclick={() => {
						void setConfig({ gostones: style });
						storeGoStones(style);
					}}
				>
					<span class="disc-preview go-preview" aria-hidden="true">
						<svg viewBox="0 0 64 32" width="64" height="32">
							<line
								x1="0"
								y1="16"
								x2="64"
								y2="16"
								stroke="#6b4d24"
								stroke-width="1"
								opacity="0.6"
							/>
							<line
								x1="19"
								y1="0"
								x2="19"
								y2="32"
								stroke="#6b4d24"
								stroke-width="1"
								opacity="0.6"
							/>
							<line
								x1="45"
								y1="0"
								x2="45"
								y2="32"
								stroke="#6b4d24"
								stroke-width="1"
								opacity="0.6"
							/>
							{#if style === '3d'}
								<defs>
									<radialGradient id="sc-go-b" cx="32%" cy="28%" r="72%">
										<stop offset="0%" stop-color="#636c77" />
										<stop offset="35%" stop-color="#2b3037" />
										<stop offset="100%" stop-color="#07080a" />
									</radialGradient>
									<radialGradient id="sc-go-w" cx="32%" cy="28%" r="72%">
										<stop offset="0%" stop-color="#ffffff" />
										<stop offset="52%" stop-color="#f5f2eb" />
										<stop offset="100%" stop-color="#b0a99b" />
									</radialGradient>
								</defs>
								<circle cx="20.6" cy="18" r="10.5" fill="rgba(20,12,4,0.38)" />
								<circle cx="19" cy="16" r="10.5" fill="url(#sc-go-b)" />
								<circle cx="46.6" cy="18" r="10.5" fill="rgba(20,12,4,0.36)" />
								<circle
									cx="45"
									cy="16"
									r="10.5"
									fill="url(#sc-go-w)"
									stroke="rgba(130,122,108,0.45)"
									stroke-width="0.7"
								/>
							{:else}
								<circle
									cx="19"
									cy="16"
									r="10.5"
									fill="#1f2328"
									stroke="#0b0d10"
									stroke-width="1.1"
								/>
								<circle
									cx="45"
									cy="16"
									r="10.5"
									fill="#fbfaf7"
									stroke="#b8b2a6"
									stroke-width="1.1"
								/>
							{/if}
						</svg>
					</span>
					<span class="tile-name">
						{t(`go.stones.${style}`)}
						{#if config.gostones === style}<Icon name="check" size={13} strokeWidth={2.8} />{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
{/if}

{#if xiangqiLike}
	<section class="style-group" data-testid="quick-xiangqi-pieces">
		<h3>{t('settings.xiangqiPieces')}</h3>
		<div class="tile-grid">
			{#each XIANGQI_PIECE_STYLES as style (style.id)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.xqpieces === style.id}
					data-testid="quick-xiangqi-piece-style-{style.id}"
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
					<span class="tile-name">
						{tDynamic('xqPieces.' + style.id + '.name')}
						{#if config.xqpieces === style.id}<Icon name="check" size={13} strokeWidth={2.8} />{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
	<section class="style-group" data-testid="quick-xiangqi-board">
		<h3>{t('settings.xiangqiBoard')}</h3>
		<div class="tile-grid">
			{#each XIANGQI_BOARD_STYLES as style (style.id)}
				<button
					type="button"
					class="tile"
					aria-pressed={config.xqboard === style.id}
					data-testid="quick-xiangqi-board-style-{style.id}"
					onclick={() =>
						chooseAppearance({ xqboard: style.id }, (id) =>
							app.update(id, { xiangqiBoardStyle: style.id })
						)}
				>
					<span class="board-preview" aria-hidden="true">
						<XiangqiBoardPreview boardStyle={style.id} pieceStyle={config.xqpieces} />
					</span>
					<span class="tile-name">
						{tDynamic('xqBoard.' + style.id + '.name')}
						{#if config.xqboard === style.id}<Icon name="check" size={13} strokeWidth={2.8} />{/if}
					</span>
				</button>
			{/each}
		</div>
	</section>
{/if}

<section class="style-group" data-testid="quick-theme">
	<h3>{t('settings.theme')}</h3>
	<div class="tile-grid">
		{#each quickThemes as theme (theme.id)}
			<button
				type="button"
				class="tile"
				aria-pressed={config.theme === theme.id}
				data-testid="quick-theme-{theme.id}"
				onclick={() => chooseTheme(theme)}
			>
				<span class="swatches" aria-hidden="true">
					{#each theme.swatches as color, i (i)}
						<span style="background: {color}"></span>
					{/each}
				</span>
				<span class="tile-name">
					{themeName(theme)}
					{#if config.theme === theme.id}<Icon name="check" size={13} strokeWidth={2.8} />{/if}
				</span>
			</button>
		{/each}
		<a
			class="tile more"
			href={resolve(moreHref as '/')}
			data-testid="quick-theme-more"
			onclick={onleave}
		>
			{t('settings.themeMore')}
		</a>
	</div>
</section>

<style>
	.style-group {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	h3 {
		margin: 0;
		font-size: 12px;
		font-weight: 800;
		color: var(--muted);
	}
	.shogi-preview {
		display: flex;
		justify-content: center;
		gap: 2px;
	}
	.shogi-preview img {
		width: 22px;
		height: 22px;
	}
	.bg-checker-preview,
	.disc-preview {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 36px;
		border-radius: 4px;
		border: 1px solid var(--border);
		background: #e7d4b1;
	}
	.othello-preview {
		background: #236b3c;
	}
	.checkers-preview {
		background: linear-gradient(
			90deg,
			var(--board-dark, #b58863) 50%,
			var(--board-light, #f0d9b5) 50%
		);
	}
	.go-preview {
		background: #e5be7a;
	}
	.hands-preview {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 3px;
		height: 36px;
		padding: 3px;
		border-radius: 4px;
		border: 1px solid var(--border);
		background: var(--bg);
	}
	.hands-preview[data-layout='bars'] {
		flex-direction: column;
		gap: 2px;
	}
	.hp-board {
		width: 24px;
		height: 24px;
		border-radius: 2px;
		background: #e9c583;
		border: 1px solid #9a7438;
		flex-shrink: 0;
	}
	.hands-preview[data-layout='bars'] .hp-board {
		width: 16px;
		height: 16px;
	}
	.hp-tray {
		border-radius: 2px;
		border: 1px dashed var(--accent);
		background: var(--accent-soft);
	}
	.hands-preview[data-layout='sides'] .hp-tray {
		width: 9px;
		height: 24px;
	}
	.hands-preview[data-layout='bars'] .hp-tray {
		width: 26px;
		height: 5px;
	}
	.tile-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
		gap: 6px;
	}
	.tile {
		display: flex;
		flex-direction: column;
		gap: 5px;
		padding: 6px;
		border-radius: 6px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		text-align: left;
		font: inherit;
	}
	.tile[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--surface);
		box-shadow: 0 0 0 2px var(--accent-soft);
	}
	.tile-name {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		font-size: 12px;
		font-weight: 800;
	}
	.piece-preview {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		border-radius: 4px;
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
	.xq-strip {
		--xq-line-color: var(--xq-line, #3e2513);
		position: relative;
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		align-items: center;
		padding: 4px 0;
		border: 1px solid var(--border);
		border-radius: 4px;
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
		top: -4px;
		bottom: -4px;
		left: 50%;
		border-left: 1px solid var(--xq-line-color);
		opacity: 0.7;
	}
	.xq-spot img {
		position: relative;
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 1;
	}
	.board-preview {
		display: block;
		border-radius: 4px;
		border: 1px solid var(--border);
		background: var(--xq-board, #f2dcb2);
		color: var(--xq-line, #3e2513);
		overflow: hidden;
	}
	.tile.more {
		align-items: center;
		justify-content: center;
		border-style: dashed;
		color: var(--accent);
		font-size: 12px;
		font-weight: 700;
		text-align: center;
		text-decoration: none;
	}
</style>
