<script lang="ts">
	import CheckboxOption from '#lib/components/CheckboxOption.svelte';
	import AppVersion from '#lib/components/AppVersion.svelte';
	import GameArt from '#lib/components/GameArt.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { chooseGame } from '#lib/url-config.svelte.js';
	import { page } from '$app/state';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';
	import { GAMES, gameInfo } from '#lib/game/catalog.js';
	import { app } from '#lib/app.svelte.js';
	import { readRememberChoice, saveDefaultGame } from '#lib/default-game.js';

	let remember = $state(readRememberChoice());

	function pick(game: GameType) {
		saveDefaultGame(remember ? game : null);
		if (remember) void app.setPreferredGame(game);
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
	const ASPECT = 0.82; // height / width
	let area: HTMLDivElement | undefined = $state();
	let cols = $state(2);
	let rows = $state(2);
	let tileW = $state(160);
	let pageIndex = $state(0);

	type Fit = { cols: number; rows: number; tileW: number; score: number[] };

	function betterFit(best: Fit | null, next: Fit) {
		if (!best) return true;
		return next.score.some(
			(v, i) =>
				v !== best.score[i] &&
				v > best.score[i] &&
				next.score.slice(0, i).every((u, j) => u === best.score[j])
		);
	}

	function layout(w: number, h: number, n: number): Fit | null {
		let best: Fit | null = null;
		for (let c = 1; c <= Math.min(n, 6); c++) {
			let tw = Math.min(MAX_W, (w - GAP * (c - 1)) / c);
			let th = tw * ASPECT;
			if (th > h) {
				th = h;
				tw = h / ASPECT;
			}
			const r = Math.max(1, Math.floor((h + GAP) / (th + GAP)));
			const used = Math.min(c, n);
			const cap = c * r;
			// Prefer readable tiles, then every game on one page, then bigger tiles, then more tiles per page.
			const score = [
				tw >= MIN_W ? 1 : 0,
				cap >= n ? 1 : 0,
				Math.round(tw),
				Math.min(cap, n),
				-used
			];
			const next = { cols: used, rows: r, tileW: tw, score };
			if (betterFit(best, next)) best = next;
		}
		return best;
	}

	function fit() {
		if (!area) return;
		const w = area.clientWidth;
		if (!w || !area.clientHeight) return;
		const n = GAMES.length;
		const remember = area.querySelector('.remember');
		const stackGap = 12;
		const rememberH = remember instanceof HTMLElement ? remember.offsetHeight : 0;
		const base = area.clientHeight - rememberH - stackGap;
		if (base <= 0) return;
		let best = layout(w, base, n);
		if (best && best.cols * best.rows < n) {
			const pagerH = parseFloat(getComputedStyle(area).getPropertyValue('--btn-height')) || 38;
			const paged = layout(w, base - pagerH - stackGap, n);
			if (paged) best = paged;
		}
		if (!best) return;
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
			<div class="view-toggle" role="group" aria-label={t('chooser.view')}>
				<button
					type="button"
					aria-pressed={view === 'grid'}
					aria-label={t('chooser.gridView')}
					title={t('chooser.gridView')}
					data-testid="view-grid"
					onclick={() => setView('grid')}
				>
					<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
						<rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" />
						<rect x="13" y="3" width="8" height="8" rx="1.5" fill="currentColor" />
						<rect x="3" y="13" width="8" height="8" rx="1.5" fill="currentColor" />
						<rect x="13" y="13" width="8" height="8" rx="1.5" fill="currentColor" />
					</svg>
					<span class="view-label">{t('chooser.gridShort')}</span>
				</button>
				<button
					type="button"
					aria-pressed={view === 'list'}
					aria-label={t('chooser.listView')}
					title={t('chooser.listView')}
					data-testid="view-list"
					onclick={() => setView('list')}
				>
					<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
						<rect x="3" y="4" width="5" height="5" rx="1.2" fill="currentColor" />
						<rect x="10" y="5.5" width="11" height="2" rx="1" fill="currentColor" />
						<rect x="3" y="14" width="5" height="5" rx="1.2" fill="currentColor" />
						<rect x="10" y="15.5" width="11" height="2" rx="1" fill="currentColor" />
					</svg>
					<span class="view-label">{t('chooser.listShort')}</span>
				</button>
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
								class="pager-btn"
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
								class="pager-btn"
								aria-label={t('chooser.nextPage')}
								disabled={current === pages - 1}
								onclick={() => go(current + 1)}
							>
								<Icon name="arrow-right" size={18} />
							</button>
						</div>
					{/if}
					<div class="remember">
						<CheckboxOption
							testid="remember-choice"
							label={t('chooser.remember')}
							bind:checked={remember}
						/>
					</div>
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
				<div class="remember">
					<CheckboxOption
						testid="remember-choice"
						label={t('chooser.remember')}
						bind:checked={remember}
					/>
				</div>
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
	.view-toggle {
		display: inline-flex;
		gap: 4px;
		padding: 3px;
		height: var(--btn-height-touch);
		margin-left: auto;
		box-sizing: border-box;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		flex-shrink: 0;
	}
	.view-toggle button {
		min-width: var(--btn-height);
		height: 100%;
		padding: 0 8px;
		gap: 6px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 0;
		border: 0;
		border-radius: 5px;
		background: transparent;
		color: var(--text);
		cursor: pointer;
	}
	.view-label {
		display: none;
		font-size: 14px;
		font-weight: 750;
	}
	.view-toggle button[aria-pressed='true'] {
		background: var(--accent);
		color: var(--accent-text);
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
		width: var(--btn-height);
		height: var(--btn-height);
		min-height: 0;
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
		scrollbar-width: auto;
	}
	.list::-webkit-scrollbar {
		width: 14px;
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
		.view-label {
			display: inline;
		}
		.view-toggle button {
			padding: 0 12px;
		}
	}
	@media (max-width: 720px) {
		.view-toggle {
			height: var(--btn-height-touch);
		}
		.view-toggle button {
			min-width: var(--btn-height-touch);
			padding: 0;
		}
	}
	@media (max-width: 899px) {
		.chooser {
			padding: 12px 16px 10px;
		}
		.list-area {
			margin-inline: 2px;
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
