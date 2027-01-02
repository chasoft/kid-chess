<script lang="ts">
	import CheckboxOption from '#lib/components/CheckboxOption.svelte';
	import AppVersion from '#lib/components/AppVersion.svelte';
	import GameArt from '#lib/components/GameArt.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { chooseGame, config } from '#lib/url-config.svelte.js';
	import { chooseAppearance } from '#lib/appearance.js';
	import type { Locale } from '#lib/i18n/index.svelte.js';
	import ProfileChip from '#lib/components/ProfileChip.svelte';
	import SegmentedToggle from '#lib/components/SegmentedToggle.svelte';
	import FlagIcon from '#lib/components/FlagIcon.svelte';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';
	import { GAMES, gameInfo } from '#lib/game/catalog.js';
	import { app } from '#lib/app.svelte.js';
	import { readRememberChoice, saveDefaultGame } from '#lib/default-game.js';

	// Follows the active profile, and stays editable until the next switch.
	let remember = $derived(readRememberChoice(app.activeId));

	const rememberLabel = $derived(
		app.active ? t('chooser.rememberFor', { name: app.active.name }) : t('chooser.remember')
	);

	function pick(game: GameType) {
		if (!app.guest) {
			saveDefaultGame(remember ? game : null, app.activeId);
			if (remember) void app.setPreferredGame(game);
		}
		void chooseGame(game);
	}

	type View = 'grid' | 'list';
	const view = $derived<View>(page.url.searchParams.get('view') === 'list' ? 'list' : 'grid');

	function setView(next: View) {
		const params = new SvelteURLSearchParams(page.url.searchParams.toString());
		if (next === 'grid') params.delete('view');
		else params.set('view', next);
		const q = params.toString();
		void goto(resolve((page.url.pathname + (q ? '?' + q : '')) as '/'), {
			replaceState: true,
			reset: false
		});
	}

	// Grid: fit whole tiles only, paginate the rest.
	const GAP = 12;
	const MAX_W = 300;
	const MIN_W = 140; // below this the name and tagline stop being readable, so paginate instead
	const WIDE_MIN_W = 180;
	const ASPECT = 0.82; // height / width
	let area: HTMLDivElement | undefined = $state();
	let cols = $state(2);
	let rows = $state(2);
	let tileW = $state(160);
	let pageIndex = $state(0);

	type Fit = { cols: number; rows: number; tileW: number };

	function layout(w: number, h: number, n: number): Fit {
		const c = w >= 3 * WIDE_MIN_W + 2 * GAP ? 3 : 2;
		const availableRows = Math.max(1, Math.floor((h + GAP) / (MIN_W * ASPECT + GAP)));
		const r = Math.max(1, Math.min(Math.ceil(n / c), availableRows));
		const tw = Math.max(
			0,
			Math.min(MAX_W, (w - GAP * (c - 1)) / c, (h - GAP * (r - 1)) / (r * ASPECT))
		);
		return { cols: c, rows: r, tileW: tw };
	}

	function fit() {
		if (!area) return;
		const w = area.clientWidth;
		if (!w || !area.clientHeight) return;
		const n = GAMES.length;
		const rememberRow = area.querySelector('.remember');
		const stackGap = 12;
		const rememberH = rememberRow instanceof HTMLElement ? rememberRow.offsetHeight : 0;
		const base = area.clientHeight - rememberH - stackGap;
		if (base <= 0) return;
		let best = layout(w, base, n);
		if (best && best.cols * best.rows < n) {
			const pagerH = parseFloat(getComputedStyle(area).getPropertyValue('--btn-height')) || 38;
			const paged = layout(w, base - pagerH - stackGap, n);
			if (paged) best = paged;
		}
		cols = best.cols;
		rows = best.rows;
		tileW = Math.floor(best.tileW);
	}

	$effect(() => {
		if (!area) return;
		const ro = new ResizeObserver(() => fit());
		ro.observe(area);
		fit();
		return () => ro.disconnect();
	});

	const perPage = $derived(cols * rows);
	const pages = $derived(Math.max(1, Math.ceil(GAMES.length / perPage)));
	const current = $derived(Math.min(pageIndex, pages - 1));
	const shown = $derived(GAMES.slice(current * perPage, current * perPage + perPage));

	function go(n: number) {
		pageIndex = Math.max(0, Math.min(pages - 1, n));
	}

	let swipeX = 0;
	let swipeY = 0;
	function swipeStart(e: PointerEvent) {
		swipeX = e.clientX;
		swipeY = e.clientY;
	}
	function swipeEnd(e: PointerEvent) {
		const dx = e.clientX - swipeX;
		const dy = e.clientY - swipeY;
		if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) go(current + (dx < 0 ? 1 : -1));
	}
