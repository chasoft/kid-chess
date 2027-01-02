<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { app } from '#lib/app.svelte.js';
	import { gameInfo } from '#lib/game/catalog.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { GUEST_AVATAR, type Profile } from '#lib/types.js';

	let { onpick, onguest }: { onpick: (profile: Profile) => void; onguest: () => void } = $props();
</script>

<ul class="players">
	{#each app.profiles as p (p.id)}
		<li>
			<button
				type="button"
				class="player"
				data-testid="switch-to-{p.name}"
				aria-current={p.id === app.activeId ? 'true' : undefined}
				onclick={() => onpick(p)}
			>
				<span class="player-avatar" aria-hidden="true">{p.avatar}</span>
				<span class="player-copy">
					<strong>{p.name}</strong>
					<span>{t('profiles.prefers', { game: t(gameInfo(p.preferredGame).name) })}</span>
				</span>
				{#if p.pinHash}<Icon name="lock" size={16} />{/if}
				{#if p.id === app.activeId}<Icon name="check" size={18} strokeWidth={2.8} />{/if}
			</button>
		</li>
	{/each}
	<li>
		<button
			type="button"
			class="player guest"
			data-testid="switch-to-guest"
			aria-current={app.guest ? 'true' : undefined}
			onclick={onguest}
		>
			<span class="player-avatar" aria-hidden="true">{GUEST_AVATAR}</span>
			<span class="player-copy">
				<strong>{t('switcher.guest')}</strong>
				<span>{t('switcher.guestHint')}</span>
			</span>
			{#if app.guest}<Icon name="check" size={18} strokeWidth={2.8} />{/if}
		</button>
	</li>
</ul>

<style>
	.players {
		display: flex;
		flex-direction: column;
		gap: 6px;
		width: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.player {
		display: flex;
		align-items: center;
		gap: 10px;
		width: 100%;
		padding: 8px 10px;
		border-radius: 10px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.player:hover {
		background: var(--surface-hover);
	}
	.player[aria-current='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	/* Nothing is saved for a guest, so the row is tinted apart from the profiles. */
	.player.guest {
		background: color-mix(in srgb, #f59e0b 18%, var(--surface));
	}
	.player.guest:hover {
		background: color-mix(in srgb, #f59e0b 28%, var(--surface));
	}
	.player-avatar {
		width: 40px;
		height: 40px;
		flex-shrink: 0;
		display: grid;
		place-items: center;
		font-size: 26px;
		line-height: 1;
	}
	.player-copy {
		display: flex;
		flex-direction: column;
		flex: 1;
		min-width: 0;
	}
	.player-copy strong,
	.player-copy span {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.player-copy span {
		font-size: 12px;
		font-weight: 600;
		color: var(--muted);
	}
</style>
