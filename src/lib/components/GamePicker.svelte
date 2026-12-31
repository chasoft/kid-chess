<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import GameArt from '#lib/components/GameArt.svelte';
	import { GAMES, gameInfo } from '#lib/game/catalog.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';

	let {
		game,
		onpick,
		testid,
		variant = 'header',
		allowAll = false
	}: {
		game: GameType | 'all';
		onpick: (game: GameType | 'all') => void;
		testid: string;
		variant?: 'header' | 'panel';
		allowAll?: boolean;
	} = $props();

	type Choice = GameType | 'all';
	const label = (choice: Choice) =>
		choice === 'all' ? t('progress.all') : t(gameInfo(choice).name);

	let open = $state(false);
	let sheet = $state(false);
	let root: HTMLDivElement | undefined = $state();
	let trigger: HTMLButtonElement | undefined = $state();
	let pos = $state({ top: 0, right: 0 });

	function place() {
		if (!trigger) return;
		const r = trigger.getBoundingClientRect();
		const vw = window.innerWidth;
		const width = Math.min(440, vw - 16);
		// Align to the trigger's right edge, but keep the menu inside the viewport.
		const right = Math.max(8, Math.min(vw - r.right, vw - width - 8));
		pos = { top: Math.round(r.bottom + 8), right: Math.round(right) };
		sheet = window.innerWidth < 600;
	}

	function toggle() {
		if (!open) place();
		open = !open;
	}

	function close(refocus = false) {
		if (!open) return;
		open = false;
		if (refocus) trigger?.focus();
	}

	function pick(next: Choice) {
		close();
		if (next !== game) onpick(next);
	}

	$effect(() => {
		if (!open) return;
		const onDown = (e: PointerEvent) => {
			if (root && !root.contains(e.target as Node)) close();
		};
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') {
				e.stopPropagation();
				close(true);
			}
		};
		const onMove = () => place();
		window.addEventListener('pointerdown', onDown, true);
		window.addEventListener('keydown', onKey, true);
		window.addEventListener('resize', onMove);
		return () => {
			window.removeEventListener('pointerdown', onDown, true);
			window.removeEventListener('keydown', onKey, true);
			window.removeEventListener('resize', onMove);
		};
	});
</script>

