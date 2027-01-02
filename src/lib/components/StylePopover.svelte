<script lang="ts">
	import StyleChoices from '#lib/components/StyleChoices.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';

	let { game, anchor, onclose }: { game: GameType; anchor?: HTMLElement; onclose: () => void } =
		$props();

	let layer: HTMLDivElement | undefined = $state();
	let pop: HTMLDivElement | undefined = $state();
	let phone = $state(false);
	let pos = $state<{ left: number; top: number } | null>(null);

	const MARGIN = 16;

	function place() {
		if (!pop) return;
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		phone = vw < 640 || vh < 500;
		if (phone) {
			pos = null;
			return;
		}
		const w = pop.offsetWidth;
		const h = pop.offsetHeight;
		const rect = anchor?.getBoundingClientRect();
		const cx = rect ? rect.left + rect.width / 2 : vw / 2;
		const cy = rect ? rect.top + rect.height / 2 : vh / 2;
		const left = Math.max(MARGIN, Math.min(cx - w / 2, vw - w - MARGIN));
		const top = Math.max(MARGIN, Math.min(cy - h / 2, vh - h - MARGIN));
		pos = { left, top };
	}

	// Leave the board so no board-sized or transformed ancestor can clip or offset the dialog.
	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		place();
		const observer = new ResizeObserver(place);
		if (pop) observer.observe(pop);
		window.addEventListener('resize', place);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', place);
			node.remove();
		};
	}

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

<div class="style-layer" class:phone data-testid="style-layer" bind:this={layer} {@attach portal}>
	<div
		class="dialog-shell style-popover"
		role="dialog"
		aria-modal="false"
		aria-label={t('settings.appearance')}
		bind:this={pop}
		style:left={pos ? `${pos.left}px` : undefined}
		style:top={pos ? `${pos.top}px` : undefined}
		data-testid="style-popover"
	>
		{#if phone}
			<div class="style-head">
				<h2>{t('settings.appearance')}</h2>
				<button
					type="button"
					class="btn btn-icon"
					aria-label={t('replay.close')}
					data-testid="style-close"
					onclick={onclose}
				>
					<Icon name="close" size={18} />
				</button>
			</div>
		{/if}
		<div class="style-scroll">
			<StyleChoices {game} onleave={onclose} />
		</div>
		{#if !phone}
			<div class="style-foot">
				<button type="button" class="btn" data-testid="style-close" onclick={onclose}>
					{t('replay.close')}
				</button>
			</div>
		{/if}
	</div>
</div>

<style>
	.style-layer {
		position: fixed;
		inset: 0;
		z-index: 60;
		pointer-events: none;
	}
	.style-popover {
		position: absolute;
		pointer-events: auto;
		--dialog-width: min(560px, 100dvw - 2rem);
		width: var(--dialog-width);
		max-height: calc(100dvh - 2rem);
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
		padding: 12px;
		overflow: auto;
		min-height: 0;
	}
	.style-foot {
		display: flex;
		justify-content: flex-end;
		padding: 8px 12px;
		border-top: 1px solid var(--border);
	}
	.phone .style-popover {
		inset: 0;
		width: 100dvw;
		height: 100dvh;
		max-height: none;
		border: 0;
		border-radius: 0;
		box-shadow: none;
		padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
			env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
	}
	.style-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		padding: 8px 12px;
		border-bottom: 1px solid var(--border);
	}
	.style-head h2 {
		margin: 0;
		font-size: 16px;
		font-weight: 800;
	}
	.phone .style-scroll {
		flex: 1 1 auto;
	}
</style>
