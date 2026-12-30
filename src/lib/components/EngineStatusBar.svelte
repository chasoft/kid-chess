<script lang="ts">
	import { resolve } from '$app/paths';
	import { keepParams } from '#lib/url-config.svelte.js';
	import type { EngineStatus } from '#lib/engine/status.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let { status, onretry, game }: { status: EngineStatus; onretry: () => void; game?: string } =
		$props();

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
	function doctorHref(): string {
		const url = new URL(keepParams(resolve('/settings')), 'http://x');
		url.searchParams.set('tab', 'engines');
		return url.pathname + url.search + '#engine-' + (game ?? '');
	}
	const visible = $derived(status.phase !== 'ready' && !(status.phase === 'basic' && keptBasic));
</script>

{#if visible}
	<div class={['engine-status', { busy }]} data-testid="engine-status" data-phase={status.phase}>
		<div class="line">
			<span role="status">{busy ? '' : text}</span>
			{#if busy}
				<span>
					{text}{#if status.phase === 'starting'}<i class="spinner" aria-hidden="true"></i>{/if}
				</span>
				{#if status.phase === 'download'}<b>{Math.floor(share * 100)}%</b>{/if}
			{:else}
				<div class="actions">
					<button type="button" data-testid="engine-retry" onclick={onretry}>
						{t('engine.retry')}
					</button>
					{#if status.phase === 'basic'}
						<button type="button" onclick={() => (keptBasic = true)}>{t('engine.keep')}</button>
					{/if}
					<!-- eslint-disable svelte/no-navigation-without-resolve -- keepParams keeps the config -->
					<a href={doctorHref()} data-testid="engine-doctor-link">
						{t('doctor.open')}
					</a>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</div>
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
		/* Anchored to the top of the opponent row and grows downward, never over the header. */
		top: 0;
		right: 0;
		left: 0;
		min-height: 100%;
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

	/* Only transform animates, so it keeps turning while the main thread is busy. */
	.spinner {
		display: inline-block;
		width: 14px;
		height: 14px;
		margin-left: 8px;
		vertical-align: -2px;
		border: 2px solid var(--border-strong);
		border-top-color: var(--accent);
		border-radius: 50%;
		animation: spin 0.8s linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.actions {
		display: flex;
		gap: 8px;
	}

	/* Phones: the text gets its own full-width row, the buttons a row below. */
	@media (max-width: 599px) {
		.engine-status {
			padding: 6px 8px;
		}

		.line:has(.actions) {
			flex-direction: column;
			align-items: stretch;
			gap: 6px;
		}

		.actions {
			gap: 6px;
		}

		.actions button,
		.actions a {
			flex: 1;
			justify-content: center;
			min-height: 40px;
			padding: 0 6px;
		}
	}

	button,
	a {
		min-height: 36px;
		padding: 0 12px;
		border: 1px solid var(--accent);
		border-radius: 5px;
		background: var(--accent-soft);
		color: inherit;
		font: inherit;
		white-space: nowrap;
		text-decoration: none;
		display: inline-flex;
		align-items: center;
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
