<script lang="ts">
	import type { EngineStatus } from '#lib/engine/status.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let { status, onretry }: { status: EngineStatus; onretry: () => void } = $props();

	let keptBasic = $state(false);
	const mb = (bytes: number) => (bytes / 1e6).toFixed(1);
	const share = $derived(status.phase === 'download' ? status.loaded / status.total : 0);
	const busy = $derived(status.phase === 'download' || status.phase === 'starting');
	const text = $derived(
		status.phase === 'download'
			? t('engine.download', { loaded: mb(status.loaded), total: mb(status.total) })
			: status.phase === 'starting'
				? t('engine.starting')
				: status.phase === 'basic'
					? t('engine.basic')
					: status.phase === 'failed'
						? t(`engine.${status.reason}`)
						: ''
	);
	const visible = $derived(status.phase !== 'ready' && !(status.phase === 'basic' && keptBasic));
</script>

{#if visible}
	<div class={['engine-status', { busy }]} data-testid="engine-status" data-phase={status.phase}>
		<div class="line">
			<span role="status">{busy ? '' : text}</span>
			{#if busy}
				<span>{text}</span>
				{#if status.phase === 'download'}<b>{Math.floor(share * 100)}%</b>{/if}
			{:else}
				<button type="button" data-testid="engine-retry" onclick={onretry}>
					{t('engine.retry')}
				</button>
				{#if status.phase === 'basic'}
					<button type="button" onclick={() => (keptBasic = true)}>{t('engine.keep')}</button>
				{/if}
			{/if}
		</div>
		{#if status.phase === 'download'}
			<div
				class="track"
				role="progressbar"
				aria-label={t('engine.starting')}
				aria-valuenow={Math.floor(share * 100)}
				aria-valuemin="0"
				aria-valuemax="100"
			>
				<div class="fill" style:transform="scaleX({share})"></div>
			</div>
		{/if}
	</div>
{/if}

<style>
	/* Lies over the opponent row, so the board never moves while the engine loads. */
	.engine-status {
		position: absolute;
		inset: 0;
		z-index: 3;
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 6px;
		padding: 4px 12px;
		border: 1px solid var(--accent);
		border-radius: 6px;
		background: var(--surface);
		color: var(--text);
		font-size: 14px;
		font-weight: 700;
	}

	/* A cached engine starts in a moment: only show the wait when there is one. */
	.busy {
		pointer-events: none;
		animation: appear 0.15s 0.4s both;
	}

	@keyframes appear {
		from {
			opacity: 0;
		}
	}

	.line {
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.line span:not(:empty) {
		flex: 1;
		line-height: 1.25;
	}

	.line span:empty {
		display: none;
	}

	button {
		min-height: 36px;
		padding: 0 12px;
		border: 1px solid var(--accent);
		border-radius: 5px;
		background: var(--accent-soft);
		color: inherit;
		font: inherit;
		white-space: nowrap;
	}

	.track {
		height: 6px;
		overflow: hidden;
		border-radius: 3px;
		background: var(--accent-soft);
	}

	.fill {
		height: 100%;
		background: var(--accent);
		transform-origin: left;
	}
</style>
