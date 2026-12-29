<script lang="ts">
	import { onMount } from 'svelte';
	import { keepParams } from '#lib/url-config.svelte.js';
	import { replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { liveQuery } from 'dexie';
	import { db } from '#lib/db.js';
	import { app } from '#lib/app.svelte.js';
	import BotAvatar from '#lib/components/BotAvatar.svelte';
	import EvalGraph from '#lib/components/EvalGraph.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import {
		MOVE_QUALITIES,
		QUALITY_INFO,
		accuracyTrend,
		levelsBeaten,
		sortNewest,
		summarize
	} from '#lib/analytics/analytics.js';
	import { LEVELS } from '#lib/engine/levels.js';
	import type { Game, GameType } from '#lib/types.js';
	import { i18n, t, tDynamic } from '#lib/i18n/index.svelte.js';

	let games = $state<Game[]>([]);

	$effect(() => {
		const id = app.activeId;
		if (!app.ready || !id) {
			games = [];
			return;
		}
		const sub = liveQuery(() => db.games.where('profileId').equals(id).toArray()).subscribe(
			(rows) => (games = rows)
		);
		return () => sub.unsubscribe();
	});

	const stats = $derived(summarize(games));
	const beaten = $derived(levelsBeaten(games));
	const newest = $derived(sortNewest(games));

	type Filter = 'all' | GameType;
	let filter = $state<Filter>('all');
	const listed = $derived(newest.filter((g) => filter === 'all' || g.gameType === filter));

	let pickedId = $state<string | null>(null);
	const queryId = $derived(page.url.searchParams.get('replay'));
	let replaying = $state(false);
	$effect(() => {
		if (queryId) {
			pickedId = queryId;
			replaying = true;
		}
	});
	const picked = $derived(games.find((g) => g.id === pickedId) ?? null);
	const loadReplay = () => import('#lib/components/Replay.svelte');
	let Replay = $state.raw<Awaited<ReturnType<typeof loadReplay>>['default'] | null>(null);
	$effect(() => {
		if (replaying && picked && !Replay) void loadReplay().then((m) => (Replay = m.default));
	});
	onMount(() => {
		const preload = () => void loadReplay().then((m) => (Replay = m.default));
		if (typeof requestIdleCallback === 'function') requestIdleCallback(preload, { timeout: 3000 });
		else setTimeout(preload, 1500);
	});

	const trend = $derived(accuracyTrend(games));
	const trendLine = $derived(
		trend
			.map((t, i) => {
				const x = trend.length < 2 ? 160 : 10 + (i / (trend.length - 1)) * 300;
				const y = 110 - (t.accuracy / 100) * 100;
				return `${x.toFixed(1)},${y.toFixed(1)}`;
			})
			.join(' ')
	);

	const VARIANTS: { type: GameType; icon: 'chess' | 'xiangqi' }[] = [
		{ type: 'chess', icon: 'chess' },
		{ type: 'xiangqi', icon: 'xiangqi' }
	];

	function opponent(g: Game) {
		return g.mode === 'bot'
			? t('progress.levelBot', { level: g.botLevel ?? '?' })
			: t('play.twoPlayers');
	}
	function variantLabel(g: Game) {
		return g.gameType === 'xiangqi' ? t('game.xiangqi') : t('game.chess');
	}
	function dateLabel(iso: string) {
		return new Date(iso).toLocaleDateString(i18n.locale === 'vi' ? 'vi-VN' : 'en-US', {
			month: 'short',
			day: 'numeric'
		});
	}
	function resultLabel(g: Game) {
		return g.result === 'win'
			? t('result.win')
			: g.result === 'draw'
				? t('result.draw')
				: t('result.loss');
	}
	function replayTitle(g: Game) {
		return `${variantLabel(g)} · vs ${opponent(g)} · ${resultLabel(g)}`;
	}
	function closeReplay() {
		replaying = false;
		if (queryId) {
			const q = page.url.searchParams
				.toString()
				.split('&')
				.filter((part) => part && !part.startsWith('replay='))
				.join('&');
			void replaceState(resolve((q ? '/progress?' + q : '/progress') as '/progress'), {});
		}
	}
</script>

<svelte:head><title>{t('progress.title')}</title></svelte:head>

