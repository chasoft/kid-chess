<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { drillsForWeakness, type DrillCard, type DrillDeck } from '#lib/analytics/drills.js';
	import { recommendBookForWeakness, type Mission } from '#lib/analytics/missions.js';
	import { openingLabel } from '#lib/analytics/openings.js';
	import type {
		GamePhase,
		SkillProfile,
		StrengthItem,
		WeaknessItem
	} from '#lib/analytics/profile.js';
	import Icon from '#lib/components/Icon.svelte';
	import SkillRadar from '#lib/components/SkillRadar.svelte';
	import { gameInfo } from '#lib/game/catalog.js';
	import { i18n, t, tDynamic, type MessageKey } from '#lib/i18n/index.svelte.js';
	import type { BookEntry, ShelfId } from '#lib/library/model.js';
	import type { GameRecord } from '#lib/library/records.js';
	import type { GameType } from '#lib/types.js';
	import { withParams } from '#lib/url-config.js';

	let {
		profile,
		deck,
		missions,
		catalog,
		libRecords,
		playHref,
		onreview,
		ondrill
	}: {
		profile: SkillProfile;
		deck: DrillDeck;
		missions: readonly Mission[];
		catalog: readonly BookEntry[];
		libRecords: readonly GameRecord[];
		playHref: (game: GameType, level: number) => string;
		onreview: (gameId: string, ply?: number) => void;
		ondrill: (cards: readonly DrillCard[], title: string) => void;
	} = $props();

	const gameName = $derived(t(gameInfo(profile.gameType).name));
	const hasLibrary = $derived(profile.gameType === 'chess' || profile.gameType === 'xiangqi');

	const PHASE_ORDER: readonly GamePhase[] = ['opening', 'middle', 'endgame'];

	function phaseTitle(phase: GamePhase): string {
		return t(('skills.phase.' + phase) as MessageKey);
	}

	function phaseTone(acc: number | null): 'good' | 'mid' | 'low' | 'none' {
		if (acc === null) return 'none';
		if (acc >= 80) return 'good';
		if (acc >= 65) return 'mid';
		return 'low';
	}

	const phaseCards = $derived(
		PHASE_ORDER.map((key) => {
			const stats = profile.phases[key];
			return { key, stats, tone: phaseTone(stats.accuracy) };
		})
	);

	const weaknessCards = $derived(
		profile.weaknesses.map((item) => ({
			item,
			first: item.examples[0] ?? null,
			drills: drillsForWeakness(deck, item.key),
			bookRec: hasLibrary
				? recommendBookForWeakness(item, profile.gameType, catalog, libRecords)
				: null
		}))
	);

	function sideName(gameType: GameType, side: 'w' | 'b'): string {
		if (gameType === 'xiangqi') {
			return t(side === 'w' ? 'skills.side.red' : 'skills.side.black');
		}
		if (gameType === 'othello' || gameType === 'go' || gameType === 'gomoku') {
			return t(side === 'w' ? 'skills.side.black' : 'skills.side.white');
		}
		return t(side === 'w' ? 'skills.side.white' : 'skills.side.black');
	}

	function strengthTitle(s: StrengthItem): string {
		if (s.kind === 'phase' && s.phase) return phaseTitle(s.phase);
		if (s.kind === 'opening' && s.opening && s.side) {
			return t('skills.openingAs', {
				name: openingLabel(s.opening, i18n.locale),
				side: sideName(profile.gameType, s.side)
			});
		}
		if (s.kind === 'conversion') return t('skills.axis.conversion');
		return t('skills.axis.consistency');
	}

	function strengthSubtitle(s: StrengthItem): string {
		if (s.kind === 'phase' || s.kind === 'consistency') {
			return t('skills.inMoves', { count: s.moves ?? 0 });
		}
		if (s.kind === 'opening') {
			return t('skills.wdlSummary', {
				wins: s.wins ?? 0,
				draws: s.draws ?? 0,
				losses: s.losses ?? 0
			});
		}
		return t('skills.convertedDetail', { wins: s.wins ?? 0, total: s.games ?? 0 });
	}

	function strengthBadge(s: StrengthItem): string {
		if (s.kind === 'opening') return t('skills.scorePct', { value: s.score });
		if (s.kind === 'conversion') return `${s.score}%`;
		return t('skills.accuracyPct', { value: s.score });
	}

	function weaknessTitle(w: Pick<WeaknessItem, 'key'>): string {
		return t(('skills.weak.' + w.key) as MessageKey);
	}

	function shelfName(shelf: ShelfId): string {
		return t(('library.shelf.' + shelf) as MessageKey);
	}

	function libraryHref(opts: { shelf?: ShelfId; bookId?: string }): string {
		// eslint-disable-next-line svelte/prefer-svelte-reactivity -- local URL copy
		const q = new URLSearchParams(page.url.searchParams.toString());
		q.delete('replay');
		q.set('game', profile.gameType);
		if (opts.bookId) {
			q.set('book', opts.bookId);
			q.delete('shelf');
		} else if (opts.shelf) {
			q.set('shelf', opts.shelf);
			q.delete('book');
		}
		return withParams(resolve('/library'), q);
	}

	function startTodayDrills() {
		const list = deck.today.length ? deck.today : deck.cards.slice(0, 7);
		if (!list.length) return;
		ondrill(list, `${t('skills.kpi.reviewToday')} · ${gameName}`);
	}

	function levelName(level: number): string {
		return tDynamic('level.' + level + '.name');
	}
