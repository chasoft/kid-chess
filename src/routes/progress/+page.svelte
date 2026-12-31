<script lang="ts">
	import { onMount } from 'svelte';
	import { keepParams } from '#lib/url-config.svelte.js';
	import { writeConfig } from '#lib/url-config.js';
	import { replaceState } from '$app/navigation';
	import { SvelteURLSearchParams } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { liveQuery } from 'dexie';
	import { db } from '#lib/db.js';
	import { app } from '#lib/app.svelte.js';
	import BotAvatar from '#lib/components/BotAvatar.svelte';
	import EvalGraph from '#lib/components/EvalGraph.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import MoveBadge from '#lib/components/MoveBadge.svelte';
	import MoveText from '#lib/components/MoveText.svelte';
	import { numberedMove, type MoveData, type TextPart } from '#lib/move-text.js';
	import GamePicker from '#lib/components/GamePicker.svelte';
	import { watchSegmentFit } from '#lib/fit-segmented.js';
	import {
		MOVE_QUALITIES,
		QUALITY_INFO,
		accuracyTrend,
		levelsBeaten,
		sortNewest,
		summarize
	} from '#lib/analytics/analytics.js';
	import { LEVELS } from '#lib/engine/levels.js';
	import { replayFrames } from '#lib/analytics/analytics.js';
	import type { EvalPoint, MoveQuality } from '#lib/analytics/analytics.js';
	import { GAME_TYPES, type Game, type GameType } from '#lib/types.js';
	import { GAMES, gameInfo } from '#lib/game/catalog.js';
	import { i18n, t, tParts, tDynamic, type MessageKey } from '#lib/i18n/index.svelte.js';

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
	let gamesHead: HTMLDivElement | undefined = $state();
	let filterMeasure: HTMLDivElement | undefined = $state();
	let filterWide = $state(true);

	$effect(() => {
		if (!gamesHead || !filterMeasure) return;
		const head = gamesHead;
		return watchSegmentFit(
			head,
			filterMeasure,
			() => {
				const title = head.querySelector('h2');
				return head.clientWidth - (title?.getBoundingClientRect().width ?? 0) - 8;
			},
			(wide) => (filterWide = wide)
		);
	});
	const listed = $derived(newest.filter((g) => filter === 'all' || g.gameType === filter));

	type Section = 'training' | 'road' | 'chart' | 'recent';
	const SECTIONS: {
		id: Section;
		icon: 'chart' | 'trophy' | 'target' | 'book';
		label: MessageKey;
	}[] = [
		{ id: 'training', icon: 'chart', label: 'progress.tabTraining' },
		{ id: 'road', icon: 'trophy', label: 'progress.tabRoad' },
		{ id: 'chart', icon: 'target', label: 'progress.tabChart' },
		{ id: 'recent', icon: 'book', label: 'progress.tabRecent' }
	];
	const sectionTabs = $derived(
		stats.played > 0 ? SECTIONS : SECTIONS.filter((s) => s.id === 'training' || s.id === 'road')
	);
	let sectionChoice = $state<string | null>(null);
	const sectionParam = $derived(sectionChoice ?? page.url.searchParams.get('section'));
	const section = $derived(
		sectionTabs.some((s) => s.id === sectionParam) ? (sectionParam as Section) : 'training'
	);
	function setSection(id: Section) {
		const q = new SvelteURLSearchParams(page.url.searchParams.toString());
		q.set('section', id);
		sectionChoice = id;
		void replaceState(resolve(('/progress?' + q.toString()) as '/progress'), {});
	}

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
	const trendX = (i: number) => (trend.length < 2 ? 50 : 2 + (i / (trend.length - 1)) * 96);
	const countLabel = (n: number, one: MessageKey, many: MessageKey) => t(n === 1 ? one : many);

	const VARIANTS = GAMES;
	const variantName = (type: GameType) => t(gameInfo(type).name);

	function levelName(level: number) {
		return tDynamic('level.' + level + '.name');
	}
	function opponent(g: Game) {
		return g.mode === 'bot' ? levelName(g.botLevel ?? 1) : t('play.twoPlayers');
	}
	/** Play link that always writes game, play and level, so a saved game cannot override the level. */
	function playHref(game: GameType, level: number) {
		const q = writeConfig(page.url.searchParams, { game, play: 'bot', level }, app.fallbackConfig);
		q.delete('replay');
		q.set('game', game);
		q.set('play', 'bot');
		q.set('level', String(level));
		return resolve('/') + '?' + q.toString();
	}

	// Explanation dialog shared by the stat boxes and the ladder.
	type Topic = 'games' | 'record' | 'accuracy' | 'streak' | 'ladder';
	let topic = $state<Topic | null>(null);
	let dialogEl = $state<HTMLDialogElement | null>(null);
	function explain(next: Topic) {
		topic = next;
		dialogEl?.showModal();
	}

	const byType = $derived(
		VARIANTS.map((v) => {
			const list = games.filter((g) => g.gameType === v.type);
			return {
				type: v.type,
				played: list.length,
				wins: list.filter((g) => g.result === 'win').length,
				draws: list.filter((g) => g.result === 'draw').length,
				losses: list.filter((g) => g.result === 'loss').length
			};
		})
	);
	const oldestFirst = $derived(
		[...games].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
	);
	const bestStreak = $derived.by(() => {
		let best = 0;
		let run = 0;
		for (const g of oldestFirst) {
			run = g.result === 'win' ? run + 1 : 0;
			best = Math.max(best, run);
		}
		return best;
	});
	const scored = $derived(games.filter((g) => typeof g.accuracy === 'number'));
	const bestGame = $derived(
		scored.length ? scored.reduce((a, b) => ((b.accuracy ?? 0) > (a.accuracy ?? 0) ? b : a)) : null
	);
	const botGames = $derived(games.filter((g) => g.mode === 'bot').length);

	// Selected game: the 3 biggest mistakes and where the game turned.
	let replayAt = $state(0);
	let markPly = $state<number | null>(null);
	const kidEval = (e: EvalPoint, side: 'w' | 'b') => {
		const cp = e.mate !== undefined && e.mate !== 0 ? (e.mate > 0 ? 10000 : -10000) : e.cp;
		return side === 'b' ? -cp : cp;
	};
	const pickedFrames = $derived(
		picked ? replayFrames(picked.gameType, picked.moves, picked.setup).frames : []
	);
	const mistakes = $derived.by(() => {
		if (!picked) return [];
		const side = picked.playerSide;
		const list = picked.evals.filter((e) => e.quality === 'mistake' || e.quality === 'blunder');
		const drop = (e: EvalPoint) => {
			const before = picked.evals.find((b) => b.ply === e.ply - 1);
			return (before ? kidEval(before, side) : 0) - kidEval(e, side);
		};
		return [...list]
			.sort((a, b) => drop(b) - drop(a) || a.ply - b.ply)
			.slice(0, 3)
			.sort((a, b) => a.ply - b.ply);
	});
	const marked = $derived(picked ? (picked.evals.find((e) => e.ply === markPly) ?? null) : null);
	function moveData(ply: number, alternative?: string): MoveData {
		const f = pickedFrames[ply];
		const uci = picked?.moves.split(/\s+/).filter(Boolean)[ply - 1] ?? '';
		const name = alternative ?? (f?.label || (uci ? '(' + uci + ')' : ''));
		const quality = alternative ? 'best' : picked?.evals.find((e) => e.ply === ply)?.quality;
		if (!name)
			return { label: t('chart.moveN', { n: Math.ceil(ply / 2) }), quality, selectPly: ply };
		return numberedMove(name, ply, f?.side, quality, alternative ? undefined : ply);
	}
	const movesByQuality = $derived.by(() => {
		const grouped: Record<MoveQuality, MoveData[]> = {
			best: [],
			good: [],
			inaccuracy: [],
			mistake: [],
			blunder: []
		};
		for (const e of [...(picked?.evals ?? [])].sort((a, b) => a.ply - b.ply)) {
			if (e?.quality) grouped[e.quality].push(moveData(e.ply));
		}
		return grouped;
	});
	function storyMove(key: 'chart.turned' | 'chart.slips', ply: number): TextPart[] {
		return tParts(key, { move: moveData(ply) });
	}
	function slipDrop(e: EvalPoint) {
		const before = picked?.evals.find((b) => b.ply === e.ply - 1);
		return (
			(before && picked ? kidEval(before, picked.playerSide) : 0) -
			kidEval(e, picked?.playerSide ?? 'w')
		);
	}
	const story = $derived.by((): TextPart[] => {
		if (!picked) return [];
		if (!picked.evals.some((e) => e.quality)) return [{ text: t('chart.noAnalysis') }];
		const side = picked.playerSide;
		const points = [...picked.evals].sort((a, b) => a.ply - b.ply);
		let worst: { ply: number; drop: number } | null = null;
		for (const e of points) {
			if (!e.quality) continue;
			const before = points.find((b) => b.ply === e.ply - 1);
			const drop = (before ? kidEval(before, side) : 0) - kidEval(e, side);
			if (drop >= 150 && (!worst || drop > worst.drop)) worst = { ply: e.ply, drop };
		}
		if (worst) return storyMove('chart.turned', worst.ply);
		if (mistakes.length) {
			const top = [...mistakes].sort((a, b) => slipDrop(b) - slipDrop(a))[0];
			return storyMove('chart.slips', top.ply);
		}
		if (picked.result === 'win') return [{ text: t('chart.steadyWin') }];
		return [{ text: t('chart.noTurn') }];
	});
	function openReplayAt(ply: number) {
		replayAt = ply;
		replaying = true;
	}
	function variantLabel(g: Game) {
		return variantName(g.gameType);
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
		replayAt = 0;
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
			vsComputer={picked.mode === 'bot'}
			startAt={replayAt}
			gameId={picked.id}
			notes={picked.notes}
			setup={picked.setup}
			onclose={closeReplay}
		/>{/if}
{:else}
	<div
		class={[
			'progress',
			{
				fresh: app.active && stats.played === 0,
				guest: !app.active,
				story: !!picked && picked.gameType !== 'jieqi' && picked.gameType !== 'gomoku'
			}
		]}
		data-testid="progress-page"
		data-section={section}
	>
		{#if !app.active}
			<section class="invite">
				<div class="invite-art" aria-hidden="true">
					{#each LEVELS as l, i (l.level)}
						<span style="--step: {i}"><BotAvatar variant={l.icon} size={64} /></span>
					{/each}
				</div>
				<h1>{t('progress.inviteTitle')}</h1>
				<p>{t('progress.needProfile')}</p>
				<!-- eslint-disable svelte/no-navigation-without-resolve -->
				<a class="btn btn-primary invite-go" href={keepParams(resolve('/profiles'))}>
					<Icon name="play" size={18} />
					<span>{t('progress.goProfiles')}</span>
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</section>
		{:else}
			<h1 class="sr-only">{t('progress.heading')}</h1>
			<div
				class="segmented section-tabs"
				role="tablist"
				aria-label={t('progress.heading')}
				data-testid="progress-tabs"
			>
				{#each sectionTabs as tab (tab.id)}
					<button
						type="button"
						role="tab"
						aria-selected={section === tab.id}
						aria-pressed={section === tab.id}
						data-testid={'progress-tab-' + tab.id}
						onclick={() => setSection(tab.id)}
					>
						<Icon name={tab.icon} size={16} />
						<span>{t(tab.label)}</span>
					</button>
				{/each}
			</div>
			{#if stats.played === 0}
				<section class="card empty" data-testid="progress-stats">
					<div class="first-game" data-testid="progress-empty">
						<span class="first-art tone-green" aria-hidden="true">
							<Icon name="chess" size={56} />
						</span>
						<p>{t('progress.firstGame')}</p>
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						<a class="btn btn-primary" href={keepParams(resolve('/'))}>
							<Icon name="play" size={14} />
							<span>{t('progress.playGame')}</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					</div>
				</section>
			{/if}
			{#if stats.played > 0}
				<section class="card kpi" data-testid="progress-stats">
					<h2>
						<span class="sec-icon tone-blue"><Icon name="chart" size={22} /></span>
						<span>{t('progress.training', { name: app.active.name })}</span>
					</h2>
					<div class="kpis">
						<button
							type="button"
							class="kpi-item tone-blue"
							data-testid="kpi-games"
							onclick={() => explain('games')}
						>
							<span class="kpi-icon"><Icon name="chess" size={22} /></span>
							<span class="pair">
								<b>{stats.played}</b><span class="kpi-label">
									{countLabel(stats.played, 'progress.game', 'progress.games')}
								</span>
							</span>
						</button>
						<button
							type="button"
							class="kpi-item tone-green"
							data-testid="kpi-record"
							onclick={() => explain('record')}
						>
							<span class="kpi-icon"><Icon name="trophy" size={22} /></span>
							<span class="wdl-stack">
								<span class="pair">
									<b class="w">{stats.wins}</b><span class="w">
										{countLabel(stats.wins, 'progress.win', 'progress.wins')}
									</span>
								</span>
								<span class="pair">
									<b class="d">{stats.draws}</b><span class="d">
										{countLabel(stats.draws, 'progress.draw', 'progress.draws')}
									</span>
								</span>
								<span class="pair">
									<b class="l">{stats.losses}</b><span class="l">
										{countLabel(stats.losses, 'progress.loss', 'progress.losses')}
									</span>
								</span>
							</span>
						</button>
						<button
							type="button"
							class="kpi-item tone-purple"
							data-testid="kpi-accuracy"
							onclick={() => explain('accuracy')}
						>
							<span class="kpi-icon"><Icon name="target" size={22} /></span>
							<span class="pair">
								<b>{stats.avgAccuracy === null ? '–' : stats.avgAccuracy + '%'}</b>
								<span class="kpi-label">{t('progress.accuracy')}</span>
							</span>
						</button>
						<button
							type="button"
							class="kpi-item tone-orange"
							data-testid="kpi-streak"
							onclick={() => explain('streak')}
						>
							<span class="kpi-icon flame" style:--flame={Math.min(1.6, 1 + stats.streak * 0.12)}>
								<Icon name="flame" size={24} />
							</span>
							<span class="pair">
								<b>{stats.streak}</b><span class="kpi-label">{t('progress.winStreak')}</span>
							</span>
						</button>
					</div>
				</section>
			{/if}

			<section class="card ladder-card" data-testid="beat-dad">
				<h2>
					<span class="sec-icon tone-orange"><Icon name="trophy" size={22} /></span>
					<span>{t('progress.ladder')}</span>
					<button
						type="button"
						class="btn-icon help"
						aria-label={t('progress.ladderHelp')}
						data-testid="ladder-help"
						onclick={() => explain('ladder')}
					>
						?
					</button>
				</h2>
				<p class="ladder-intro">{t('progress.ladderIntro')}</p>
				{#each VARIANTS as v (v.type)}
					{@const done = beaten[v.type]}
					{@const next = Math.min(6, done + 1)}
					<div class="ladder-row" data-testid={'ladder-' + v.type} data-beaten={done}>
						<div class="ladder-top">
							<span class="variant">
								<Icon name={v.icon} size={18} />
								{variantName(v.type)}
							</span>
							<span class="ladder-next">
								{#if done >= 6}
									{t('progress.allBeaten')}
								{:else}
									{t('progress.nextUp', { name: levelName(next) })}
								{/if}
							</span>
							<!-- eslint-disable svelte/no-navigation-without-resolve -->
							<a
								class="btn small play-next"
								href={playHref(v.type, next)}
								data-testid={'ladder-play-' + v.type}
							>
								<Icon name="play" size={12} />
								<span>{t('progress.play')}</span>
							</a>
							<!-- eslint-enable svelte/no-navigation-without-resolve -->
						</div>
						<div class="steps">
							{#each LEVELS as l (l.level)}
								<span
									role="img"
									class={[
										'badge-lvl',
										'step',
										{
											beaten: l.level <= done,
											target: done < 6 && l.level === next
										}
									]}
									title={tDynamic('level.' + l.level + '.name')}
									aria-label={l.level +
										'. ' +
										tDynamic('level.' + l.level + '.name') +
										(l.level <= done ? t('progress.beatenSuffix') : '')}
								>
									<BotAvatar variant={l.icon} size={34} />
									<span class="step-no">{l.level}</span>
									{#if l.level <= done}
										<span class="lvl-check"><Icon name="check" size={10} strokeWidth={3} /></span>
									{/if}
								</span>
							{/each}
						</div>
					</div>
				{/each}
			</section>

			{#if stats.played > 0}
				<section class="card chart" data-testid="progress-chart" tabindex="0">
					{#if picked && picked.gameType !== 'jieqi' && picked.gameType !== 'gomoku'}
						<div class="chart-head">
							<h2>{replayTitle(picked)}</h2>
							<button type="button" class="btn small" onclick={() => (pickedId = null)}>
								<Icon name="arrow-left" size={13} />
								{t('progress.backToTrend')}
							</button>
						</div>
						<p class="story-text" data-testid="chart-story">
							<MoveText parts={story} onselect={(ply: number) => (markPly = ply)} />
						</p>
						<div class="chart-box game-chart">
							<EvalGraph
								evals={picked.evals}
								plies={picked.moves.split(/\s+/).filter(Boolean).length}
								you={picked.playerSide}
								topLabel={picked.playerSide === 'w'
									? t('chart.youWin')
									: picked.mode === 'bot'
										? t('chart.computerWins')
										: t('chart.opponentWins')}
								bottomLabel={picked.playerSide === 'b'
									? t('chart.youWin')
									: picked.mode === 'bot'
										? t('chart.computerWins')
										: t('chart.opponentWins')}
								marks={mistakes.map((m) => m.ply)}
								current={markPly}
								onmarker={(ply: number) => (markPly = ply)}
							/>
						</div>
						<div class="review-stats" data-testid="review-stats">
							<div class="review-grid">
								<div class="review-tile" data-testid="review-accuracy">
									<div class="tile-head">
										<Icon name="target" size={14} />
										<span>{t('progress.accuracy')}</span>
									</div>
									<strong class="tile-accuracy">
										{picked.accuracy === null ? '–' : picked.accuracy + '%'}
									</strong>
								</div>
								{#each MOVE_QUALITIES as q (q)}
									{@const count = picked.moveCounts[q] ?? 0}
									<div
										class={['review-tile', { quiet: count === 0 }]}
										data-testid={'review-quality-' + q}
									>
										<div class="tile-head">
											<span class="tile-dot" style:--c={QUALITY_INFO[q].color}></span>
											<span>{t(('quality.' + q) as 'quality.best')}</span>
											<strong class="tile-count" style:--c={QUALITY_INFO[q].color}>{count}</strong>
										</div>
										{#if movesByQuality[q].length}
											<div class="tile-moves">
												{#each movesByQuality[q] as m (m.ply)}
													<MoveBadge
														move={m}
														selected={markPly === m.ply}
														onselect={(ply: number) => (markPly = ply)}
													/>
												{/each}
											</div>
										{/if}
									</div>
								{/each}
							</div>
						</div>
						{#if marked}
							<div class="mark-detail" data-testid="chart-detail">
								<p>
									<MoveBadge move={moveData(marked.ply)} onselect={openReplayAt} />
									· {t(('chart.what.' + marked.quality) as 'chart.what.mistake')}
									{#if marked.bestMove}
										<MoveText
											parts={tParts('chart.better', {
												move: moveData(marked.ply, marked.bestMove)
											})}
										/>
									{/if}
								</p>
								<button type="button" class="btn small" onclick={() => openReplayAt(marked.ply)}>
									<Icon name="eye" size={12} />
									{t('chart.showMove')}
								</button>
							</div>
						{/if}
					{:else}
						<h2>
							<span class="sec-icon tone-green"><Icon name="target" size={22} /></span>
							<span>{t('progress.accuracyTrend')}</span>
						</h2>
						<div class="chart-box">
							{#if trend.length}
								<div
									class="trend"
									role="img"
									aria-label={t('progress.trendLabel')}
									data-testid="accuracy-trend"
								>
									<div class="trend-axis" aria-hidden="true"><span>100%</span><span>0%</span></div>
									<div class="trend-plot">
										<span class="trend-mid" aria-hidden="true"></span>
										{#if trend.length >= 2}
											<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
												<polyline
													points={trend
														.map((pt, i) => trendX(i) + ',' + (100 - pt.accuracy))
														.join(' ')}
													class="line"
													vector-effect="non-scaling-stroke"
												/>
											</svg>
										{/if}
										{#each trend as pt, i (pt.id)}
											<span
												class="trend-dot"
												style:left={trendX(i) + '%'}
												style:top={100 - pt.accuracy + '%'}
											></span>
										{/each}
									</div>
								</div>
							{:else}
								<p class="muted empty-chart">{t('progress.emptyChart')}</p>
							{/if}
						</div>
						<p class="muted chart-caption">
							{trend.length < 2
								? t('progress.fewGames')
								: t('progress.trendCaption', { count: trend.length })}
						</p>
					{/if}
				</section>

				<section class="card games" data-testid="saved-games">
					<div class="games-head" bind:this={gamesHead}>
						<h2>
							<span class="sec-icon tone-purple"><Icon name="book" size={22} /></span>
							{t('progress.recent', { count: listed.length })}
						</h2>
						<div class="segmented mini filter-measure" aria-hidden="true" bind:this={filterMeasure}>
							{#each ['all', ...GAME_TYPES] as const as f (f)}
								<button type="button" tabindex="-1">
									{f === 'all' ? t('progress.all') : variantName(f)}
								</button>
							{/each}
						</div>
						{#if filterWide}
							<div class="segmented mini" role="group" aria-label={t('progress.filter')}>
								{#each ['all', ...GAME_TYPES] as const as f (f)}
									<button
										type="button"
										aria-pressed={filter === f}
										data-testid={'filter-' + f}
										onclick={() => (filter = f)}
									>
										{f === 'all' ? t('progress.all') : variantName(f)}
									</button>
								{/each}
							</div>
						{:else}
							<GamePicker
								game={filter}
								allowAll
								variant="header"
								testid="progress-filter-picker"
								onpick={(next: Filter) => (filter = next)}
							/>
						{/if}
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
										onclick={() => {
											const next = pickedId === g.id ? null : g.id;
											pickedId = next;
											if (next && matchMedia('(max-width: 899px)').matches) setSection('chart');
										}}
									>
										<span class="g-main">
											<strong>{variantLabel(g)}</strong> · vs {opponent(g)}
										</span>
										<span class="g-sub">
											<span class={['res-badge', g.result]}>{resultLabel(g)}</span>
											{#if g.gameType !== 'jieqi' && g.gameType !== 'gomoku' && g.accuracy !== null}<span>
													{t('progress.accuracy')}
													{g.accuracy}%
												</span>{/if}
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
		{/if}
	</div>
{/if}

<dialog
	bind:this={dialogEl}
	class="dialog-shell explain"
	data-testid="explain-dialog"
	onclose={() => (topic = null)}
	onclick={(e) => {
		if (e.target === dialogEl) dialogEl?.close();
	}}
>
	{#if topic}
		<div class="explain-body">
			<div class="explain-head">
				<h2>{t(('explain.' + topic + '.title') as 'explain.games.title')}</h2>
				<button
					type="button"
					class="btn-icon help"
					aria-label={t('opp.close')}
					onclick={() => dialogEl?.close()}
				>
					<Icon name="close" size={16} />
				</button>
			</div>
			<p>{t(('explain.' + topic + '.what') as 'explain.games.what')}</p>
			<p class="muted">{t(('explain.' + topic + '.how') as 'explain.games.how')}</p>
			<h3>{t('explain.yours')}</h3>
			{#if topic === 'games' || topic === 'record'}
				<ul class="detail-list">
					{#each byType as row (row.type)}
						<li>
							<span>{variantName(row.type)}</span>
							<span class="pair small">
								<b>{topic === 'games' ? row.played : row.wins}</b>
								<span>
									{topic === 'games'
										? countLabel(row.played, 'progress.game', 'progress.games')
										: countLabel(row.wins, 'progress.win', 'progress.wins')}
								</span>
							</span>
						</li>
					{/each}
					{#if topic === 'games'}
						<li>
							<span>{t('explain.vsComputer')}</span><span class="pair small">
								<b>{botGames}</b><span>
									{countLabel(botGames, 'progress.game', 'progress.games')}
								</span>
							</span>
						</li>
						<li>
							<span>{t('play.twoPlayers')}</span><span class="pair small">
								<b>{stats.played - botGames}</b><span>
									{countLabel(stats.played - botGames, 'progress.game', 'progress.games')}
								</span>
							</span>
						</li>
					{/if}
				</ul>
			{:else if topic === 'accuracy'}
				<ul class="detail-list">
					<li>
						<span>{t('explain.scoredGames')}</span><span class="pair small">
							<b>{scored.length}</b><span>
								{countLabel(scored.length, 'progress.game', 'progress.games')}
							</span>
						</span>
					</li>
					{#if bestGame}
						<li>
							<span>
								{t('explain.bestGame')}: {variantLabel(bestGame)} · {opponent(bestGame)}
							</span><span class="pair small">
								<b>{bestGame.accuracy}%</b><span>{t('progress.accuracy')}</span>
							</span>
						</li>
					{/if}
				</ul>
			{:else if topic === 'streak'}
				<ul class="detail-list">
					<li>
						<span>{t('progress.winStreak')}</span><span class="pair small">
							<b>{stats.streak}</b><span>{t('explain.inARow')}</span>
						</span>
					</li>
					<li>
						<span>{t('explain.bestStreak')}</span><span class="pair small">
							<b>{bestStreak}</b><span>{t('explain.inARow')}</span>
						</span>
					</li>
				</ul>
			{:else}
				<ul class="detail-list">
					{#each VARIANTS as v (v.type)}
						<li>
							<span>{variantName(v.type)}</span>
							<span class="pair small">
								<b>{beaten[v.type]}</b><span>{t('explain.ofSix')}</span>
							</span>
						</li>
					{/each}
				</ul>
			{/if}
			<p class="tip">
				<b>{t('explain.tip')}</b>
				{t(('explain.' + topic + '.tip') as 'explain.games.tip')}
			</p>
		</div>
	{/if}
</dialog>

<style>
	.section-tabs {
		display: none;
	}
	.progress {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
		grid-template-rows: auto auto minmax(0, 1fr);
		gap: 12px;
		height: 100%;
		padding: 14px 18px;
		overflow: hidden;
	}
	.first-game {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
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
	.progress.story .ladder-card {
		display: none;
	}
	.progress.story .chart {
		grid-row: 2 / 4;
	}
	.chart {
		grid-column: 1;
		grid-row: 3;
		overflow-y: auto;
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
	.kpi-label {
		font-size: 12px;
		color: var(--muted);
		font-weight: 600;
	}
	.kpi-item {
		align-items: flex-start;
		gap: 2px;
	}
	.tone-blue {
		--tone: #1d4ed8;
		--tone-bg: rgba(29, 78, 216, 0.1);
	}
	.tone-green {
		--tone: #15803d;
		--tone-bg: rgba(21, 128, 61, 0.1);
	}
	.tone-purple {
		--tone: #6d28d9;
		--tone-bg: rgba(109, 40, 217, 0.1);
	}
	.tone-orange {
		--tone: #c2410c;
		--tone-bg: rgba(234, 88, 12, 0.12);
	}
	:global(html[data-resolved-mode='dark']) .tone-blue {
		--tone: #93c5fd;
		--tone-bg: rgba(147, 197, 253, 0.14);
	}
	:global(html[data-resolved-mode='dark']) .tone-green {
		--tone: #86efac;
		--tone-bg: rgba(134, 239, 172, 0.14);
	}
	:global(html[data-resolved-mode='dark']) .tone-purple {
		--tone: #d8b4fe;
		--tone-bg: rgba(216, 180, 254, 0.14);
	}
	:global(html[data-resolved-mode='dark']) .tone-orange {
		--tone: #fdba74;
		--tone-bg: rgba(253, 186, 116, 0.14);
	}
	.kpi-item.tone-blue,
	.kpi-item.tone-green,
	.kpi-item.tone-purple,
	.kpi-item.tone-orange {
		background: var(--tone-bg);
		border-color: color-mix(in srgb, var(--tone) 30%, transparent);
	}
	.kpi-icon {
		color: var(--tone);
		display: inline-flex;
		margin-bottom: 2px;
	}
	.flame {
		transform: scale(var(--flame, 1));
		transform-origin: left bottom;
		color: #ea580c;
	}
	:global(html[data-resolved-mode='dark']) .flame {
		color: #fb923c;
	}
	.sec-icon {
		width: 32px;
		height: 32px;
		border-radius: 6px;
		display: inline-grid;
		place-items: center;
		color: var(--tone);
		background: var(--tone-bg);
		flex-shrink: 0;
	}
	.wdl {
		display: inline-flex;
		gap: 3px;
		align-items: baseline;
	}
	.wdl i {
		font-style: normal;
		color: var(--muted);
		font-weight: 600;
	}
	.w {
		color: #166534;
	}
	.d {
		color: #475569;
	}
	.l {
		color: #b91c1c;
	}
	:global(html[data-resolved-mode='dark']) .w {
		color: #86efac;
	}
	:global(html[data-resolved-mode='dark']) .d {
		color: #cbd5e1;
	}
	:global(html[data-resolved-mode='dark']) .l {
		color: #fca5a5;
	}
	.wdl-stack {
		display: flex;
		flex-direction: column;
		gap: 1px;
		font-size: 12px;
		font-weight: 700;
		line-height: 1.25;
	}
	.wdl-stack b {
		font-size: 16px;
		font-weight: 800;
		margin-right: 3px;
	}
	.acc-ring {
		position: relative;
		width: 58px;
		height: 58px;
		display: grid;
		place-items: center;
	}
	.acc-ring svg {
		border: 0;
		background: none;
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	.acc-ring b {
		font-size: 17px;
		font-weight: 800;
		line-height: 1;
		position: relative;
	}
	.ring-bg {
		fill: none;
		stroke: color-mix(in srgb, var(--tone) 22%, transparent);
		stroke-width: 4;
	}
	.ring-fg {
		fill: none;
		stroke: var(--tone);
		stroke-width: 4;
		stroke-linecap: butt;
	}
	.first-game {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		padding: 10px 8px 4px;
		text-align: center;
	}
	.first-art {
		font-size: 40px;
		line-height: 1;
	}
	.first-game p {
		margin: 0;
		font-weight: 800;
		font-size: 16px;
	}
	.ladder-row {
		flex-wrap: nowrap;
	}

	.ladder-row .badge-lvl {
		width: 40px;
		height: 40px;
		flex-shrink: 1;
		min-width: 0;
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
		width: 46px;
		height: 46px;
		border-radius: 6px;
		background: var(--surface-2);
		border: 1.5px solid var(--border);
		display: grid;
		place-items: center;
		opacity: 0.82;
		filter: saturate(0.55);
	}
	.badge-lvl.target {
		opacity: 1;
		filter: none;
		border-color: #f59e0b;
		background: rgba(245, 158, 11, 0.16);
		box-shadow: 0 0 0 2px rgba(245, 158, 11, 0.35);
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
		position: relative;
	}
	.filter-measure {
		position: absolute;
		visibility: hidden;
		pointer-events: none;
		white-space: nowrap;
	}
	.games-head :global(.picker.header .trigger) {
		height: var(--btn-height);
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
		stroke: #15803d;
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	.dot {
		fill: #15803d;
	}
	:global(html[data-resolved-mode='dark']) .line {
		stroke: #4ade80;
	}
	:global(html[data-resolved-mode='dark']) .dot {
		fill: #4ade80;
	}
	.variant :global(svg) {
		color: #2563eb;
	}
	.ladder-row[data-testid='ladder-xiangqi'] .variant :global(svg),
	.ladder-row[data-testid='ladder-jieqi'] .variant :global(svg) {
		color: #dc2626;
	}
	.goal :global(svg) {
		color: #d97706;
	}
	.first-art {
		width: 88px;
		height: 88px;
		border-radius: 10px;
		display: grid;
		place-items: center;
		color: var(--tone);
		background: var(--tone-bg);
	}
	.kpi-item {
		align-items: center;
		text-align: center;
	}
	.wdl-stack {
		align-items: center;
	}
	@media (max-width: 899px) {
		.kpis {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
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
	.empty-list p {
		white-space: pre-line;
		text-wrap: balance;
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
		font-size: 12px;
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
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 6px;
		}
		.kpi-item {
			padding: 6px 8px;
		}
		.kpi-item b {
			font-size: 15px;
		}
	}
	@media (max-width: 520px) {
		.ladder-row {
			gap: 6px;
		}
		.variant {
			width: 100%;
		}
	}

	.variant {
		width: auto;
		min-width: 96px;
		white-space: nowrap;
	}
	:global(html[data-resolved-mode='dark']) .variant :global(svg) {
		color: #93c5fd;
	}
	:global(html[data-resolved-mode='dark'])
		.ladder-row[data-testid='ladder-xiangqi']
		.variant
		:global(svg) {
		color: #fca5a5;
	}
	:global(html[data-resolved-mode='dark']) .goal :global(svg) {
		color: #fcd34d;
	}
	.progress.guest {
		grid-template: minmax(0, 1fr) / minmax(0, 1fr);
		place-items: center;
		padding: 24px 20px 6vh;
	}
	.invite {
		display: flex;
		flex-direction: column;
		align-items: center;
		text-align: center;
		max-width: 42rem;
	}
	.invite-art {
		--face: clamp(40px, min(9vw, 10vh), 76px);
		display: flex;
		align-items: flex-end;
		gap: clamp(6px, 1.6vw, 18px);
		padding-top: calc(var(--face) * 0.8);
		margin-bottom: clamp(20px, 4vh, 36px);
	}
	.invite-art span {
		display: block;
		width: var(--face);
		height: var(--face);
		transform: translateY(calc(var(--step) * var(--face) * -0.16))
			rotate(calc((var(--step) - 2.5) * 3deg));
	}
	.invite-art :global(svg) {
		width: 100%;
		height: 100%;
	}
	.invite h1 {
		margin: 0;
		font-size: clamp(28px, min(5.5vw, 6vh), 48px);
		font-weight: 900;
		line-height: 1.15;
		letter-spacing: -0.02em;
		text-wrap: balance;
	}
	.invite p {
		margin: 14px 0 clamp(22px, 4vh, 32px);
		max-width: 28rem;
		font-size: clamp(16px, min(2.4vw, 2.6vh), 20px);
		line-height: 1.5;
		color: var(--text);
		opacity: 0.78;
		text-wrap: balance;
	}
	.invite-go {
		min-height: 52px;
		padding: 0 28px;
		gap: 10px;
		font-size: 18px;
		font-weight: 800;
		border-radius: 8px;
	}
	.progress.fresh {
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: minmax(0, 1fr) auto;
		align-content: stretch;
	}
	.progress.fresh .empty {
		grid-column: 1;
		grid-row: 1;
		margin: 0;
		max-width: none;
		justify-content: center;
	}
	.progress.fresh .ladder-card {
		grid-column: 1;
		grid-row: 2;
	}
	.games-head h2 {
		white-space: nowrap;
	}
	@media (max-width: 899px) {
		.kpi-item b {
			font-size: 22px;
		}
		.wdl-stack {
			flex-direction: row;
			gap: 8px;
			flex-wrap: nowrap;
		}
		.wdl-stack b {
			font-size: 20px;
		}
		.games-head {
			flex-wrap: wrap;
		}
	}

	/* Kid-friendly stats */
	.kpi-item {
		cursor: pointer;
		text-align: left;
		align-items: flex-start;
		font: inherit;
		color: inherit;
		position: relative;
		gap: 4px;
	}
	.kpi-item::after {
		content: '';
		position: absolute;
		right: 7px;
		top: 7px;
		width: 6px;
		height: 6px;
		border-top: 1.5px solid var(--tone);
		border-right: 1.5px solid var(--tone);
		transform: rotate(45deg);
		opacity: 0.55;
	}
	.kpi-item:hover {
		border-color: var(--tone);
	}
	.pair {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 6px;
		width: 100%;
	}
	.pair > b {
		flex: none;
	}
	.pair > span {
		flex: 1 1 auto;
		min-width: min(max-content, 100%);
	}
	.kpi-item .kpi-label {
		color: var(--text);
		opacity: 0.8;
	}
	.pair b {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.pair.small b {
		font-size: 15px;
	}
	.wdl-stack {
		display: flex;
		flex-direction: column;
		width: 100%;
		align-items: stretch;
	}
	.wdl-stack b {
		margin-right: 0;
	}
	.help {
		margin-left: auto;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		font-weight: 800;
		cursor: pointer;
		color: var(--text);
	}
	.ladder-card h2 {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.ladder-intro {
		margin: -4px 0 10px;
		font-size: 13px;
		line-height: 1.4;
	}
	.ladder-row {
		flex-direction: column;
		align-items: stretch;
		gap: 6px;
		margin-bottom: 12px;
	}
	.ladder-top {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.ladder-next {
		margin-left: auto;
		font-size: 12.5px;
		font-weight: 700;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.play-next {
		flex-shrink: 0;
	}
	.steps {
		display: flex;
		align-items: center;
		justify-content: space-between;
		position: relative;
		padding: 2px 4px 0;
	}
	.steps::before {
		content: '';
		position: absolute;
		left: 22px;
		right: 22px;
		top: 21px;
		height: 3px;
		background: var(--border-strong);
		border-radius: 2px;
	}
	.step {
		z-index: 1;
		width: 40px;
		height: 40px;
		flex-shrink: 0;
	}
	.step-no {
		position: absolute;
		left: -4px;
		top: -5px;
		min-width: 15px;
		height: 15px;
		padding: 0 3px;
		border-radius: 4px;
		background: var(--text);
		color: var(--bg);
		font-size: 10px;
		font-weight: 800;
		display: grid;
		place-items: center;
	}
	.chart-box {
		flex: 1;
	}
	.trend {
		display: flex;
		gap: 8px;
		width: 100%;
		height: 100%;
		max-height: 180px;
		min-height: 110px;
		padding: 4px 6px 4px 0;
	}
	.trend-axis {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
	}
	.trend-plot {
		position: relative;
		flex: 1;
		min-width: 0;
		margin: 7px 0;
	}
	.trend-plot svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.trend-mid {
		position: absolute;
		left: 0;
		right: 0;
		top: 50%;
		border-top: 1px dashed var(--border-strong);
	}
	.trend-dot {
		position: absolute;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: #15803d;
		transform: translate(-50%, -50%);
	}
	:global(html[data-resolved-mode='dark']) .trend-dot {
		background: #4ade80;
	}

	.game-chart {
		flex: none;
		height: 150px;
	}
	.axis.start {
		text-anchor: start;
	}
	.axis {
		font-size: 9px;
		fill: var(--muted);
		text-anchor: end;
	}
	.chart-caption {
		margin: 6px 0 0;
		font-size: 12.5px;
	}
	.story-text {
		margin: 0 0 8px;
		font-size: 13.5px;
		font-weight: 600;
	}
	.review-stats {
		container-type: inline-size;
		flex: none;
		margin-top: 12px;
	}
	.review-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-auto-rows: 1fr;
		gap: 8px;
	}
	.review-tile {
		min-width: 0;
		padding: 10px 12px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-2);
		font-size: 13px;
		color: var(--text);
	}
	.tile-head {
		display: flex;
		align-items: center;
		min-height: 33px;
		gap: 6px;
		font-weight: 700;
	}
	.tile-dot {
		width: 8px;
		height: 8px;
		flex: none;
		border-radius: 50%;
		background: var(--c);
	}
	.tile-count {
		flex: none;
		margin-left: auto;
		padding-left: 6px;
		color: var(--c);
		font-size: 28px;
		line-height: 1.15;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	.review-tile.quiet .tile-count {
		color: var(--muted);
	}
	.tile-accuracy {
		display: block;
		margin-top: 4px;
		font-size: 28px;
		line-height: 1.15;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	.tile-moves {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 4px;
		margin-top: 8px;
		line-height: 1.4;
	}
	.review-tile.quiet {
		background: transparent;
		color: var(--muted);
	}
	.review-tile.quiet .tile-dot {
		opacity: 0.5;
	}
	@container (max-width: 420px) {
		.review-grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.mark-detail {
		margin-top: 8px;
		padding: 8px 10px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		display: flex;
		align-items: center;
		gap: 8px;
		justify-content: space-between;
	}
	.mark-detail p {
		margin: 0;
		font-size: 13px;
	}
	.explain {
		margin: auto;
		inset: 0;
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 0;
		--dialog-width: min(440px, calc(100vw - 32px));
		width: var(--dialog-width);
		background: var(--card-surface);
		color: var(--text);
	}
	.explain::backdrop {
		background: rgb(0 0 0 / 0.35);
	}
	.explain-body {
		flex: 0 1 auto;
		min-height: 0;
		overflow-y: auto;
		padding: 16px 18px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.explain-head {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.explain-head h2 {
		margin: 0;
		font-size: 17px;
	}
	.explain p {
		margin: 0;
		font-size: 14px;
		line-height: 1.45;
	}
	.explain h3 {
		margin: 4px 0 0;
		font-size: 13px;
	}
	.detail-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.detail-list li {
		display: flex;
		justify-content: space-between;
		gap: 10px;
		align-items: baseline;
		font-size: 13.5px;
	}
	.detail-list .pair {
		width: auto;
		grid-template-columns: 3.5ch auto;
	}
	.tip {
		padding: 8px 10px;
		border-radius: 6px;
		background: var(--surface-2);
	}
	@media (max-width: 899px) {
		.progress {
			flex: 1;
			min-height: 0;
			height: 100%;
			overflow-x: hidden;
			overflow-y: auto;
			overscroll-behavior: contain;
			-webkit-overflow-scrolling: touch;
			grid-template-rows: none;
			grid-auto-rows: max-content;
			align-content: start;
		}
		.progress.guest {
			grid-template-rows: minmax(0, 1fr);
			align-content: normal;
		}
		.progress.fresh {
			grid-template-rows: minmax(min-content, 1fr) auto;
			align-content: normal;
		}
		.chart,
		.progress.story .chart {
			display: flex;
			grid-row: 3;
			overflow: visible;
		}
		.progress.story .chart {
			grid-row: 2;
		}
		.games {
			grid-row: 4;
		}
		.progress.story .games {
			grid-row: 3;
		}
		.game-list {
			overflow: visible;
			flex: none;
		}
		.game-chart {
			height: 150px;
		}
		.progress:not(.guest) {
			display: flex;
			flex-direction: column;
			overflow: hidden;
			gap: 8px;
		}
		.section-tabs {
			display: grid;
			flex: none;
			border-radius: 6px;
		}
		.section-tabs button {
			flex-direction: column;
			gap: 2px;
			min-height: 44px;
			padding: 4px 2px;
			border-radius: 4px;
			font-size: 11px;
			line-height: 1.15;
		}
		.progress:not(.guest) > .card {
			display: none;
		}
		.progress[data-section='training'] > [data-testid='progress-stats'],
		.progress[data-section='road'] > [data-testid='beat-dad'],
		.progress[data-section='chart'] > [data-testid='progress-chart'],
		.progress[data-section='recent'] > [data-testid='saved-games'] {
			display: flex;
			flex-direction: column;
			flex: 1 1 0;
			min-height: 0;
			overflow-x: hidden;
			overflow-y: scroll;
			scrollbar-gutter: stable;
			overscroll-behavior: contain;
			-webkit-overflow-scrolling: touch;
		}
		.progress[data-section] > .card > * {
			flex-shrink: 0;
		}
		.progress.story[data-section='road'] > [data-testid='beat-dad'] {
			display: none;
		}
		.progress.story[data-section='road'] > [data-testid='progress-chart'] {
			display: flex;
			flex-direction: column;
			flex: 1;
			min-height: 0;
			overflow-y: auto;
		}
		.progress .game-list {
			overflow: visible;
		}
	}
</style>
