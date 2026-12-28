<script lang="ts">
	import { pwa } from '#lib/pwa.svelte.js';
	import Icon from './Icon.svelte';

	let dismissed = $state(false);
</script>

{#if pwa.updateReady && !dismissed}
	<div class="update-banner" role="status" data-testid="update-banner">
		<span class="update-ico" aria-hidden="true">
			<Icon name="sparkles" size={15} />
		</span>
		<span class="update-text">New version of Kid Chess is ready!</span>
		<button type="button" class="btn btn-primary update-btn" onclick={() => pwa.applyUpdate()}>
			Update
		</button>
		<button
			type="button"
			class="update-dismiss"
			aria-label="Dismiss update"
			data-testid="update-dismiss"
			onclick={() => (dismissed = true)}
		>
			<Icon name="close" size={14} />
		</button>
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
		gap: 10px;
		padding: 7px 10px 7px 14px;
		border-radius: 999px;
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
		color: var(--accent);
		flex-shrink: 0;
	}
	.update-text {
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.update-btn {
		min-height: 30px;
		padding: 0 12px;
		font-size: 12.5px;
		border-radius: 999px;
		flex-shrink: 0;
	}
	.update-dismiss {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 26px;
		height: 26px;
		border-radius: 999px;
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
