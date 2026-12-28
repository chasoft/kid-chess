<script lang="ts">
	import { pwa } from '#lib/pwa.svelte.js';
	import Icon from './Icon.svelte';
	import { t } from '#lib/i18n/index.svelte.js';
</script>

{#if pwa.updatePhase}
	<div
		class="update-banner"
		role="status"
		aria-live="polite"
		data-testid="update-banner"
		data-phase={pwa.updatePhase}
	>
		<span class="update-ico" aria-hidden="true">
			{#if pwa.updatePhase === 'updating'}
				<span class="spinner"></span>
			{:else if pwa.updatePhase === 'success'}
				<Icon name="check" size={15} strokeWidth={2.6} />
			{:else}
				<Icon name="close" size={15} strokeWidth={2.4} />
			{/if}
		</span>
		<span class="update-text">
			{#if pwa.updatePhase === 'updating'}
				{t('update.updating')}
			{:else if pwa.updatePhase === 'success'}
				{t('update.updated')}
			{:else}
				{t('update.failed')}
			{/if}
		</span>
		{#if pwa.updatePhase !== 'updating'}
			<button
				type="button"
				class="update-dismiss"
				aria-label={t('update.dismiss')}
				data-testid="update-dismiss"
				onclick={() => pwa.dismissUpdate()}
			>
				<Icon name="close" size={14} />
			</button>
		{/if}
	</div>
{/if}

<style>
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
		box-shadow:
			0 12px 32px rgba(15, 23, 42, 0.22),
			0 2px 6px rgba(15, 23, 42, 0.1);
		font-size: 13px;
		font-weight: 700;
		max-width: calc(100vw - 24px);
		white-space: nowrap;
	}
	.update-ico {
		display: inline-flex;
		align-items: center;
		color: var(--accent);
		flex-shrink: 0;
	}
	.update-banner[data-phase='failed'] .update-ico {
		color: var(--danger);
	}
	.update-banner[data-phase='updating'] {
		padding-right: 12px;
	}
	.spinner {
		width: 14px;
		height: 14px;
		border-radius: 50%;
		border: 2px solid var(--border-strong);
		border-top-color: var(--accent);
		animation: spin 0.8s linear infinite;
	}
	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	.update-text {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.update-dismiss {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 6px;
		border: none;
		background: transparent;
		color: var(--muted);
		flex-shrink: 0;
	}
	.update-dismiss:hover {
		background: var(--surface-2);
		color: var(--text);
	}
	@media (max-width: 899px) {
		.update-banner {
			bottom: 70px;
		}
	}
</style>
