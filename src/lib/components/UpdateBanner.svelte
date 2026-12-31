<script lang="ts">
	import { version } from '$app/env';
	import { pwa } from '#lib/pwa.svelte.js';
	import Icon from './Icon.svelte';
	import { t } from '#lib/i18n/index.svelte.js';
	import { celebrate } from '#lib/celebration.js';

	let dialogEl = $state<HTMLDialogElement | null>(null);
	let keepBtn = $state<HTMLButtonElement | null>(null);
	const celebrating = $derived(pwa.updatePhase === 'success');

	$effect(() => {
		if (!celebrating || !dialogEl) return;
		if (!dialogEl.open) dialogEl.showModal();
		keepBtn?.focus({ preventScroll: true });
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		return celebrate('update');
	});

	function close() {
		dialogEl?.close();
		pwa.dismissUpdate();
	}
</script>

{#if celebrating}
	<dialog
		bind:this={dialogEl}
		class="dialog-shell celebrate"
		data-testid="update-celebration"
		aria-labelledby="update-celebration-title"
		onclose={() => pwa.dismissUpdate()}
		onclick={(e) => {
			if (e.target === dialogEl) close();
		}}
	>
		<div class="celebrate-body">
			<span class="celebrate-icon" aria-hidden="true"><Icon name="trophy" size={44} /></span>
			<h2 id="update-celebration-title">{t('update.celebrateTitle')}</h2>
			<p class="celebrate-version">{t('update.version', { version })}</p>
			<button
				type="button"
				class="btn btn-primary"
				data-testid="update-keep-playing"
				bind:this={keepBtn}
				onclick={close}
			>
				{t('update.keepPlaying')}
			</button>
		</div>
	</dialog>
{:else if pwa.updatePhase === 'failed'}
	<div
		class="update-banner"
		role="status"
		aria-live="polite"
		data-testid="update-banner"
		data-phase="failed"
	>
		<span class="update-ico" aria-hidden="true">
			<Icon name="close" size={15} strokeWidth={2.4} />
		</span>
		<span class="update-text">{t('update.failed')}</span>
		<button
			type="button"
			class="btn-icon update-dismiss"
			aria-label={t('update.dismiss')}
			data-testid="update-dismiss"
			onclick={() => pwa.dismissUpdate()}
		>
			<Icon name="close" size={14} />
		</button>
	</div>
{/if}

<style>
	.celebrate {
		margin: auto;
		inset: 0;
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 0;
		--dialog-width: min(380px, calc(100vw - 32px));
		width: var(--dialog-width);
		max-height: calc(100dvh - 32px);
		background: var(--card-surface);
		color: var(--text);
		box-shadow: var(--shadow-lg);
	}
	.celebrate::backdrop {
		background: rgb(0 0 0 / 0.35);
	}
	.celebrate-body {
		flex: 1;
		justify-content: center;
		padding: 26px 22px 22px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		text-align: center;
	}
	.celebrate-icon {
		display: grid;
		place-items: center;
		width: 76px;
		height: 76px;
		border-radius: 10px;
		background: color-mix(in srgb, #f59e0b 22%, var(--card-surface));
		color: #d97706;
	}
	.celebrate h2 {
		margin: 6px 0 0;
		font-size: 24px;
		line-height: 1.2;
	}
	.celebrate-version {
		margin: 0 0 8px;
		font-size: 14px;
		font-weight: 700;
		color: var(--muted);
	}
	.celebrate-body :global(.btn) {
		margin-top: auto;
	}
	.celebrate .btn {
		min-width: 160px;
		min-height: 44px;
		border-radius: 6px;
		font-size: 16px;
	}
	@media (prefers-reduced-motion: no-preference) {
		.celebrate[open] {
			animation: pop 0.35s cubic-bezier(0.2, 1.4, 0.4, 1);
		}
		@keyframes pop {
			from {
				transform: scale(0.8);
				opacity: 0;
			}
		}
	}
	.update-banner {
		position: fixed;
		bottom: 16px;
		left: 50%;
		transform: translateX(-50%);
		z-index: 90;
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 7px 8px 7px 12px;
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		border: 1px solid var(--border-strong);
		box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
		font-size: 13px;
		font-weight: 700;
		max-width: calc(100vw - 24px);
	}
	.update-ico {
		display: inline-flex;
		color: var(--danger);
	}
	.update-dismiss {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border-radius: 6px;
		border: none;
		background: transparent;
		color: var(--muted);
	}
	@media (max-width: 899px) {
		.update-banner {
			bottom: 70px;
		}
	}
</style>