</script>

{#snippet viewIcon(v: View)}
	{#if v === 'grid'}
		<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
			<rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" />
			<rect x="13" y="3" width="8" height="8" rx="1.5" fill="currentColor" />
			<rect x="3" y="13" width="8" height="8" rx="1.5" fill="currentColor" />
			<rect x="13" y="13" width="8" height="8" rx="1.5" fill="currentColor" />
		</svg>
	{:else}
		<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
			<rect x="3" y="4" width="5" height="5" rx="1.2" fill="currentColor" />
			<rect x="10" y="5.5" width="11" height="2" rx="1" fill="currentColor" />
			<rect x="3" y="14" width="5" height="5" rx="1.2" fill="currentColor" />
			<rect x="10" y="15.5" width="11" height="2" rx="1" fill="currentColor" />
		</svg>
	{/if}
{/snippet}

{#snippet languageFlag(lang: string)}
	<FlagIcon locale={lang === 'vi' ? 'vi' : 'en'} />
{/snippet}

<section class="chooser" data-testid="game-chooser" data-view={view}>
	<div class="chooser-inner">
		<header class="chooser-head">
			<div class="brand">
				<img class="brand-logo" src="/icons/icon.svg" alt="" width="40" height="40" />
				<div>
					<h1><span class="brand-a">a</span>Chess</h1>
					<p class="lead">{t('game.choose')}</p>
				</div>
			</div>
			<div class="chooser-controls">
				<SegmentedToggle
					label={t('chooser.view')}
					value={view}
					options={[
						{
							value: 'grid',
							label: t('chooser.gridShort'),
							ariaLabel: t('chooser.gridView'),
							testid: 'view-grid'
						},
						{
							value: 'list',
							label: t('chooser.listShort'),
							ariaLabel: t('chooser.listView'),
							testid: 'view-list'
						}
					]}
					onchange={setView}
					icon={viewIcon}
				/>
				<SegmentedToggle
					label={t('settings.language')}
					value={config.lang}
					options={[
						{
							value: 'vi',
							label: 'VI',
							ariaLabel: 'VI – Tiếng Việt',
							testid: 'chooser-lang-vi',
							lang: 'vi'
						},
						{
							value: 'en',
							label: 'EN',
							ariaLabel: 'EN – English',
							testid: 'chooser-lang-en',
							lang: 'en'
						}
					]}
					onchange={(lang) =>
						chooseAppearance({ lang: lang as Locale }, (id) =>
							app.update(id, { locale: lang as Locale })
						)}
					leading={languageFlag}
				/>
				<!-- Narrow screens show the chip in the top bar instead. -->
				<div class="head-chip"><ProfileChip testid="profile-chip-head" /></div>
			</div>
		</header>

		{#if view === 'grid'}
			<div
				class="grid-area"
				bind:this={area}
				data-testid="chooser-grid"
				onpointerdown={swipeStart}
				onpointerup={swipeEnd}
			>
				<div class="grid-stack">
					<div
						class="grid"
						style:grid-template-columns="repeat({cols}, {tileW}px)"
						style:--tile-w="{tileW}px"
					>
						{#each shown as g (g.type)}
							<button
								type="button"
								class="tile"
								data-testid={'choose-' + g.type}
								style="--game-light: {gameInfo(g.type).color}; --game-dark: {gameInfo(g.type)
									.colorDark}"
								onclick={() => pick(g.type)}
							>
								<span class="tile-art"><GameArt game={g.type} fill /></span>
								<span class="tile-copy">
									<strong>{t(gameInfo(g.type).name)}</strong>
									<span>{t(gameInfo(g.type).tagline)}</span>
								</span>
								{#if g.isNew}<span class="badge">{t('picker.new')}</span>{/if}
							</button>
						{/each}
					</div>
					{#if pages > 1}
						<div class="pager" data-testid="chooser-pager">
							<button
								type="button"
								class="btn-icon pager-btn"
								aria-label={t('chooser.prevPage')}
								disabled={current === 0}
								onclick={() => go(current - 1)}
							>
								<Icon name="arrow-left" size={18} />
							</button>
							<div class="dots">
								{#each { length: pages }, i (i)}
									<button
										type="button"
										class="dot"
										aria-label={t('chooser.page', { page: i + 1 })}
										aria-current={i === current ? 'true' : undefined}
										onclick={() => go(i)}
									></button>
								{/each}
							</div>
							<button
								type="button"
								class="btn-icon pager-btn"
								aria-label={t('chooser.nextPage')}
								disabled={current === pages - 1}
								onclick={() => go(current + 1)}
							>
								<Icon name="arrow-right" size={18} />
							</button>
						</div>
					{/if}
					{#if !app.guest}
						<div class="remember">
							<CheckboxOption
								testid="remember-choice"
								label={rememberLabel}
								bind:checked={remember}
							/>
						</div>
					{/if}
				</div>
			</div>
		{:else}
			<div class="list-area">
				<div class="list" data-testid="chooser-list">
					{#each GAMES as g (g.type)}
						<button
							type="button"
							class="row"
							data-testid={'choose-' + g.type}
							style="--game-light: {gameInfo(g.type).color}; --game-dark: {gameInfo(g.type)
								.colorDark}"
							onclick={() => pick(g.type)}
						>
							<span class="row-art"><GameArt game={g.type} /></span>
							<span class="row-copy">
								<strong>{t(gameInfo(g.type).name)}</strong>
								<span>{t(gameInfo(g.type).tagline)}</span>
							</span>
							{#if g.isNew}<span class="badge row-badge">{t('picker.new')}</span>{/if}
							<Icon name="chevron-right" size={18} />
						</button>
					{/each}
				</div>
				{#if !app.guest}
					<div class="remember">
						<CheckboxOption
							testid="remember-choice"
							label={rememberLabel}
							bind:checked={remember}
						/>
					</div>
				{/if}
			</div>
		{/if}
		<div class="chooser-foot">
			<AppVersion />
		</div>
	</div>
</section>

<style>
	.chooser {
		height: 100%;
		width: 100%;
		overflow: hidden;
		display: flex;
		justify-content: stretch;
		padding: 16px 24px 10px;
	}
	.chooser-inner {
		width: 100%;
		height: 100%;
		min-height: 0;
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.chooser-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		flex-shrink: 0;
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 10px;
		min-width: 0;
	}
	.brand-logo {
		width: clamp(40px, 4.2vw, 64px);
		height: clamp(40px, 4.2vw, 64px);
		border-radius: 8px;
		transform: rotate(-6deg);
	}
	h1 {
		margin: 0;
		font-size: clamp(26px, 2.6vw, 40px);
		font-weight: 900;
		line-height: 1;
		letter-spacing: -0.03em;
	}
	.brand-a {
		color: #2f7d4a;
	}
	:global(html[data-resolved-mode='dark']) .brand-a {
		color: #6cc585;
	}
	.lead {
		margin: 2px 0 0;
		font-size: clamp(14px, 1.3vw, 20px);
		font-weight: 700;
		opacity: 0.8;
	}
	.chooser-controls {
		display: flex;
		align-items: stretch;
		gap: 8px;
		margin-left: auto;
		flex-shrink: 0;
	}
	/* The profile chip is as tall as the toggles beside it. */
	.head-chip {
		display: flex;
	}
	.head-chip :global(.profile-chip) {
		height: auto;
		padding-left: 8px;
		border-radius: 23px;
	}

	.grid-area {
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
		display: grid;
		place-items: safe center;
		touch-action: pan-y;
	}
	.grid-stack {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
		max-width: 100%;
	}
	.grid {
		display: grid;
		gap: 12px;
		justify-content: center;
	}
	.tile {
		position: relative;
		width: var(--tile-w);
		aspect-ratio: 100 / 82;
		display: flex;
		flex-direction: column;
		padding: 0;
		overflow: hidden;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		color: var(--text);
		text-align: left;
		font: inherit;
		cursor: pointer;
		box-shadow: var(--shadow);
		transition: box-shadow 0.16s ease;
	}
	.tile:hover {
		box-shadow: var(--shadow-lg);
	}
	.tile,
	.row {
		--game-color: var(--game-light);
	}
	:global(html[data-resolved-mode='dark']) .tile,
	:global(html[data-resolved-mode='dark']) .row {
		--game-color: var(--game-dark);
	}
	@media (hover: hover) {
		.tile,
		.row {
			transition: box-shadow 150ms ease;
		}
		.tile:hover,
		.tile:focus-visible,
		.row:hover,
		.row:focus-visible {
			box-shadow: 0 0 0 3px var(--game-color);
		}
	}
	.tile:active {
		box-shadow: var(--shadow);
	}
	.tile:focus-visible,
	.row:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.tile-art {
		position: absolute;
		inset: 0;
		display: block;
	}
	.tile-copy {
		position: absolute;
		left: 0;
		right: 0;
		bottom: 0;
		z-index: 1;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		padding: 28px 10px 8px;
		background: linear-gradient(
			to top,
			rgba(20, 12, 6, 0.82),
			rgba(20, 12, 6, 0.45) 55%,
			transparent
		);
		color: #fff;
		text-align: left;
	}
	.tile-copy strong,
	.row-copy strong {
		font-size: 16px;
		font-weight: 800;
		line-height: 1.2;
	}
	.tile-copy span {
		font-size: 12.5px;
		line-height: 1.25;
		color: #fff;
		opacity: 0.92;
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.row-copy span {
		font-size: 12.5px;
		line-height: 1.25;
		opacity: 0.75;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.badge {
		position: absolute;
		z-index: 2;
		top: 8px;
		right: 8px;
		padding: 1px 6px;
		border-radius: 4px;
		background: #9a3412;
		color: #fff;
		font-size: 11px;
		font-weight: 800;
	}

	.pager {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 12px;
		flex-shrink: 0;
	}
	.pager-btn {
		display: grid;
		place-items: center;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		cursor: pointer;
	}
	.pager-btn:disabled {
		opacity: 0.4;
		cursor: default;
	}
	.dots {
		display: flex;
		gap: 6px;
	}
	.dot {
		width: 10px;
		height: 10px;
		min-height: 0;
		padding: 0;
		border-radius: 3px;
		border: 0;
		background: var(--border-strong);
		cursor: pointer;
	}
	.dot[aria-current='true'] {
		background: var(--accent);
	}

	.list-area {
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
		display: flex;
		flex-direction: column;
		align-items: center;
	}
	.list {
		flex: 0 1 auto;
		min-height: 0;
		width: min(720px, 100%);
		margin-top: auto;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 2px 6px 2px 2px;
	}
	.row {
		position: relative;
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 8px 12px 8px 8px;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		text-align: left;
		font: inherit;
		cursor: pointer;
		flex-shrink: 0;
	}
	.row:hover {
		background: var(--surface-hover);
	}
	.row-art {
		position: relative;
		display: block;
		width: 84px;
		height: 64px;
		border-radius: 6px;
		overflow: hidden;
		flex-shrink: 0;
	}
	.row-copy {
		display: flex;
		flex-direction: column;
		flex: 1 1 auto;
		min-width: 0;
	}
	.row-badge {
		position: static;
		flex-shrink: 0;
	}

	.chooser-foot {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 12px;
		flex-shrink: 0;
	}
	.list-area .remember {
		margin-top: 12px;
		margin-bottom: auto;
	}
	.remember {
		display: flex;
		justify-content: center;
		align-self: center;
		flex-shrink: 0;
	}
	@media (min-width: 900px) {
		.list-area {
			margin-inline: -6px;
		}
	}
	@media (max-width: 899px) {
		.chooser {
			padding: 12px 16px 10px;
		}
		.list-area {
			margin-inline: 2px;
		}
		.head-chip {
			display: none;
		}
		/* The top bar already shows aChess. */
		.brand-logo,
		h1 {
			display: none;
		}
		.lead {
			margin: 0;
			font-size: clamp(20px, 4.6vw, 28px);
		}
	}
	@media (max-width: 480px) {
		.chooser {
			padding: 10px 12px 8px;
		}
		.chooser-head {
			gap: 8px;
		}
		.lead {
			font-size: 16px;
			line-height: 1.15;
		}
		h1 {
			font-size: 22px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tile,
		.row {
			transition: none;
		}
		.tile:active,
		.row:active {
			transform: none;
		}
	}
</style>
