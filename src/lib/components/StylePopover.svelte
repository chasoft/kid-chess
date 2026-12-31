<script lang="ts">
	import StyleChoices from '#lib/components/StyleChoices.svelte';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';

	let { game, onclose }: { game: GameType; onclose: () => void } = $props();

	function onKey(event: KeyboardEvent) {
		if (event.key !== 'Escape') return;
		event.stopPropagation();
		onclose();
	}

	function onOutside(event: PointerEvent) {
		const target = event.target as HTMLElement | null;
		if (target?.closest('[data-testid=style-popover]')) return;
		onclose();
	}
</script>

<svelte:window onkeydown={onKey} onpointerdown={onOutside} />

<div class="style-layer" data-testid="style-layer">
	<div
		class="style-popover"
		role="dialog"
		aria-modal="false"
		aria-label={t('settings.theme')}
		data-testid="style-popover"
	>
		<div class="style-scroll">
			<StyleChoices {game} />
		</div>
		<div class="style-foot">
			<button type="button" class="btn" data-testid="style-close" onclick={onclose}>
				{t('replay.close')}
			</button>
		</div>
	</div>
</div>

<style>
	.style-layer {
		position: absolute;
		inset: 0;
		z-index: 30;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 8px;
		pointer-events: none;
	}
	.style-popover {
		pointer-events: auto;
		width: min(420px, 100%);
		max-height: 100%;
		display: flex;
		flex-direction: column;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
		overflow: hidden;
	}
	.style-scroll {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 10px;
		overflow: auto;
		min-height: 0;
	}
	.style-foot {
		display: flex;
		justify-content: flex-end;
		padding: 8px 10px;
		border-top: 1px solid var(--border);
	}
	@media (max-width: 560px) {
		.style-layer {
			align-items: flex-end;
			padding: 6px;
		}
		.style-popover {
			width: 100%;
			max-height: 100%;
		}
	}
</style>