<div class={['picker', variant]} bind:this={root}>
	<button
		type="button"
		class="trigger"
		bind:this={trigger}
		data-testid={testid}
		data-game={game}
		aria-haspopup="dialog"
		aria-expanded={open}
		aria-label={t('game.choose') + ': ' + label(game)}
		onclick={toggle}
	>
		{#if game === 'all'}
			<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
				<rect x="3" y="3" width="8" height="8" rx="1.5" fill="currentColor" />
				<rect x="13" y="3" width="8" height="8" rx="1.5" fill="currentColor" />
				<rect x="3" y="13" width="8" height="8" rx="1.5" fill="currentColor" />
				<rect x="13" y="13" width="8" height="8" rx="1.5" fill="currentColor" />
			</svg>
		{:else}
			<Icon name={gameInfo(game).icon} size={16} />
		{/if}
		<span class="game-toggle-label">{label(game)}</span>
		<span class={['chev', { open }]}><Icon name="chevron-down" size={14} /></span>
	</button>

	{#if open}
		{#if sheet}<button
				type="button"
				class="backdrop"
				aria-label={t('picker.close')}
				onclick={() => close()}
			></button>{/if}
		<div
			class={['menu', { sheet }]}
			role="dialog"
			aria-label={t('game.choose')}
			data-testid="game-picker"
			style:top={sheet ? undefined : pos.top + 'px'}
			style:right={sheet ? undefined : pos.right + 'px'}
		>
			<div class="menu-head">
				<strong>{t('game.choose')}</strong>
				<button
					type="button"
					class="menu-close"
					aria-label={t('picker.close')}
					onclick={() => close(true)}
				>
					<Icon name="close" size={16} />
				</button>
			</div>
			<div class="tiles">
				{#if allowAll}
					<button
						type="button"
						class={['tile', { current: game === 'all' }]}
						style:--i={0}
						aria-pressed={game === 'all'}
						data-testid="game-all"
						onclick={() => pick('all')}
					>
						<span class="tile-art all-art">
							{#each GAMES as g (g.type)}
								<span class="all-icon"><Icon name={g.type} size={28} /></span>
							{/each}
						</span>
						<span class="tile-name">{t('progress.all')}</span>
					</button>
				{/if}
				{#each GAMES as g, i (g.type)}
					<button
						type="button"
						class={['tile', { current: g.type === game }]}
						style:--i={allowAll ? i + 1 : i}
						aria-pressed={g.type === game}
						data-testid={'game-' + g.type}
						onclick={() => pick(g.type)}
					>
						<span class="tile-art"><GameArt game={g.type} /></span>
						<span class="tile-name">{t(g.name)}</span>
						<span class="tile-tag">{t(g.tagline)}</span>
						{#if g.isNew}<span class="badge">{t('picker.new')}</span>{/if}
					</button>
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	.picker {
		position: relative;
		display: inline-flex;
		min-width: 0;
	}
	.picker.panel {
		display: flex;
		width: 100%;
	}
	.trigger {
		height: var(--btn-height);
		padding: 0 8px 0 10px;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font: inherit;
		font-size: 13px;
		font-weight: 700;
		white-space: nowrap;
		cursor: pointer;
	}
	.panel .trigger {
		width: 100%;
		justify-content: flex-start;
		font-size: 14px;
	}
	.panel .trigger .chev {
		margin-left: auto;
	}
	.trigger:hover {
		background: var(--surface-hover);
	}
	.trigger[aria-expanded='true'] {
		border-color: var(--accent);
	}
	.chev {
		display: inline-flex;
		transition: transform 0.15s ease;
	}
	.chev.open {
		transform: rotate(180deg);
	}
	@media (max-width: 720px) {
		.trigger {
			height: var(--btn-height-touch);
		}
	}

	.menu {
		position: fixed;
		z-index: 80;
		width: min(440px, calc(100vw - 16px));
		max-height: calc(100dvh - 80px);
		display: flex;
		flex-direction: column;
		padding: 10px;
		border-radius: 10px;
		border: 1px solid var(--border-strong);
		background: var(--surface);
		box-shadow: var(--shadow-lg);
		animation: pop 0.14s ease-out;
	}
	.menu-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 2px 2px 8px 6px;
		font-size: 15px;
	}
	.menu-close {
		width: 32px;
		height: 32px;
		min-height: 0;
		display: grid;
		place-items: center;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		cursor: pointer;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 8px;
		overflow-y: auto;
		min-height: 0;
		padding: 2px;
	}
	@media (min-width: 600px) and (min-height: 700px) {
		.menu:has(.tile:nth-child(7)) .tiles {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
		.menu:has(.tile:nth-child(7)) {
			width: min(560px, calc(100vw - 16px));
		}
	}
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: stretch;
		gap: 2px;
		padding: 6px;
		min-height: 0;
		border-radius: 8px;
		border: 2px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		text-align: left;
		font: inherit;
		cursor: pointer;
		animation: tile-in 0.22s ease-out both;
		animation-delay: calc(var(--i) * 35ms);
		transition:
			transform 0.1s ease,
			border-color 0.12s ease;
	}
	.tile:hover {
		border-color: var(--border-strong);
	}
	.tile.current {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
	.tile:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 1px;
	}
	.tile-art.all-art {
		grid-template-rows: 1fr 1fr;
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 4px;
		padding: 8px;
		box-sizing: border-box;
		background: var(--accent-soft);
		color: var(--accent);
	}
	.all-icon {
		display: grid;
		place-items: center;
		min-height: 0;
		border-radius: 6px;
		background: var(--surface);
	}
	.tile-art {
		position: relative;
		display: block;
		aspect-ratio: 4 / 3;
		border-radius: 6px;
		overflow: hidden;
	}
	.tile-name {
		margin-top: 4px;
		font-size: 14px;
		font-weight: 800;
		line-height: 1.2;
	}
	.tile-tag {
		font-size: 11.5px;
		line-height: 1.25;
		color: var(--text-muted, var(--text));
		opacity: 0.8;
	}
	.badge {
		position: absolute;
		top: 10px;
		right: 10px;
		padding: 1px 6px;
		border-radius: 4px;
		background: #9a3412;
		color: #fff;
		font-size: 11px;
		font-weight: 800;
	}

	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 79;
		border: 0;
		padding: 0;
		background: rgba(10, 8, 6, 0.45);
		animation: fade 0.15s ease-out;
	}
	.menu.sheet {
		top: 0;
		left: 0;
		right: 0;
		bottom: 0;
		width: 100dvw;
		height: 100dvh;
		max-height: 100dvh;
		padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
			env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
		border-radius: 0;
		border: 0;
		animation: slide-up 0.2s ease-out;
	}
	.sheet .menu-head {
		flex-shrink: 0;
		padding: 10px 12px 8px;
	}
	.sheet .tiles {
		flex: 1 1 auto;
		align-content: start;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		padding: 2px 12px 12px;
	}

	@keyframes pop {
		from {
			opacity: 0;
			transform: translateY(-4px) scale(0.98);
		}
	}
	@keyframes tile-in {
		from {
			opacity: 0;
			transform: translateY(6px) scale(0.94);
		}
	}
	@keyframes slide-up {
		from {
			transform: translateY(100%);
		}
	}
	@keyframes fade {
		from {
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.menu,
		.tile,
		.backdrop,
		.chev {
			animation: none;
			transition: none;
		}
	}
</style>
