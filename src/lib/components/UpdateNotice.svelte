<script lang="ts">
	import { version } from '$app/env';
	import { pwa } from '#lib/pwa.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import Icon from './Icon.svelte';

	let { where }: { where: 'phone' | 'desktop' } = $props();
	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();
	let gameAtRisk = $state(false);

	function movesPlayed(): boolean {
		const history = document.querySelector('[data-testid=move-history]');
		return (
			!!history &&
			!history.querySelector('[data-testid=empty-moves]') &&
			/\d/.test(history.textContent ?? '')
		);
	}

	function toggle() {
		open = !open;
		if (open) {
			gameAtRisk = movesPlayed();
			pwa.blocked = false;
		}
	}

	function later() {
		open = false;
	}

	function onWindow(event: PointerEvent) {
		if (open && root && !root.contains(event.target as Node)) open = false;
	}

	function onKey(event: KeyboardEvent) {
		if (open && event.key === 'Escape') open = false;
	}

	function builtTime(iso: string): string {
		if (!iso) return '';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '';
		return new Intl.DateTimeFormat('vi-VN', {
			timeZone: 'Asia/Saigon',
			day: '2-digit',
			month: '2-digit',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		}).format(d);
	}
</script>

<svelte:window onpointerdown={onWindow} onkeydown={onKey} />

{#if pwa.waiting}
	<div class={['update-notice', where]} bind:this={root}>
		<button
			type="button"
			class="notice-icon"
			data-testid="update-icon"
			aria-label={t('update.available')}
			aria-expanded={open}
			onclick={toggle}
		>
			<Icon name="download" size={18} strokeWidth={2.2} />
		</button>
		{#if open}
			<div
				class="popover"
				role="dialog"
				aria-label={t('update.available')}
				data-testid="update-popover"
			>
				<p class="title">{t('update.available')}</p>
				{#if pwa.nextVersion}
					<p data-testid="update-next">
						{t('update.newVersion', { version: pwa.nextVersion.version })}
						{#if builtTime(pwa.nextVersion.builtAt)}<span>
								· {builtTime(pwa.nextVersion.builtAt)}
							</span>{/if}
					</p>
				{/if}
				<p>{t('update.currentVersion', { version })}</p>
				<p>{t('update.nextOpen')}</p>
				{#if gameAtRisk}<p class="warn" data-testid="update-game-lost">
						{t('update.gameLost')}
					</p>{/if}
				{#if pwa.blocked}<p class="warn" data-testid="update-blocked">
						{t('update.closeTab')}
					</p>{/if}
				{#if pwa.applying}<p data-testid="update-applying">{t('update.applying')}</p>{/if}
				<div class="actions">
					<button type="button" data-testid="update-later" onclick={later}>
						{t('update.later')}
					</button>
					<button
						type="button"
						class="primary"
						data-testid="update-now"
						disabled={pwa.applying}
						onclick={() => void pwa.updateNow()}
					>
						{t('update.now')}
					</button>
				</div>
			</div>
		{/if}
	</div>
{/if}

<style>
	.update-notice {
		position: absolute;
		z-index: 40;
	}
	.update-notice.desktop {
		display: none;
	}
	@media (min-width: 900px) {
		.update-notice.phone {
			display: none;
		}
		.update-notice.desktop {
			display: block;
		}
	}
	.update-notice.phone {
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
	}
	.update-notice.desktop {
		left: 50%;
		bottom: 72px;
		transform: translateX(-50%);
	}
	.notice-icon {
		width: 40px;
		height: 40px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--accent);
		border-radius: 6px;
		background: var(--accent-soft);
		color: var(--text);
	}
	.popover {
		position: absolute;
		width: min(300px, calc(100vw - 16px));
		padding: 12px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
		font-size: 13px;
		z-index: 60;
	}
	.phone .popover {
		top: calc(100% + 6px);
		left: 50%;
		transform: translateX(-50%);
	}
	.desktop .popover {
		left: calc(100% + 8px);
		bottom: 0;
	}
	.popover p {
		margin: 0 0 6px;
	}
	.title {
		font-weight: 800;
	}
	.warn {
		color: var(--danger);
		font-weight: 700;
	}
	.actions {
		display: flex;
		gap: 8px;
		margin-top: 8px;
	}
	.actions button {
		flex: 1;
		min-height: 40px;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background: var(--surface-2);
		color: inherit;
		font: inherit;
		font-weight: 700;
	}
	.actions .primary {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
</style>
