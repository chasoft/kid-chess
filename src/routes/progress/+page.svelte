<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { liveQuery } from 'dexie';
	import { db } from '#lib/db.js';
	import { app } from '#lib/app.svelte.js';
	import Replay from '#lib/components/Replay.svelte';
	import EvalGraph from '#lib/components/EvalGraph.svelte';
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
	const queryId = $derived(page.url.searchParams.get('game'));
	let replaying = $state(false);
	$effect(() => {
		if (queryId) {
			pickedId = queryId;
			replaying = true;
		}
	});
	const picked = $derived(games.find((g) => g.id === pickedId) ?? null);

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

	const VARIANTS: { type: GameType; label: string }[] = [
		{ type: 'chess', label: '♟️ Chess' },
		{ type: 'xiangqi', label: '🐘 Xiangqi' }
	];

	function opponent(g: Game) {
		return g.mode === 'bot' ? `Level ${g.botLevel ?? '?'} Bot` : '2 Players';
	}
	function variantLabel(g: Game) {
		return g.gameType === 'xiangqi' ? '🐘 Xiangqi' : '♟️ Chess';
	}
	function dateLabel(iso: string) {
		return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
	}
	function resultLabel(g: Game) {
		return g.result === 'win' ? '🏆 Win' : g.result === 'draw' ? '🤝 Draw' : '💪 Loss';
	}
	function replayTitle(g: Game) {
		return `${variantLabel(g)} · vs ${opponent(g)} · ${resultLabel(g)}`;
	}
	function closeReplay() {
		replaying = false;
		if (queryId) history.replaceState(history.state, '', resolve('/progress'));
	}
</script>

<svelte:head><title>Progress · Kid Chess</title></svelte:head>

