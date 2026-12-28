<script lang="ts">
	import { resolve } from '$app/paths';
	import { liveQuery } from 'dexie';
	import { db } from '#lib/db.js';
	import { app } from '#lib/app.svelte.js';
	import type { Game } from '#lib/types.js';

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

	const played = $derived(games.length);
	const wins = $derived(games.filter((g) => g.result === 'win').length);
	const draws = $derived(games.filter((g) => g.result === 'draw').length);
	const losses = $derived(games.filter((g) => g.result === 'loss').length);
	const scored = $derived(games.filter((g) => typeof g.accuracy === 'number'));
	const avgAccuracy = $derived(
		scored.length
			? Math.round(scored.reduce((sum, g) => sum + (g.accuracy ?? 0), 0) / scored.length)
			: null
	);
</script>

<svelte:head><title>Progress · Kid Chess</title></svelte:head>

<h1>📈 Progress</h1>

<div class="page-grid">
	{#if !app.active}
		<section class="card">
			<p>Create a player profile to start tracking progress.</p>
			<a class="btn btn-primary" href={resolve('/profiles')} style="margin-top: 12px">
				Go to Profiles
			</a>
		</section>
	{:else}
		<section class="card">
			<h2>{app.active.avatar} {app.active.name}'s training</h2>
			<div class="stats" data-testid="progress-stats">
				<div class="stat">
					<div class="value">{played}</div>
					<div>Games</div>
				</div>
				<div class="stat">
					<div class="value">{wins}</div>
					<div>Wins</div>
				</div>
				<div class="stat">
					<div class="value">{draws}</div>
					<div>Draws</div>
				</div>
				<div class="stat">
					<div class="value">{losses}</div>
					<div>Losses</div>
				</div>
				<div class="stat">
					<div class="value">{avgAccuracy === null ? '–' : avgAccuracy + '%'}</div>
					<div>Accuracy</div>
				</div>
			</div>
			{#if played === 0}
				<p class="notice">No games yet. Play a game and your stats will show up here! 🌟</p>
			{/if}
		</section>
		<section class="card">
			<h2>Coming soon</h2>
			<p class="muted">
				Accuracy trends, blunder & brilliant badges and the eval graph land later.
			</p>
		</section>
	{/if}
</div>