{#if replaying && picked}
	{#if Replay}<Replay
			gameType={picked.gameType}
			moves={picked.moves}
			evals={picked.evals}
			accuracy={picked.accuracy}
			moveCounts={picked.moveCounts}
			title={replayTitle(picked)}
			flipped={picked.playerSide === 'b'}
			onclose={closeReplay}
		/>{/if}
{:else}
	<div class="progress" data-testid="progress-page">
		{#if !app.active}
			<section class="card empty">
				<h1 class="page-title" style="justify-content: center">
					<Icon name="chart" size={22} />
					<span>{t('progress.heading')}</span>
				</h1>
				<p class="muted">
					{t('progress.needProfile')}
				</p>
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a class="btn btn-primary" href={keepParams(resolve('/profiles'))}>
					{t('progress.goProfiles')}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</section>
		{:else}
			<h1 class="sr-only">{t('progress.heading')}</h1>
			<section class="card kpi" data-testid="progress-stats">
				<h2>
					<Icon name="chart" size={17} />
					<span>{t('progress.training', { name: app.active.name })}</span>
				</h2>
				<div class="kpis">
					<div class="kpi-item"><b>{stats.played}</b><span>{t('progress.games')}</span></div>
					<div class="kpi-item" data-testid="kpi-record">
						<b>{stats.wins}/{stats.draws}/{stats.losses}</b><span>{t('progress.wdl')}</span>
					</div>
					<div class="kpi-item">
						<b>{stats.avgAccuracy === null ? '–' : stats.avgAccuracy + '%'}</b><span>
							{t('progress.avgAccuracy')}
						</span>
					</div>
					<div class="kpi-item" data-testid="kpi-streak">
						<b style="display: inline-flex; align-items: center; gap: 4px">
							<Icon name="flame" size={16} />
							{stats.streak}
						</b>
						<span>{t('progress.winStreak')}</span>
					</div>
				</div>
			</section>

			<section class="card ladder-card" data-testid="beat-dad">
				<h2>
					<Icon name="trophy" size={17} />
					<span>{t('progress.ladder')}</span>
				</h2>
				{#each VARIANTS as v (v.type)}
					<div class="ladder-row" data-testid={'ladder-' + v.type} data-beaten={beaten[v.type]}>
						<span class="variant">
							<Icon name={v.icon} size={14} />
							{t(v.type === 'xiangqi' ? 'game.xiangqi' : 'game.chess')}
						</span>
						{#each LEVELS as l (l.level)}
							<span
								role="img"
								class={['badge-lvl', { beaten: l.level <= beaten[v.type] }]}
								title={tDynamic('level.' + l.level + '.name')}
								aria-label={`${tDynamic('level.' + l.level + '.name')}${l.level <= beaten[v.type] ? t('progress.beatenSuffix') : ''}`}
							>
								<BotAvatar variant={l.icon} size={26} />
								{#if l.level <= beaten[v.type]}
									<span class="lvl-check"><Icon name="check" size={10} strokeWidth={3} /></span>
								{/if}
							</span>
						{/each}
					</div>
				{/each}
				<p class="muted goal" data-testid="beat-dad-goal">
					<Icon name="crown" size={14} />
					{#if beaten.chess >= 6 || beaten.xiangqi >= 6}
						{t('progress.beatLevel6')}
					{:else}
						{t('progress.goal', { done: Math.max(beaten.chess, beaten.xiangqi) })}
					{/if}
				</p>
			</section>

			<section class="card chart" data-testid="progress-chart">
				{#if picked}
					<div class="chart-head">
						<h2>{replayTitle(picked)}</h2>
						<button type="button" class="btn small" onclick={() => (pickedId = null)}>
							{t('progress.trend')}
						</button>
					</div>
					<div class="chart-box">
						<EvalGraph
							evals={picked.evals}
							plies={picked.moves.split(/\s+/).filter(Boolean).length}
							red={picked.gameType === 'xiangqi'}
						/>
					</div>
					<div class="pills">
						<span class="acc">
							<Icon name="target" size={13} />
							{picked.accuracy === null ? '–' : picked.accuracy + '%'}
						</span>
						{#each MOVE_QUALITIES as q (q)}
							<span class="q-pill" style:--c={QUALITY_INFO[q].color}>
								<span class="q-pill-dot"></span>
								{picked.moveCounts[q]}
							</span>
						{/each}
					</div>
				{:else}
					<h2>
						<Icon name="target" size={17} />
						<span>{t('progress.accuracyTrend')}</span>
					</h2>
					<div class="chart-box">
						{#if trend.length}
							<svg
								viewBox="0 0 320 120"
								preserveAspectRatio="none"
								role="img"
								aria-label={t('progress.trendLabel')}
								data-testid="accuracy-trend"
							>
								<line x1="10" y1="60" x2="310" y2="60" class="mid" />
								{#if trend.length >= 2}
									<polyline points={trendLine} class="line" />
								{/if}
								{#each trend as pt, i (pt.id)}
									{@const x = trend.length < 2 ? 160 : 10 + (i / (trend.length - 1)) * 300}
									{@const y = 110 - (pt.accuracy / 100) * 100}
									<circle cx={x} cy={y} r="4" class="dot" />
								{/each}
							</svg>
						{:else}
							<p class="muted empty-chart">{t('progress.emptyChart')}</p>
						{/if}
					</div>
				{/if}
			</section>

			<section class="card games" data-testid="saved-games">
				<div class="games-head">
					<h2>{t('progress.recent', { count: listed.length })}</h2>
					<div class="segmented mini" role="group" aria-label={t('progress.filter')}>
						{#each ['all', 'chess', 'xiangqi'] as const as f (f)}
							<button
								type="button"
								aria-pressed={filter === f}
								data-testid={'filter-' + f}
								onclick={() => (filter = f)}
							>
								{f === 'all'
									? t('progress.all')
									: f === 'chess'
										? t('game.chess')
										: t('game.xiangqi')}
							</button>
						{/each}
					</div>
				</div>
				{#if listed.length === 0}
					<div class="empty-list" data-testid="progress-empty">
						<p class="muted">{t('progress.noGames')}</p>
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						<a class="btn btn-primary" href={keepParams(resolve('/'))}>
							<Icon name="play" size={14} />
							<span>{t('progress.playGame')}</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</div>
				{:else}
					<ul class="game-list">
						{#each listed as g (g.id)}
							<li
								class={['game-row', { selected: pickedId === g.id }]}
								data-testid="saved-game"
								data-mode={g.mode}
								data-result={g.result}
							>
								<button
									type="button"
									class="game-info"
									onclick={() => (pickedId = pickedId === g.id ? null : g.id)}
								>
									<span class="g-main">
										<strong>{variantLabel(g)}</strong> · vs {opponent(g)}
									</span>
									<span class="g-sub">
										<span class={['res-badge', g.result]}>{resultLabel(g)}</span>
										<span>{g.accuracy === null ? '–' : g.accuracy + '%'}</span>
										<span class="muted">{dateLabel(g.createdAt)}</span>
									</span>
								</button>
								<button
									type="button"
									class="btn small"
									data-testid="replay-game"
									onclick={() => {
										pickedId = g.id;
										replaying = true;
									}}
								>
									<Icon name="play" size={13} />
									<span>{t('progress.replay')}</span>
								</button>
							</li>
						{/each}
					</ul>
				{/if}
			</section>
		{/if}
	</div>
{/if}

<style>
	.progress {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
		grid-template-rows: auto auto minmax(0, 1fr);
		gap: 12px;
		height: 100%;
		padding: 14px 18px;
		overflow: hidden;
	}
	.empty {
		grid-column: 1 / -1;
		margin: auto;
		text-align: center;
		max-width: 400px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	.kpi {
		grid-column: 1;
		grid-row: 1;
		padding: 14px 16px;
	}
	.ladder-card {
		grid-column: 1;
		grid-row: 2;
		padding: 14px 16px;
	}
	.chart {
		grid-column: 1;
		grid-row: 3;
		min-height: 0;
		display: flex;
		flex-direction: column;
		padding: 14px 16px;
	}
	.games {
		grid-column: 2;
		grid-row: 1 / 4;
		min-height: 0;
		display: flex;
		flex-direction: column;
		padding: 14px 16px;
	}
	.kpis {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 8px;
	}
	.kpi-item {
		display: flex;
		flex-direction: column;
		padding: 8px 10px;
		border-radius: 8px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.kpi-item b {
		font-size: 18px;
		font-weight: 800;
		line-height: 1.2;
	}
	.kpi-item span {
		font-size: 11px;
		color: var(--muted);
		font-weight: 600;
	}
	.ladder-row {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 8px;
	}
	.variant {
		width: 82px;
		font-size: 13px;
		font-weight: 700;
		display: inline-flex;
		align-items: center;
		gap: 5px;
		flex-shrink: 0;
	}
	.badge-lvl {
		position: relative;
		width: 34px;
		height: 34px;
		border-radius: 6px;
		background: var(--surface-2);
		border: 1.5px solid var(--border);
		display: grid;
		place-items: center;
		opacity: 0.45;
		filter: grayscale(0.7);
	}
	.badge-lvl.beaten {
		opacity: 1;
		filter: none;
		border-color: var(--ok);
		background: rgba(22, 163, 74, 0.12);
	}
	.lvl-check {
		position: absolute;
		right: -4px;
		bottom: -4px;
		width: 15px;
		height: 15px;
		border-radius: 50%;
		background: var(--ok);
		color: #ffffff;
		display: grid;
		place-items: center;
	}
	.goal {
		margin: 4px 0 0;
		font-size: 12.5px;
		font-weight: 600;
		display: flex;
		align-items: center;
		gap: 6px;
	}
	.chart-head,
	.games-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 8px;
	}
	.chart-head h2,
	.games-head h2 {
		margin: 0;
	}
	.chart-box {
		flex: 1;
		min-height: 0;
		display: flex;
		align-items: center;
		justify-content: center;
	}
	.chart-box svg {
		width: 100%;
		height: 100%;
	}
	.mid {
		stroke: var(--border-strong);
		stroke-dasharray: 4 4;
	}
	.line {
		fill: none;
		stroke: var(--accent);
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.dot {
		fill: var(--accent);
	}
	.empty-chart {
		font-size: 13px;
		margin: 0;
	}
	.pills {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
		margin-top: 8px;
	}
	.acc {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		font-weight: 800;
		font-size: 13px;
	}
	.q-pill {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 2px 7px;
		border-radius: 4px;
		background: var(--surface-2);
		border: 1px solid var(--border);
		font-size: 11px;
		font-weight: 800;
	}
	.q-pill-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--c);
	}
	.segmented.mini button {
		min-height: 30px;
		padding: 0 10px;
		font-size: 12px;
	}
	.empty-list {
		margin: auto;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	.game-list {
		list-style: none;
		margin: 0;
		padding: 0;
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.game-row {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 8px 10px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	.game-row.selected {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.game-info {
		flex: 1;
		min-width: 0;
		background: none;
		border: 0;
		padding: 0;
		text-align: left;
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.g-main {
		font-size: 13.5px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.g-sub {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12px;
		font-weight: 700;
	}
	.res-badge {
		padding: 1px 6px;
		border-radius: 4px;
		font-size: 11px;
		font-weight: 800;
	}
	.res-badge.win {
		background: rgba(22, 163, 74, 0.14);
		color: #14532d;
	}
	.res-badge.loss {
		background: rgba(220, 38, 38, 0.12);
		color: #7f1d1d;
	}
	:global(html[data-resolved-mode='dark']) .res-badge.win {
		color: var(--ok);
	}
	:global(html[data-resolved-mode='dark']) .res-badge.loss {
		color: var(--danger);
	}
	.res-badge.draw {
		background: var(--surface);
		color: var(--muted);
	}
	.btn.small {
		min-height: 32px;
		padding: 0 10px;
		font-size: 12px;
	}
	@media (max-width: 899px) {
		.progress {
			grid-template-columns: 1fr;
			grid-template-rows: auto auto minmax(0, 1fr);
			padding: 10px 12px;
			gap: 8px;
		}
		.kpi {
			grid-column: 1;
			grid-row: 1;
			padding: 10px 12px;
		}
		.ladder-card {
			grid-column: 1;
			grid-row: 2;
			padding: 10px 12px;
		}
		.chart {
			display: none;
		}
		.games {
			grid-column: 1;
			grid-row: 3;
			padding: 10px 12px;
		}
		.kpis {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			gap: 6px;
		}
		.kpi-item {
			padding: 6px 8px;
		}
		.kpi-item b {
			font-size: 15px;
		}
	}
</style>
