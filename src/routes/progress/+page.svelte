<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { keepParams, config } from '#lib/url-config.svelte.js';
	import { writeConfig } from '#lib/url-config.js';
	import { replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { liveQuery } from 'dexie';
	import { db, type DrillProgress } from '#lib/db.js';
	import { app } from '#lib/app.svelte.js';
	import BotAvatar from '#lib/components/BotAvatar.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import SkillSummary from '#lib/components/SkillSummary.svelte';
	import { accuracyTrend, levelsBeaten, sortNewest, summarize } from '#lib/analytics/analytics.js';
	import { buildDrillDeck, type DrillCard } from '#lib/analytics/drills.js';
	import { buildDailyMissions } from '#lib/analytics/missions.js';
	import { buildSkillProfile } from '#lib/analytics/profile.js';
	import { loadCatalog } from '#lib/library/books.js';
	import type { BookEntry } from '#lib/library/model.js';
	import type { GameRecord } from '#lib/library/records.js';
	import { LEVELS } from '#lib/engine/levels.js';
	import type { Game, GameType } from '#lib/types.js';
	import { GAMES, gameInfo } from '#lib/game/catalog.js';
	import { i18n, t, tDynamic, type MessageKey } from '#lib/i18n/index.svelte.js';

	let games = $state<Game[]>([]);
	let drillRows = $state<DrillProgress[]>([]);
	let libRecords = $state<GameRecord[]>([]);
	let catalog = $state<BookEntry[]>([]);

	onMount(() => {
		void loadCatalog().then((c) => (catalog = c));
	});

	$effect(() => {
		const id = app.activeId;
		if (!app.ready || !id) {
			games = [];
			drillRows = [];
			libRecords = [];
			return;
		}
		const subGames = liveQuery(() => db.games.where('profileId').equals(id).toArray()).subscribe(
			(rows) => (games = rows)
		);
		const subDrills = liveQuery(() =>
			db.drillProgress.where('profileId').equals(id).toArray()
		).subscribe((rows) => (drillRows = rows));
		const subLib = liveQuery(() =>
			db.gameRecords.where('profileId').equals(id).toArray()
		).subscribe((rows) => (libRecords = rows));
		return () => {
			subGames.unsubscribe();
			subDrills.unsubscribe();
			subLib.unsubscribe();
		};
	});

	/** The chip row scopes the whole page to one game. */
	type Filter = 'all' | GameType;
	let filter = $state<Filter>('all');
	const RECENT_LIMIT = 5;
	let showAll = $state(false);
	const scoped = $derived(filter === 'all' ? games : games.filter((g) => g.gameType === filter));

	const stats = $derived(summarize(scoped));
	const beaten = $derived(levelsBeaten(games));
	const newest = $derived(sortNewest(scoped));
	const listed = $derived(showAll ? newest : newest.slice(0, RECENT_LIMIT));
	const trend = $derived(accuracyTrend(scoped));
	const trendGain = $derived(
		trend.length < 2 ? 0 : trend[trend.length - 1].accuracy - trend[0].accuracy
	);
	const trendX = (i: number) => (trend.length < 2 ? 50 : 2 + (i / (trend.length - 1)) * 96);
	const countLabel = (n: number, one: MessageKey, many: MessageKey) => t(n === 1 ? one : many);

	// The next challenge: the chosen game, or the one played last.
	const heroGame = $derived(
		filter !== 'all' ? filter : (sortNewest(games)[0]?.gameType ?? config.game)
	);
	const skillProfile = $derived(buildSkillProfile(games, heroGame));
	const done = $derived(beaten[heroGame]);
	const next = $derived(Math.min(LEVELS.length, done + 1));
	const drillDeck = $derived(buildDrillDeck(app.activeId ?? '', games, skillProfile, drillRows));
	const missions = $derived(
		buildDailyMissions({
			profile: skillProfile,
			deck: drillDeck,
			catalog,
			records: libRecords,
			nextLevel: next
		})
	);

	let pageEl: HTMLDivElement | undefined;
	async function pick(choice: Filter) {
		filter = choice;
		showAll = false;
		await tick();
		pageEl?.scrollTo({ top: 0 });
	}

	/** Closing Game Review returns to where the list was. */
	let savedScroll = 0;
	function keepScroll(el: HTMLDivElement) {
		pageEl = el;
		el.scrollTop = savedScroll;
	}

	let pickedId = $state<string | null>(null);
	let pickedPly = $state(0);
	const queryId = $derived(page.url.searchParams.get('replay'));
	let replaying = $state(false);
	$effect(() => {
		if (queryId) {
			pickedId = queryId;
			pickedPly = 0;
			replaying = true;
		}
	});
	const picked = $derived(games.find((g) => g.id === pickedId) ?? null);
	function review(id: string, ply = 0) {
		savedScroll = pageEl?.scrollTop ?? 0;
		pickedId = id;
		pickedPly = ply;
		replaying = true;
	}
	const loadReplay = () => import('#lib/components/Replay.svelte');
	let Replay = $state.raw<Awaited<ReturnType<typeof loadReplay>>['default'] | null>(null);
	$effect(() => {
		if (replaying && picked && !Replay) void loadReplay().then((m) => (Replay = m.default));
	});

	let drillSession = $state<{ cards: readonly DrillCard[]; title: string } | null>(null);
	const loadDrill = () => import('#lib/components/MistakeDrill.svelte');
	let MistakeDrill = $state.raw<Awaited<ReturnType<typeof loadDrill>>['default'] | null>(null);
	$effect(() => {
		if (drillSession && !MistakeDrill) void loadDrill().then((m) => (MistakeDrill = m.default));
	});
	function startDrill(cards: readonly DrillCard[], title: string) {
		if (!cards.length) return;
		savedScroll = pageEl?.scrollTop ?? 0;
		drillSession = { cards: [...cards], title };
	}
	function closeDrill() {
		drillSession = null;
	}
	onMount(() => {
		const preload = () => void loadReplay().then((m) => (Replay = m.default));
		if (typeof requestIdleCallback === 'function') requestIdleCallback(preload, { timeout: 3000 });
		else setTimeout(preload, 1500);
	});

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

	// Explanation dialog shared by the stat strip and the ladders.
	type Topic = 'games' | 'record' | 'accuracy' | 'streak' | 'ladder';
	let topic = $state<Topic | null>(null);
	let dialogEl = $state<HTMLDialogElement | null>(null);
	function explain(nextTopic: Topic) {
		topic = nextTopic;
		dialogEl?.showModal();
	}

	const byType = $derived(
		GAMES.filter((v) => filter === 'all' || v.type === filter).map((v) => {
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
	const bestStreak = $derived.by(() => {
		let best = 0;
		let run = 0;
		for (const g of [...newest].reverse()) {
			run = g.result === 'win' ? run + 1 : 0;
			best = Math.max(best, run);
		}
		return best;
	});
	const scored = $derived(scoped.filter((g) => typeof g.accuracy === 'number'));
	const bestGame = $derived(
		scored.length ? scored.reduce((a, b) => ((b.accuracy ?? 0) > (a.accuracy ?? 0) ? b : a)) : null
	);
	const botGames = $derived(scoped.filter((g) => g.mode === 'bot').length);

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
		return `${variantName(g.gameType)} · vs ${opponent(g)} · ${resultLabel(g)}`;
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

{#snippet helpButton()}
	<button
		type="button"
		class="btn-icon help"
		aria-label={t('progress.ladderHelp')}
		data-testid="ladder-help"
		onclick={() => explain('ladder')}
	>
		?
	</button>
{/snippet}

{#snippet tileBody(type: GameType)}
	<span class="tile-top">
		<span class="tile-icon"><Icon name={gameInfo(type).icon} size={18} /></span>
		<span class="tile-name">{variantName(type)}</span>
		<span class="tile-count">{beaten[type]}/{LEVELS.length}</span>
	</span>
	<span class="pips" aria-hidden="true">
		{#each LEVELS as l (l.level)}
			<i class={{ on: l.level <= beaten[type] }}></i>
		{/each}
	</span>
{/snippet}

{#snippet ladders(fresh: boolean)}
	<section class="card ladders" data-testid="ladders">
		<div class="card-head">
			<h2>
				<span class="sec-icon"><Icon name="trophy" size={20} /></span>
				<span>{t('progress.ladder')}</span>
			</h2>
			{@render helpButton()}
		</div>
		<div class="tiles">
			{#each GAMES as v (v.type)}
				{#if fresh}
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<a
						class="tile"
						href={playHref(v.type, Math.min(LEVELS.length, beaten[v.type] + 1))}
						data-testid={'ladder-' + v.type}
						data-beaten={beaten[v.type]}
					>
						{@render tileBody(v.type)}
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{:else}
					<button
						type="button"
						class="tile"
						data-testid={'ladder-' + v.type}
						data-beaten={beaten[v.type]}
						onclick={() => pick(v.type)}
					>
						{@render tileBody(v.type)}
					</button>
				{/if}
			{/each}
		</div>
	</section>
{/snippet}

{#if drillSession && app.activeId}
	{#if MistakeDrill}<MistakeDrill
			profileId={app.activeId}
			cards={drillSession.cards}
			title={drillSession.title}
			onclose={closeDrill}
		/>{/if}
{:else if replaying && picked}
	{#if Replay}<Replay
			gameType={picked.gameType}
			moves={picked.moves}
			evals={picked.evals}
			accuracy={picked.accuracy}
			moveCounts={picked.moveCounts}
			title={replayTitle(picked)}
			flipped={picked.playerSide === 'b'}
			vsComputer={picked.mode === 'bot'}
			result={picked.result}
			gameId={picked.id}
			notes={picked.notes}
			setup={picked.setup}
			initialPly={pickedPly}
			onclose={closeReplay}
		/>{/if}
{:else}
	<div
		class={['progress', { guest: !app.active }]}
		data-testid="progress-page"
		{@attach keepScroll}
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
		{:else if games.length === 0}
			<h1 class="sr-only">{t('progress.heading')}</h1>
			<div class="layout fresh">
				<section class="card first-game" data-testid="progress-stats">
					<div class="first-game-body" data-testid="progress-empty">
						<span class="first-art" aria-hidden="true">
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
				{@render ladders(true)}
			</div>
		{:else}
			<h1 class="sr-only">{t('progress.heading')}</h1>
			<div
				class={['layout', { scoped: filter !== 'all', 'no-trend': trend.length === 0 }]}
				data-testid="progress-layout"
			>
				<div class="main">
					<div class="chips" role="group" aria-label={t('progress.filter')}>
						<button
							type="button"
							class="chip"
							aria-pressed={filter === 'all'}
							data-testid="filter-all"
							onclick={() => pick('all')}
						>
							{t('progress.allGames')}
						</button>
						{#each GAMES as v (v.type)}
							<button
								type="button"
								class="chip"
								aria-pressed={filter === v.type}
								data-testid={'filter-' + v.type}
								onclick={() => pick(v.type)}
							>
								<Icon name={v.icon} size={15} />
								<span>{variantName(v.type)}</span>
							</button>
						{/each}
					</div>

					<section class="hero" data-testid="beat-dad" data-game={heroGame} data-beaten={done}>
						<span class="hero-face" aria-hidden="true">
							<BotAvatar variant={LEVELS[next - 1].icon} size={52} />
						</span>
						<div class="hero-text">
							<p>{variantName(heroGame)} · {t('progress.levelOf', { level: next })}</p>
							<h2>
								{done >= LEVELS.length
									? t('progress.allBeaten')
									: t('progress.beatName', { name: levelName(next) })}
							</h2>
						</div>
						<!-- eslint-disable svelte/no-navigation-without-resolve -->
						<a
							class="hero-play"
							href={playHref(heroGame, next)}
							data-testid={'ladder-play-' + heroGame}
						>
							<Icon name="play" size={16} />
							<span>{t('progress.play')}</span>
						</a>
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
						{#if filter !== 'all'}{@render helpButton()}{/if}
						<div class="steps">
							{#each LEVELS as l (l.level)}
								<span
									role="img"
									class={[
										'badge-lvl',
										{
											beaten: l.level <= done,
											target: done < LEVELS.length && l.level === next
										}
									]}
									title={levelName(l.level)}
									aria-label={l.level +
										'. ' +
										levelName(l.level) +
										(l.level <= done ? t('progress.beatenSuffix') : '')}
								>
									<BotAvatar variant={l.icon} size={30} />
									{#if l.level <= done}
										<span class="lvl-check"><Icon name="check" size={10} strokeWidth={3} /></span>
									{/if}
								</span>
							{/each}
						</div>
					</section>

					{#if filter === 'all'}{@render ladders(false)}{/if}

					<section class="card recent" data-testid="saved-games">
						<div class="card-head">
							<h2>
								<span class="sec-icon"><Icon name="book" size={20} /></span>
								<span>{t('progress.recent')}</span>
							</h2>
							{#if newest.length > RECENT_LIMIT}
								<button
									type="button"
									class="btn small"
									data-testid="see-all"
									aria-expanded={showAll}
									onclick={() => (showAll = !showAll)}
								>
									{showAll
										? t('progress.showLess')
										: t('progress.seeAll', { count: newest.length })}
								</button>
							{/if}
						</div>
						{#if listed.length === 0}
							<div class="empty-list" data-testid="progress-empty">
								<p class="muted">{t('progress.noGames')}</p>
							</div>
						{:else}
							<ul class="game-list">
								{#each listed as g (g.id)}
									<li data-testid="saved-game" data-mode={g.mode} data-result={g.result}>
										<button
											type="button"
											class="game-row"
											data-testid="replay-game"
											onclick={() => review(g.id)}
										>
											<span class={['res-badge', g.result]}>{resultLabel(g)}</span>
											<span class="game-info">
												<span class="g-main">
													<strong>{variantName(g.gameType)}</strong> · vs {opponent(g)}
												</span>
												<span class="g-sub">
													{#if g.gameType !== 'jieqi' && g.gameType !== 'gomoku' && g.gameType !== 'shogi' && g.gameType !== 'backgammon' && g.accuracy !== null}
														<span>{t('progress.accuracy')} {g.accuracy}%</span>
													{/if}
													<span>{dateLabel(g.createdAt)}</span>
												</span>
											</span>
											<span class="chev" aria-hidden="true">
												<Icon name="chevron-right" size={18} />
											</span>
										</button>
									</li>
								{/each}
							</ul>
						{/if}
					</section>
				</div>

				<div class="side">
					<section
						class="card stats"
						data-testid="progress-stats"
						aria-label={t('progress.training', { name: app.active.name })}
					>
						<button type="button" data-testid="kpi-games" onclick={() => explain('games')}>
							<b>{stats.played}</b>
							<span>{countLabel(stats.played, 'progress.game', 'progress.games')}</span>
						</button>
						<button type="button" data-testid="kpi-record" onclick={() => explain('record')}>
							<b>{stats.wins}</b>
							<span>{countLabel(stats.wins, 'progress.win', 'progress.wins')}</span>
						</button>
						<button type="button" data-testid="kpi-accuracy" onclick={() => explain('accuracy')}>
							<b>{stats.avgAccuracy === null ? '–' : stats.avgAccuracy + '%'}</b>
							<span>{t('progress.accuracy')}</span>
						</button>
						<button type="button" data-testid="kpi-streak" onclick={() => explain('streak')}>
							<b>
								{#if stats.streak > 0}<span class="flame">
										<Icon name="flame" size={18} />
									</span>{/if}
								{stats.streak}
							</b>
							<span>{t('progress.winStreak')}</span>
						</button>
					</section>

					{#if trend.length}
						<section class="card trend-card" data-testid="progress-chart">
							<div class="card-head">
								<h2>
									<span class="sec-icon"><Icon name="target" size={20} /></span>
									<span>{t('progress.accuracy')}</span>
								</h2>
								{#if trendGain > 0}
									<span class="gain">{t('progress.trendUp', { n: trendGain })}</span>
								{/if}
							</div>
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
							<p class="muted caption">
								{trend.length < 2
									? t('progress.fewGames')
									: t('progress.trendCaption', { count: trend.length })}
							</p>
						</section>
					{/if}

					<section class="card tip-card">
						<h2>{t('progress.tryNext')}</h2>
						<p>{t('explain.accuracy.tip')}</p>
					</section>
				</div>
			</div>

			<div class="skills-wrap">
				<SkillSummary
					profile={skillProfile}
					deck={drillDeck}
					{missions}
					{catalog}
					{libRecords}
					{playHref}
					onreview={review}
					ondrill={startDrill}
				/>
			</div>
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
								{#if topic === 'games'}
									<b>{row.played}</b>
									<span>{countLabel(row.played, 'progress.game', 'progress.games')}</span>
								{:else}
									<b>{row.wins}</b>
									<span>{countLabel(row.wins, 'progress.win', 'progress.wins')}</span>
									<b>{row.draws}</b>
									<span>{countLabel(row.draws, 'progress.draw', 'progress.draws')}</span>
									<b>{row.losses}</b>
									<span>{countLabel(row.losses, 'progress.loss', 'progress.losses')}</span>
								{/if}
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
								{t('explain.bestGame')}: {variantName(bestGame.gameType)} · {opponent(bestGame)}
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
					{#each GAMES as v (v.type)}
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
	/* One scroll for the whole page; the layout follows the room it has, not the screen. */
	.progress {
		--accent-ink: color-mix(in srgb, var(--accent) 65%, var(--text));
		flex: 1;
		height: 100%;
		min-height: 0;
		overflow: hidden auto;
		overscroll-behavior: contain;
		-webkit-overflow-scrolling: touch;
		padding: 14px 18px;
		container-type: inline-size;
	}
	.layout {
		display: flex;
		flex-direction: column;
		gap: 12px;
		max-width: 1180px;
		margin: 0 auto;
	}
	.skills-wrap {
		max-width: 1180px;
		margin: 14px auto 0;
	}
	.main,
	.side {
		display: contents;
	}
	.ladders {
		order: 1;
		grid-area: ladders;
	}
	.recent {
		order: 2;
		grid-area: recent;
	}
	.trend-card {
		order: 3;
		grid-area: trend;
	}
	.chips {
		grid-area: chips;
	}
	.hero {
		grid-area: hero;
	}
	.stats {
		grid-area: stats;
	}
	.tip-card {
		display: none;
		order: 4;
	}
	.card {
		padding: 12px 14px;
		min-width: 0;
	}
	.card h2 {
		margin: 0;
	}
	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-bottom: 10px;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		min-width: 0;
		flex-shrink: 0;
		padding: 2px;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		flex-shrink: 0;
		min-height: 36px;
		padding: 0 12px;
		border-radius: 999px;
		border: 1px solid var(--card-edge, var(--border));
		background: var(--card-surface, var(--surface));
		color: var(--text);
		font-size: 13px;
		font-weight: 700;
		white-space: nowrap;
	}
	.chip[aria-pressed='true'] {
		background: var(--accent);
		border-color: var(--accent);
		color: var(--accent-text);
	}

	.hero {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		grid-template-areas:
			'face text help'
			'steps steps steps'
			'play play play';
		align-items: center;
		gap: 12px;
		padding: 14px;
		border-radius: 12px;
		background: var(--accent);
		color: var(--accent-text);
		flex-shrink: 0;
	}
	.hero-face {
		grid-area: face;
		display: grid;
		place-items: center;
		width: 64px;
		height: 64px;
		border-radius: 12px;
		background: var(--surface);
	}
	.hero-text {
		grid-area: text;
		min-width: 0;
	}
	.hero-text p {
		margin: 0;
		font-size: 12px;
		font-weight: 800;
		color: var(--accent-text);
	}
	.hero-text h2 {
		margin: 2px 0 0;
		font-size: 22px;
		font-weight: 900;
		line-height: 1.2;
		text-wrap: balance;
	}
	.hero .help {
		grid-area: help;
		align-self: start;
		margin: 0;
		background: transparent;
		border-color: color-mix(in srgb, var(--accent-text) 40%, transparent);
		color: var(--accent-text);
	}
	.hero-play {
		grid-area: play;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		min-height: 48px;
		padding: 0 28px;
		border-radius: 10px;
		background: var(--accent-text);
		color: var(--accent);
		font-size: 17px;
		font-weight: 900;
		text-decoration: none;
	}
	.hero-play:hover {
		background: color-mix(in srgb, var(--accent-text) 88%, var(--accent));
	}
	.hero :focus-visible {
		outline-color: var(--accent-text);
	}
	.steps {
		grid-area: steps;
		display: flex;
		align-items: center;
		justify-content: space-between;
		position: relative;
	}
	.steps::before {
		content: '';
		position: absolute;
		left: 20px;
		right: 20px;
		top: 50%;
		height: 3px;
		background: color-mix(in srgb, var(--accent-text) 30%, transparent);
	}
	.badge-lvl {
		position: relative;
		display: grid;
		place-items: center;
		width: 42px;
		height: 42px;
		flex-shrink: 0;
		border-radius: 10px;
		background: color-mix(in srgb, var(--accent-text) 18%, var(--accent));
		border: 2px solid color-mix(in srgb, var(--accent-text) 35%, transparent);
	}
	.badge-lvl.target {
		background: var(--surface);
		border-color: var(--accent-text);
		box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-text) 50%, transparent);
	}
	.badge-lvl.beaten {
		background: var(--surface);
		border-color: var(--ok);
	}
	.lvl-check {
		position: absolute;
		right: -4px;
		bottom: -4px;
		width: 16px;
		height: 16px;
		border-radius: 50%;
		background: var(--ok);
		color: var(--surface);
		display: grid;
		place-items: center;
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		padding: 6px;
		flex-shrink: 0;
	}
	.stats button {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-start;
		gap: 2px;
		min-width: 0;
		padding: 6px 2px;
		border: 0;
		border-radius: 6px;
		background: none;
		text-align: center;
	}
	.stats button:hover {
		background: var(--surface-hover);
	}
	.stats button + button {
		border-left: 1px solid var(--border);
	}
	.stats b {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		font-size: 22px;
		font-weight: 800;
		line-height: 1.2;
		font-variant-numeric: tabular-nums;
	}
	.stats button > span {
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
		line-height: 1.25;
	}
	.flame {
		display: inline-flex;
		color: var(--accent-ink);
	}

	.sec-icon {
		width: 30px;
		height: 30px;
		border-radius: 6px;
		display: inline-grid;
		place-items: center;
		color: var(--accent-ink);
		background: var(--accent-soft);
		flex-shrink: 0;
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
	.ladders,
	.recent {
		container-type: inline-size;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
	}
	@container (min-width: 440px) {
		.tiles {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.tile {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-width: 0;
		padding: 10px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		text-align: left;
		text-decoration: none;
	}
	.tile:hover {
		border-color: var(--border-strong);
		background: var(--surface-hover);
	}
	.tile-top {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 13px;
		font-weight: 800;
	}
	.tile-icon {
		display: inline-flex;
		flex-shrink: 0;
		color: var(--accent-ink);
	}
	.tile-name {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.tile-count {
		margin-left: auto;
		font-size: 12px;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.pips {
		display: flex;
		gap: 3px;
	}
	.pips i {
		flex: 1;
		height: 6px;
		border-radius: 3px;
		background: var(--border-strong);
	}
	.pips i.on {
		background: var(--accent);
	}

	.game-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.game-row {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		min-height: 52px;
		padding: 8px 10px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		text-align: left;
	}
	.game-row:hover {
		border-color: var(--border-strong);
		background: var(--surface-hover);
	}
	.game-info {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.g-main {
		font-size: 13.5px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.g-sub {
		display: flex;
		flex-wrap: wrap;
		gap: 2px 8px;
		font-size: 12px;
		font-weight: 700;
		color: var(--muted);
	}
	.chev {
		display: inline-flex;
		color: var(--muted);
	}
	.res-badge {
		min-width: 44px;
		padding: 4px 6px;
		border-radius: 6px;
		text-align: center;
		font-size: 12px;
		font-weight: 800;
	}
	.res-badge.win {
		background: color-mix(in srgb, var(--ok) 16%, transparent);
		color: color-mix(in srgb, var(--ok) 45%, var(--text));
	}
	.res-badge.loss {
		background: color-mix(in srgb, var(--danger) 14%, transparent);
		color: color-mix(in srgb, var(--danger) 55%, var(--text));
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
	.empty-list {
		text-align: center;
	}
	.empty-list p {
		white-space: pre-line;
		text-wrap: balance;
	}

	.gain {
		font-size: 12px;
		font-weight: 800;
		color: color-mix(in srgb, var(--ok) 45%, var(--text));
		white-space: nowrap;
	}
	.trend {
		display: flex;
		gap: 8px;
		height: 130px;
		padding-right: 6px;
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
	.trend-plot polyline {
		fill: none;
		stroke: var(--accent-ink);
		stroke-width: 2.5;
		stroke-linecap: round;
		stroke-linejoin: round;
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
		background: var(--accent-ink);
		transform: translate(-50%, -50%);
	}
	.caption {
		margin: 6px 0 0;
		font-size: 12.5px;
	}
	.tip-card p {
		margin: 6px 0 0;
		font-size: 13.5px;
	}

	.layout.fresh {
		max-width: 720px;
	}
	.layout.fresh .ladders {
		order: 0;
	}
	.first-game-body {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		padding: 10px 8px;
		text-align: center;
	}
	.first-game-body p {
		margin: 0;
		font-weight: 800;
		font-size: 16px;
	}
	.first-art {
		width: 88px;
		height: 88px;
		border-radius: 10px;
		display: grid;
		place-items: center;
		color: var(--accent-ink);
		background: var(--accent-soft);
	}

	/* Tablet: challenge and stats across the top, then two columns. */
	@container (min-width: 600px) {
		.layout:not(.fresh) {
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1fr));
			grid-template-areas:
				'chips chips'
				'hero hero'
				'stats stats'
				'ladders trend'
				'ladders recent';
			grid-template-rows: auto auto auto auto 1fr;
			align-items: start;
		}
		.layout.no-trend:not(.fresh) {
			grid-template-areas:
				'chips chips'
				'hero hero'
				'stats stats'
				'ladders recent';
			grid-template-rows: none;
		}
		.layout.scoped:not(.fresh) {
			grid-template-areas:
				'chips chips'
				'hero hero'
				'stats stats'
				'trend recent';
			grid-template-rows: none;
		}
		.layout.scoped.no-trend:not(.fresh) {
			grid-template-areas:
				'chips chips'
				'hero hero'
				'stats stats'
				'recent recent';
		}
		.hero {
			grid-template-columns: auto minmax(0, 1fr) auto auto;
			grid-template-areas:
				'face text play help'
				'steps steps steps steps';
		}
		.hero .help {
			align-self: center;
		}
	}

	/* Desktop: the challenge and games on the left, the numbers on the right. */
	@container (min-width: 900px) {
		.layout:not(.fresh) {
			grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
			grid-template-areas: none;
			grid-template-rows: none;
		}
		.layout:not(.fresh) .main,
		.layout:not(.fresh) .side {
			display: flex;
			flex-direction: column;
			gap: 12px;
			min-width: 0;
		}
		.tip-card {
			display: block;
		}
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
</style>
