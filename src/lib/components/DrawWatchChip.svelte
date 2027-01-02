<script lang="ts">
	import type { DrawNotice } from '#lib/draw-notice.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let { notice, onclick }: { notice: DrawNotice; onclick: () => void } = $props();
</script>

<button
	type="button"
	class={['draw-chip', notice.level]}
	data-testid="draw-chip"
	title={t(notice.text, { n: notice.n })}
	aria-label={t(notice.text, { n: notice.n })}
	onclick={(event) => {
		// The chip sits on a player strip that opens the opponent dialog.
		event.stopPropagation();
		onclick();
	}}
>
	<span aria-hidden="true">{notice.level === 'ban' ? '⛔' : '⏳'}</span>
	{t(notice.chip, { n: notice.n })}
</button>

<style>
	.draw-chip {
		position: relative;
		display: inline-flex;
		align-items: center;
		gap: 4px;
		min-height: 0;
		padding: 0 7px;
		border-radius: 4px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-size: 11px;
		font-weight: 800;
		line-height: 16px;
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
		cursor: pointer;
	}
	/* A finger-sized target around the small label. */
	.draw-chip::after {
		content: '';
		position: absolute;
		inset: -6px -4px;
	}
	.draw-chip.warn {
		border-color: #f59e0b;
		background: color-mix(in srgb, #f59e0b 16%, var(--surface));
	}
	.draw-chip.ban {
		border-color: var(--danger);
		color: var(--danger);
	}
</style>