</script>

{#if profile.supported && profile.totalGames > 0}
	<section class="skills" data-testid="skill-summary" data-game={profile.gameType}>
		<header class="skills-head">
			<div class="skills-title">
				<h2>{t('skills.title')}</h2>
				<span class="game-pill">
					<Icon name={gameInfo(profile.gameType).icon} size={14} />
					<span>{gameName}</span>
				</span>
			</div>
			{#if profile.analyzedGames < 3}
				<p class="sample-hint">{t('skills.moreGamesHint')}</p>
			{/if}
		</header>

		<!-- Row 1: 4 KPI cards -->
		<div class="kpi-grid">
			<div class="card kpi" data-testid="skill-kpi-analyzed">
				<div class="kpi-top">
					<span class="kpi-label">{t('skills.kpi.analyzed')}</span>
					<span class="kpi-ico tone-blue"><Icon name="chart" size={16} /></span>
				</div>
				<div class="kpi-val">
					<strong>{profile.analyzedGames}</strong>
					<span class="kpi-denom">/ {t('skills.gamesUnit', { count: profile.totalGames })}</span>
				</div>
				<p class="kpi-sub">
					{t('skills.kpi.errorsSub', { blunders: profile.blunders, mistakes: profile.mistakes })}
				</p>
			</div>

			<div class="card kpi" data-testid="skill-kpi-accuracy">
				<div class="kpi-top">
					<span class="kpi-label">{t('skills.kpi.avgAccuracy')}</span>
					<span class="kpi-ico tone-amber"><Icon name="target" size={16} /></span>
				</div>
				<div class="kpi-val accent">
					<strong>{profile.avgAccuracy === null ? '–' : profile.avgAccuracy + '%'}</strong>
				</div>
				<p class="kpi-sub">{t('skills.kpi.bestSub', { count: profile.bestMoves })}</p>
			</div>

			<div class="card kpi" data-testid="skill-kpi-conversion">
				<div class="kpi-top">
					<span class="kpi-label">{t('skills.kpi.conversion')}</span>
					<span class="kpi-ico tone-green"><Icon name="trophy" size={16} /></span>
				</div>
				<div class="kpi-val">
					<strong>{profile.conversionRate === null ? '–' : profile.conversionRate + '%'}</strong>
				</div>
				<p class="kpi-sub">
					{#if profile.winningGames > 0}
						{t('skills.convertedDetail', {
							wins: profile.convertedWins,
							total: profile.winningGames
						})}
					{:else}
						{t('skills.kpi.noBigLead')}
					{/if}
				</p>
			</div>

			<div class="card kpi" data-testid="skill-kpi-review">
				<div class="kpi-top">
					<span class="kpi-label">{t('skills.kpi.reviewToday')}</span>
					<span class="kpi-ico tone-purple"><Icon name="sparkles" size={16} /></span>
				</div>
				<div class="kpi-val">
					<strong>{deck.today.length}</strong>
					<span class="kpi-denom">{t('skills.drillsUnit')}</span>
				</div>
				<div class="kpi-foot">
					<p class="kpi-sub">
						{#if deck.totalCount > 0}
							{t('skills.kpi.masteredSub', {
								mastered: deck.masteredCount,
								total: deck.totalCount
							})}
						{:else}
							{t('skills.kpi.noDrills')}
						{/if}
					</p>
					{#if deck.totalCount > 0}
						<button
							type="button"
							class="mini-action primary"
							data-testid="skill-start-drill"
							onclick={startTodayDrills}
						>
							{deck.today.length > 0 ? t('skills.practiceNow') : t('skills.practiceAgain')}
						</button>
					{/if}
				</div>
			</div>
		</div>

		<!-- Row 2: Radar + Phases on left, Strengths + Weaknesses on right -->
		<div class="skills-grid">
			<div class="skills-col">
				<div class="card panel">
					<div class="panel-head">
						<h3>{t('skills.radarTitle')}</h3>
					</div>
					<SkillRadar axes={profile.axes} />
				</div>

				<div class="card panel" data-testid="skill-phases">
					<div class="panel-head">
						<h3>{t('skills.phasesTitle')}</h3>
					</div>
					<div class="phase-grid">
						{#each phaseCards as { key, stats: p, tone } (key)}
							<div class="phase-tile" data-phase={key}>
								<div class="phase-top">
									<span class="phase-name">{phaseTitle(key)}</span>
									<strong class={['phase-pct', tone]}>
										{p.accuracy === null ? '–' : p.accuracy + '%'}
									</strong>
								</div>
								<div class="phase-bar" aria-hidden="true">
									<span class={['phase-fill', tone]} style:width={(p.accuracy ?? 0) + '%'}></span>
								</div>
								<p class="phase-sub">
									{#if p.moves > 0}
										{t('skills.kpi.errorsSub', { blunders: p.blunders, mistakes: p.mistakes })}
									{:else}
										{t('skills.phaseNoMoves')}
									{/if}
								</p>
							</div>
						{/each}
					</div>
				</div>
			</div>

			<div class="skills-col">
				<div class="card panel" data-testid="skill-strengths">
					<div class="panel-head">
						<span class="badge-ico ok"><Icon name="shield" size={16} /></span>
						<h3>{t('skills.strengthsTitle')}</h3>
					</div>
					{#if profile.strengths.length === 0}
						<p class="muted empty-note">{t('skills.strengthsEmpty')}</p>
					{:else}
						<ol class="rank-list">
							{#each profile.strengths as s, i (s.id)}
								<li class="rank-item ok">
									<span class="rank-num ok">{i + 1}</span>
									<div class="rank-text">
										<strong>{strengthTitle(s)}</strong>
										<span>{strengthSubtitle(s)}</span>
									</div>
									<span class="rank-pill ok">{strengthBadge(s)}</span>
								</li>
							{/each}
						</ol>
					{/if}
				</div>

				<div class="card panel" data-testid="skill-weaknesses">
					<div class="panel-head">
						<span class="badge-ico warn"><Icon name="flame" size={16} /></span>
						<h3>{t('skills.weaknessesTitle')}</h3>
					</div>
					{#if profile.weaknesses.length === 0}
						<p class="muted empty-note">{t('skills.weaknessesEmpty')}</p>
					{:else}
						<ol class="rank-list">
							{#each weaknessCards as { item: w, first, drills, bookRec }, i (w.key)}
								<li class="rank-item warn" data-weakness={w.key}>
									<span class="rank-num warn">{i + 1}</span>
									<div class="rank-text">
										<strong>{weaknessTitle(w)}</strong>
										<span>{t('skills.avgWinDrop', { value: w.avgWinDrop })}</span>
										<div class="weak-actions">
											{#if drills.length > 0}
												<button
													type="button"
													class="mini-action primary"
													data-testid={'weak-drill-' + w.key}
													onclick={() => ondrill(drills, weaknessTitle(w))}
												>
													<Icon name="sparkles" size={12} />
													<span>{t('skills.practiceWeakness')}</span>
												</button>
											{/if}
											{#if first}
												<button
													type="button"
													class="mini-action"
													data-testid={'weak-review-' + w.key}
													onclick={() => onreview(first.gameId, first.ply)}
												>
													{t('skills.reviewMistake')}
												</button>
											{/if}
											{#if hasLibrary}
												<!-- eslint-disable svelte/no-navigation-without-resolve -->
												<a
													class="mini-link"
													href={bookRec
														? libraryHref({ bookId: bookRec.book.id })
														: libraryHref({ shelf: w.shelf })}
												>
													<Icon name="book" size={12} />
													<span>{bookRec ? bookRec.book.title : t('skills.studyLibrary')}</span>
												</a>
												<!-- eslint-enable svelte/no-navigation-without-resolve -->
											{/if}
										</div>
									</div>
									<span class="rank-pill warn">{t('skills.times', { count: w.count })}</span>
								</li>
							{/each}
						</ol>
					{/if}
				</div>
			</div>
		</div>

		<!-- Row 3: Personalized Daily Missions -->
		{#if missions.length > 0}
			<div class="card panel" data-testid="daily-missions">
				<div class="panel-head">
					<span class="badge-ico mission"><Icon name="star-filled" size={15} /></span>
					<h3>{t('missions.title')}</h3>
				</div>
				<div class="mission-grid">
					{#each missions as m (m.id)}
						<div class={['mission-tile', { done: m.done }]} data-mission={m.kind}>
							{#if m.kind === 'drill'}
								<div class="mission-body">
									<strong>
										{m.done
											? t('missions.drillDone')
											: t('missions.drillTitle', { count: m.drillCount ?? 0 })}
									</strong>
									<p>
										{m.weaknessKey
											? t('missions.focusTopic', {
													topic: weaknessTitle({ key: m.weaknessKey })
												})
											: t('missions.drillSub')}
									</p>
								</div>
								<button
									type="button"
									class={['mini-action', { primary: !m.done }]}
									data-testid="mission-drill-go"
									onclick={startTodayDrills}
								>
									{m.done ? t('skills.practiceAgain') : t('skills.practiceNow')}
								</button>
							{:else if m.kind === 'library'}
								<div class="mission-body">
									<strong>
										{#if m.book}
											{m.book.kind === 'puzzle'
												? t('missions.puzzleBook', { title: m.book.title })
												: t('missions.studyBook', { title: m.book.title })}
										{:else}
											{t('missions.studyShelf', { shelf: shelfName(m.shelf ?? 'opening') })}
										{/if}
									</strong>
									<p>
										{m.weaknessKey
											? t('missions.libraryForWeak', {
													topic: weaknessTitle({ key: m.weaknessKey })
												})
											: t('missions.librarySub')}
									</p>
								</div>
								<!-- eslint-disable svelte/no-navigation-without-resolve -->
								<a
									class="mini-link primary"
									data-testid="mission-library-go"
									href={m.book
										? libraryHref({ bookId: m.book.id })
										: libraryHref({ shelf: m.shelf ?? 'opening' })}
								>
									<Icon name="book" size={13} />
									<span>
										{m.book?.kind === 'puzzle' ? t('missions.solveNow') : t('missions.openLibrary')}
									</span>
								</a>
								<!-- eslint-enable svelte/no-navigation-without-resolve -->
							{:else}
								<div class="mission-body">
									<strong>
										{t('missions.playTitle', { name: levelName(m.level ?? 1) })}
									</strong>
									<p>
										{m.weaknessKey
											? t('missions.playFocus', {
													topic: weaknessTitle({ key: m.weaknessKey })
												})
											: t('missions.playSub')}
									</p>
								</div>
								<!-- eslint-disable svelte/no-navigation-without-resolve -->
								<a
									class="mini-link"
									data-testid="mission-play-go"
									href={playHref(profile.gameType, m.level ?? 1)}
								>
									<Icon name="play" size={12} />
									<span>{t('progress.play')}</span>
								</a>
								<!-- eslint-enable svelte/no-navigation-without-resolve -->
							{/if}
						</div>
					{/each}
				</div>
			</div>
		{/if}
	</section>
{/if}

<style>
	.skills {
		display: flex;
		flex-direction: column;
		gap: 12px;
		container-type: inline-size;
	}
	.skills-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 6px 12px;
	}
	.skills-title {
		display: flex;
		align-items: center;
		gap: 8px;
		min-width: 0;
	}
	.skills-title h2 {
		margin: 0;
		font-size: 18px;
		font-weight: 900;
	}
	.game-pill {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		padding: 3px 9px;
		border-radius: 999px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-size: 12px;
		font-weight: 800;
	}
	.sample-hint {
		margin: 0;
		font-size: 12.5px;
		font-weight: 700;
		color: var(--muted);
	}

	.kpi-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}
	@container (min-width: 720px) {
		.kpi-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
		}
	}
	.kpi {
		padding: 12px 14px;
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.kpi-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
	}
	.kpi-label {
		font-size: 12.5px;
		font-weight: 800;
		color: var(--muted);
	}
	.kpi-ico {
		width: 26px;
		height: 26px;
		border-radius: 6px;
		display: inline-grid;
		place-items: center;
		flex-shrink: 0;
	}
	.kpi-ico.tone-blue {
		color: #1d4ed8;
		background: rgba(29, 78, 216, 0.1);
	}
	.kpi-ico.tone-amber {
		color: #b45309;
		background: rgba(217, 119, 6, 0.12);
	}
	.kpi-ico.tone-green {
		color: #15803d;
		background: rgba(21, 128, 61, 0.12);
	}
	.kpi-ico.tone-purple {
		color: #6d28d9;
		background: rgba(109, 40, 217, 0.12);
	}
	:global(html[data-resolved-mode='dark']) .kpi-ico.tone-blue {
		color: #93c5fd;
		background: rgba(147, 197, 253, 0.14);
	}
	:global(html[data-resolved-mode='dark']) .kpi-ico.tone-amber {
		color: #fbbf24;
		background: rgba(251, 191, 36, 0.14);
	}
	:global(html[data-resolved-mode='dark']) .kpi-ico.tone-green {
		color: #86efac;
		background: rgba(134, 239, 172, 0.14);
	}
	:global(html[data-resolved-mode='dark']) .kpi-ico.tone-purple {
		color: #d8b4fe;
		background: rgba(216, 180, 254, 0.14);
	}

	.kpi-val {
		display: flex;
		align-items: baseline;
		flex-wrap: wrap;
		gap: 4px;
		line-height: 1.15;
		font-variant-numeric: tabular-nums;
	}
	.kpi-val strong {
		font-size: 24px;
		font-weight: 900;
	}
	.kpi-val.accent strong {
		color: #b45309;
	}
	:global(html[data-resolved-mode='dark']) .kpi-val.accent strong {
		color: #fbbf24;
	}
	.kpi-denom {
		font-size: 13px;
		font-weight: 700;
		color: var(--muted);
	}
	.kpi-sub {
		margin: 0;
		font-size: 12px;
		font-weight: 600;
		line-height: 1.35;
		color: var(--muted);
	}
	.kpi-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		margin-top: auto;
	}

	.skills-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 12px;
		align-items: start;
	}
	@container (min-width: 740px) {
		.skills-grid {
			grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
		}
	}
	.skills-col {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	.panel {
		padding: 14px;
		min-width: 0;
	}
	.panel-head {
		display: flex;
		align-items: center;
		gap: 8px;
		margin-bottom: 10px;
	}
	.panel-head h3 {
		margin: 0;
		font-size: 15px;
		font-weight: 800;
	}
	.badge-ico {
		width: 26px;
		height: 26px;
		border-radius: 6px;
		display: inline-grid;
		place-items: center;
		flex-shrink: 0;
	}
	.badge-ico.ok {
		color: #15803d;
		background: rgba(21, 128, 61, 0.12);
	}
	.badge-ico.warn {
		color: #b91c1c;
		background: rgba(220, 38, 38, 0.12);
	}
	.badge-ico.mission {
		color: #b45309;
		background: rgba(217, 119, 6, 0.14);
	}
	:global(html[data-resolved-mode='dark']) .badge-ico.ok {
		color: #86efac;
		background: rgba(134, 239, 172, 0.14);
	}
	:global(html[data-resolved-mode='dark']) .badge-ico.warn {
		color: #fca5a5;
		background: rgba(248, 113, 113, 0.14);
	}
	:global(html[data-resolved-mode='dark']) .badge-ico.mission {
		color: #fbbf24;
		background: rgba(251, 191, 36, 0.16);
	}

	.phase-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 8px;
	}
	@container (min-width: 480px) {
		.phase-grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.phase-tile {
		padding: 10px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
	.phase-top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 6px;
	}
	.phase-name {
		font-size: 13px;
		font-weight: 800;
	}
	.phase-pct {
		font-size: 13.5px;
		font-weight: 900;
		font-variant-numeric: tabular-nums;
	}
	.phase-pct.good {
		color: #15803d;
	}
	.phase-pct.mid {
		color: #b45309;
	}
	.phase-pct.low {
		color: #b91c1c;
	}
	:global(html[data-resolved-mode='dark']) .phase-pct.good {
		color: #4ade80;
	}
	:global(html[data-resolved-mode='dark']) .phase-pct.mid {
		color: #fbbf24;
	}
	:global(html[data-resolved-mode='dark']) .phase-pct.low {
		color: #f87171;
	}
	.phase-bar {
		height: 7px;
		border-radius: 999px;
		background: var(--border);
		overflow: hidden;
	}
	.phase-fill {
		display: block;
		height: 100%;
		border-radius: 999px;
		background: var(--muted);
	}
	.phase-fill.good {
		background: #16a34a;
	}
	.phase-fill.mid {
		background: #d97706;
	}
	.phase-fill.low {
		background: #dc2626;
	}
	:global(html[data-resolved-mode='dark']) .phase-fill.good {
		background: #4ade80;
	}
	:global(html[data-resolved-mode='dark']) .phase-fill.mid {
		background: #fbbf24;
	}
	:global(html[data-resolved-mode='dark']) .phase-fill.low {
		background: #f87171;
	}
	.phase-sub {
		margin: 0;
		font-size: 11.5px;
		font-weight: 600;
		line-height: 1.35;
		color: var(--muted);
	}

	.rank-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.rank-item {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 10px 12px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	.rank-num {
		width: 22px;
		height: 22px;
		border-radius: 6px;
		display: inline-grid;
		place-items: center;
		font-size: 12px;
		font-weight: 900;
		flex-shrink: 0;
		margin-top: 1px;
	}
	.rank-num.ok {
		background: rgba(21, 128, 61, 0.14);
		color: #14532d;
	}
	.rank-num.warn {
		background: rgba(220, 38, 38, 0.14);
		color: #7f1d1d;
	}
	:global(html[data-resolved-mode='dark']) .rank-num.ok {
		background: rgba(74, 222, 128, 0.16);
		color: #86efac;
	}
	:global(html[data-resolved-mode='dark']) .rank-num.warn {
		background: rgba(248, 113, 113, 0.16);
		color: #fca5a5;
	}
	.rank-text {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.rank-text strong {
		font-size: 13.5px;
		font-weight: 800;
		line-height: 1.3;
	}
	.rank-text > span {
		font-size: 12px;
		font-weight: 600;
		color: var(--muted);
		line-height: 1.35;
	}
	.rank-pill {
		padding: 3px 8px;
		border-radius: 6px;
		font-size: 12px;
		font-weight: 800;
		white-space: nowrap;
		flex-shrink: 0;
		font-variant-numeric: tabular-nums;
	}
	.rank-pill.ok {
		background: rgba(21, 128, 61, 0.14);
		color: #14532d;
	}
	.rank-pill.warn {
		background: rgba(220, 38, 38, 0.14);
		color: #7f1d1d;
	}
	:global(html[data-resolved-mode='dark']) .rank-pill.ok {
		background: rgba(74, 222, 128, 0.16);
		color: #86efac;
	}
	:global(html[data-resolved-mode='dark']) .rank-pill.warn {
		background: rgba(248, 113, 113, 0.16);
		color: #fca5a5;
	}

	.weak-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: 6px;
	}
	.mini-action,
	.mini-link {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 4px 8px;
		border-radius: 6px;
		border: 1px solid var(--border-strong);
		background: var(--card-surface, var(--surface));
		color: var(--text);
		font-size: 11.5px;
		font-weight: 800;
		text-decoration: none;
		cursor: pointer;
	}
	.mini-action.primary,
	.mini-link.primary {
		background: #6d28d9;
		border-color: #6d28d9;
		color: #ffffff;
	}
	.mini-action:hover,
	.mini-link:hover {
		background: var(--surface-hover);
	}
	.mini-action.primary:hover,
	.mini-link.primary:hover {
		background: #5b21b6;
	}

	.mission-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 8px;
	}
	@container (min-width: 680px) {
		.mission-grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	.mission-tile {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
		padding: 12px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
	}
	.mission-tile.done {
		border-color: rgba(21, 128, 61, 0.35);
	}
	.mission-body {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.mission-body strong {
		font-size: 13.5px;
		font-weight: 800;
		line-height: 1.3;
	}
	.mission-body p {
		margin: 0;
		font-size: 12px;
		font-weight: 600;
		color: var(--muted);
		line-height: 1.35;
	}
	.empty-note {
		margin: 0;
		font-size: 13px;
		line-height: 1.45;
	}
</style>