{#if replaying && picked}
	<Replay
		gameType={picked.gameType}
		moves={picked.moves}
		evals={picked.evals}
		accuracy={picked.accuracy}
		moveCounts={picked.moveCounts}
		title={replayTitle(picked)}
		flipped={picked.playerSide === 'b'}
		onclose={closeReplay}
	/>
{:else}
	<div class="progress" data-testid="progress-page">
		{#if !app.active}
			<section class="card empty">
				<h1>📈 Progress</h1>
				<p>Create a player profile to start tracking progress.</p>
				<a class="btn btn-primary" href={resolve('/profiles')}>Go to Profiles</a>
			</section>
		{:else}
			<section class="card kpi" data-testid="progress-stats">
				<h2>{app.active.avatar} {app.active.name}'s training</h2>
				<div class="kpis">
					<div class="kpi-item"><b>{stats.played}</b><span>Games</span></div>
					<div class="kpi-item" data-testid="kpi-record">
						<b>{stats.wins}/{stats.draws}/{stats.losses}</b><span>Win/Draw/Loss</span>
					</div>
					<div class="kpi-item">
						<b>{stats.avgAccuracy === null ? '–' : stats.avgAccuracy + '%'}</b><span>Accuracy</span>
					</div>
					<div class="kpi-item" data-testid="kpi-streak">
						<b>🔥 {stats.streak}</b><span>Win streak</span>
					</div>
				</div>
			</section>

			<section class="card ladder-card" data-testid="beat-dad">
				<h2>🪜 Beat Dad ladder</h2>
				{#each VARIANTS as v (v.type)}
					<div class="ladder-row" data-testid={'ladder-' + v.type} data-beaten={beaten[v.type]}>
						<span class="variant">{v.label}</span>
						{#each LEVELS as l (l.level)}
							<span
								class={['badge-lvl', { beaten: l.level <= beaten[v.type] }]}
								title={l.name}
								aria-label={`${l.name}${l.level <= beaten[v.type] ? ', beaten' : ''}`}
							>
								{l.level <= beaten[v.type] ? '🏅' : l.icon}
							</span>
						{/each}
					</div>
				{/each}
				<p class="muted goal" data-testid="beat-dad-goal">
					{#if beaten.chess >= 6 || beaten.xiangqi >= 6}
						👑 You beat Dad at Level 6! Amazing!
					{:else}
						👑 Beat Dad at Level 6: {Math.max(beaten.chess, beaten.xiangqi)}/6 levels
					{/if}
				</p>
			</section>

			<section class="card chart" data-testid="progress-chart">
				{#if picked}
					<div class="chart-head">
						<h2>{replayTitle(picked)}</h2>
						<button type="button" class="btn small" onclick={() => (pickedId = null)}>Trend</button>
					</div>
					<div class="chart-box">
						<EvalGraph
							evals={picked.evals}
							plies={picked.moves.split(/\s+/).filter(Boolean).length}
							red={picked.gameType === 'xiangqi'}
						/>
					</div>
					<div class="pills">
						<span class="acc">🎯 {picked.accuracy === null ? '–' : picked.accuracy + '%'}</span>
						{#each MOVE_QUALITIES as q (q)}
							<span class="pill" style:--c={QUALITY_INFO[q].color}>
								{QUALITY_INFO[q].icon}
								{picked.moveCounts[q]}
							</span>
						{/each}
					</div>
				{:else}
					<h2>📈 Accuracy trend</h2>
					<div class="chart-box">
						{#if trend.length}
							<svg
								viewBox="0 0 320 120"
								preserveAspectRatio="none"
								role="img"
								aria-label="Accuracy trend"
								data-testid="accuracy-trend"
							>
								<line x1="0" x2="320" y1="60" y2="60" class="mid" />
								<polyline points={trendLine} class="trend" />
								{#each trendLine.split(' ').filter(Boolean) as pt, i (trend[i].id)}
									<circle cx={pt.split(',')[0]} cy={pt.split(',')[1]} r="4" class="trend-dot" />
								{/each}
							</svg>
						{:else}
							<p class="muted center">Your accuracy chart will grow here after your first game.</p>
						{/if}
					</div>
				{/if}
			</section>

			<section class="card games" data-testid="saved-games">
				<div class="chart-head">
					<h2>📚 Saved games</h2>
					<div class="segmented mini" role="group" aria-label="Filter games">
						{#each [['all', 'All'], ['chess', '♟️'], ['xiangqi', '🐘']] as [f, label] (f)}
							<button
								type="button"
								aria-pressed={filter === f}
								data-testid={'filter-' + f}
								onclick={() => (filter = f as Filter)}
							>
								{label}
							</button>
						{/each}
					</div>
				</div>
				{#if games.length === 0}
					<div class="empty-games" data-testid="progress-empty">
						<p>No games yet. Play a game and your stats will show up here! 🌟</p>
						<a class="btn btn-primary" href={resolve('/')}>♟️ Play now</a>
					</div>
				{:else}
					<ul class="game-list">
						{#each listed as g (g.id)}
							<li class={['game-row', { picked: g.id === pickedId }]} data-testid="saved-game">
								<button type="button" class="game-info" onclick={() => (pickedId = g.id)}>
									<span>{dateLabel(g.createdAt)} · {variantLabel(g)}</span>
									<span class="muted">vs {opponent(g)}</span>
									<span class={'result ' + g.result}>{resultLabel(g)}</span>
									<span>🎯 {g.accuracy === null ? '–' : g.accuracy + '%'}</span>
								</button>
								<button
									type="button"
									class="btn btn-primary small"
									data-testid="replay-game"
									onclick={() => {
										pickedId = g.id;
										replaying = true;
									}}
								>
									▶ Replay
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
		flex: 1;
		min-height: 0;
		display: grid;
		gap: 8px;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto auto minmax(90px, 0.8fr) minmax(0, 1.4fr);
		overflow: hidden;
	}
	.card {
		margin: 0;
		padding: 10px 12px;
		min-height: 0;
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}
	h1,
	h2 {
		margin: 0 0 6px;
		font-size: 1rem;
	}
	.kpis {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 6px;
	}
	.kpi-item {
		display: flex;
		flex-direction: column;
		align-items: center;
		padding: 6px 2px;
		border-radius: 14px;
		background: var(--surface-2);
		text-align: center;
	}
	.kpi-item b {
		font-size: 1.25rem;
		font-weight: 900;
	}
	.kpi-item span {
		font-size: 0.72rem;
		color: var(--muted);
		font-weight: 700;
	}
	.ladder-row {
		display: grid;
		grid-template-columns: 84px repeat(6, minmax(0, 1fr));
		gap: 4px;
		align-items: center;
		margin-bottom: 4px;
	}
	.variant {
		font-weight: 800;
		font-size: 0.85rem;
	}
	.badge-lvl {
		display: flex;
		align-items: center;
		justify-content: center;
		height: 34px;
		border-radius: 10px;
		background: var(--surface-2);
		font-size: 1.2rem;
		filter: grayscale(0.8);
		opacity: 0.7;
	}
	.badge-lvl.beaten {
		filter: none;
		opacity: 1;
		background: color-mix(in srgb, #f5b700 35%, var(--surface-2));
	}
	.goal {
		margin: 2px 0 0;
		font-size: 0.82rem;
		font-weight: 700;
	}
	.chart-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.chart-head h2 {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.chart-box {
		flex: 1;
		min-height: 48px;
		display: flex;
	}
	.chart-box svg {
		width: 100%;
		height: 100%;
		border-radius: 12px;
		background: var(--surface-2);
	}
	.mid {
		stroke: var(--muted);
		stroke-dasharray: 4 4;
		vector-effect: non-scaling-stroke;
	}
	.trend {
		fill: none;
		stroke: var(--accent);
		stroke-width: 3;
		vector-effect: non-scaling-stroke;
	}
	.trend-dot {
		fill: var(--accent);
	}
	.center {
		margin: auto;
		text-align: center;
	}
	.pills {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		margin-top: 4px;
		align-items: center;
	}
	.acc {
		font-weight: 900;
	}
	.pill {
		font-size: 0.78rem;
		font-weight: 800;
		padding: 1px 6px;
		border-radius: 999px;
		border: 2px solid var(--c);
	}
	.mini {
		display: grid;
		grid-auto-flow: column;
	}
	.mini button {
		min-height: 36px;
		padding: 2px 10px;
		font-size: 0.85rem;
	}
	.small {
		min-height: 36px;
		padding: 2px 10px;
		font-size: 0.85rem;
	}
	.game-list {
		list-style: none;
		margin: 6px 0 0;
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
		gap: 6px;
		align-items: center;
		padding: 4px 6px;
		border-radius: 12px;
		background: var(--surface-2);
	}
	.game-row.picked {
		outline: 2px solid var(--accent);
	}
	.game-info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 2px 10px;
		border: 0;
		background: transparent;
		color: var(--text);
		font: inherit;
		font-size: 0.88rem;
		font-weight: 700;
		text-align: left;
		cursor: pointer;
		min-height: 40px;
		align-items: center;
	}
	.empty,
	.empty-games {
		align-items: center;
		justify-content: center;
		text-align: center;
		gap: 10px;
	}
	.empty {
		grid-row: 1 / -1;
	}

	@media (orientation: landscape) and (min-width: 768px) {
		.progress {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
			grid-template-rows: auto minmax(0, 1fr) minmax(0, 1.2fr);
			gap: 12px;
		}
		.kpi {
			grid-column: 1;
			grid-row: 1;
		}
		.ladder-card {
			grid-column: 1;
			grid-row: 2;
		}
		.chart {
			grid-column: 1;
			grid-row: 3;
		}
		.games {
			grid-column: 2;
			grid-row: 1 / span 3;
		}
		.card {
			padding: 14px 16px;
		}
		.badge-lvl {
			height: 44px;
			font-size: 1.5rem;
		}
	}
</style>
