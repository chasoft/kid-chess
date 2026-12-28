<script lang="ts">
	import { app } from '#lib/app.svelte.js';
	import { pwa } from '#lib/pwa.svelte.js';
	import { THEMES } from '#lib/themes.js';

	const sound = $derived(app.active?.soundEnabled ?? true);
</script>

<svelte:head><title>Settings · Kid Chess</title></svelte:head>

<h1>⚙️ Settings</h1>

<div class="page-grid">
	<section class="card">
		<h2>🎨 Themes</h2>
		{#if app.active}<p class="muted" style="margin-bottom: 10px">
				Saved for {app.active.name}.
			</p>{/if}
		<div class="theme-grid">
			{#each THEMES as theme (theme.id)}
				<button
					type="button"
					class="theme-card"
					aria-pressed={app.theme === theme.id}
					data-testid="theme-{theme.id}"
					onclick={() => app.setTheme(theme.id)}
				>
					<span class="swatches" aria-hidden="true">
						{#each theme.swatches as color (color)}
							<span style="background: {color}"></span>
						{/each}
					</span>
					<span>{theme.emoji} {theme.name} {app.theme === theme.id ? '✓' : ''}</span>
				</button>
			{/each}
		</div>
	</section>

	<section class="card">
		<h2>🔊 Sound</h2>
		{#if app.active}
			<button
				type="button"
				class={['btn', { 'btn-primary': sound }]}
				aria-pressed={sound}
				data-testid="sound-toggle"
				onclick={() => app.setSound(!sound)}
			>
				{sound ? '🔊 Sound on' : '🔇 Sound off'}
			</button>
		{:else}
			<p class="muted">Create a player profile to save sound settings.</p>
		{/if}
	</section>

	<section class="card" data-testid="install-card">
		<h2>📲 Install & offline</h2>
		<p>
			{#if pwa.offlineReady}
				✅ Ready to play offline.
			{:else}
				⏳ Getting ready for offline play…
			{/if}
			· {pwa.online ? '🌐 Online' : '📴 Offline'}
		</p>
		<div style="margin-top: 12px">
			{#if pwa.standalone || pwa.installed}
				<p class="notice">✅ Kid Chess is installed on this device.</p>
			{:else if pwa.canInstall}
				<button
					type="button"
					class="btn btn-primary"
					data-testid="install-button"
					onclick={() => pwa.install()}
				>
					📲 Install Kid Chess
				</button>
			{:else if pwa.isIOS}
				<p class="notice" data-testid="ios-install-tip">
					On iPad or iPhone: tap <strong>Share</strong> then
					<strong>Add to Home Screen</strong>.
				</p>
			{:else}
				<p class="muted">
					To install, use your browser's menu and choose <strong>Install app</strong> or
					<strong>Add to Home Screen</strong>.
				</p>
			{/if}
		</div>
	</section>
</div>
