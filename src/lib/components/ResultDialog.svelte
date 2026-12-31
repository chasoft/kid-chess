<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { trapDialog } from '#lib/dialog.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { mascotById, pickSlot, type Outcome } from '#lib/mascots/index.js';

	let {
		anchor,
		outcome,
		title,
		reason,
		moves,
		accuracy,
		talk = null,
		mascot: mascotId = null,
		onreview,
		onnew,
		onclose
	}: {
		anchor?: HTMLElement;
		outcome: Outcome;
		title: string;
		reason: string;
		moves: number;
		accuracy: number | null | undefined;
		talk?: string | null;
		mascot?: string | null;
		onreview: () => void;
		onnew: () => void;
		onclose: () => void;
	} = $props();

	const mascot = $derived(mascotById(mascotId));
	// One random pose per dialog opening.
	const slot = $derived(pickSlot(mascot, outcome));
	const layers = $derived(mascot.layers[slot] ?? []);
	const MascotView = $derived(mascot.view);

	let cheer = $state(false);
	let stage: HTMLDivElement | undefined = $state();
	let card: HTMLDivElement | undefined = $state();
	let box = $state<{ left: number; top: number; scale: number } | null>(null);
	let dim = $state<{ left: number; top: number; width: number; height: number } | null>(null);

	const MARGIN = 12;

	function place() {
		if (!stage || !card) return;
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const rect = anchor?.getBoundingClientRect();
		if (rect) dim = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
		const w = card.offsetWidth;
		const h = card.offsetHeight;
		// Leave room above the card for the mascot, and scale it down on small screens.
		const room = vw < 640 || vh < 500 ? 64 : 96;
		const scale = Math.min(1, (vw - 2 * MARGIN) / w, (vh - 2 * MARGIN - room) / h);
		const sw = w * scale;
		const sh = h * scale;
		const cx = rect ? rect.left + rect.width / 2 : vw / 2;
		const cy = rect ? rect.top + rect.height / 2 : vh / 2;
		const left = Math.max(MARGIN, Math.min(cx - sw / 2, vw - sw - MARGIN));
		const top = Math.max(
			MARGIN + room * Math.min(1, scale + 0.2),
			Math.min(cy - sh / 2, vh - sh - MARGIN)
		);
		box = { left, top, scale };
	}

	function portal(node: HTMLElement) {
		document.body.appendChild(node);
		place();
		const observer = new ResizeObserver(place);
		if (card) observer.observe(card);
		window.addEventListener('resize', place);
		window.addEventListener('scroll', place, true);
		return () => {
			observer.disconnect();
			window.removeEventListener('resize', place);
			window.removeEventListener('scroll', place, true);
			node.remove();
		};
	}
</script>

<div class="result-layer" data-testid="result-layer" {@attach portal}>
	{#if dim}
		<div
			class="result-dim"
			style:left="{dim.left}px"
			style:top="{dim.top}px"
			style:width="{dim.width}px"
			style:height="{dim.height}px"
		></div>
	{/if}
	<div
		class={['result-stage', slot, { cheer }]}
		data-slot={slot}
		data-mascot={mascot.id}
		bind:this={stage}
		style:left={box ? `${box.left}px` : undefined}
		style:top={box ? `${box.top}px` : undefined}
		style:--s={box?.scale ?? 1}
		style:visibility={box ? 'visible' : 'hidden'}
	>
		{#if layers.includes('back')}
			<div class="mascot mascot-back"><MascotView {slot} layer="back" /></div>
		{/if}
		<div
			class="dialog-shell result-card"
			role="dialog"
			aria-modal="true"
			aria-label={title}
			data-testid="post-game"
			data-outcome={outcome}
			bind:this={card}
			use:trapDialog={{ close: onclose, containerFocus: true }}
		>
			<button
				type="button"
				class="btn btn-icon result-close"
				aria-label={t('replay.close')}
				data-testid="post-game-hide"
				onclick={onclose}
			>
				<Icon name="close" size={16} />
			</button>
			<strong class="result-title" data-testid="post-game-result">{title}</strong>
			{#if reason}<p class="result-reason" data-testid="post-game-reason">{reason}</p>{/if}
			<div class="result-stats">
				<span data-testid="post-game-moves">{t('result.moves', { count: moves })}</span>
				{#if accuracy !== undefined}
					<span data-testid="post-game-accuracy">
						{t('play.accuracy', { value: accuracy === null ? '–' : accuracy + '%' })}
					</span>
				{/if}
			</div>
			{#if talk}
				<p class="result-talk" data-testid="post-game-talk">{talk}</p>
			{/if}
			<div class="result-actions">
				<button type="button" class="btn" data-testid="review-game" onclick={onreview}>
					<Icon name="search" size={15} />
					<span>{t('play.reviewGame')}</span>
				</button>
				<button
					type="button"
					class="btn btn-primary"
					data-testid="summary-new"
					onclick={onnew}
					onpointerenter={() => (cheer = true)}
					onpointerleave={() => (cheer = false)}
					onfocus={() => (cheer = true)}
					onblur={() => (cheer = false)}
				>
					<Icon name="refresh" size={15} />
					<span>{t('play.newGame')}</span>
				</button>
			</div>
		</div>
		{#if layers.includes('front')}
			<div class="mascot mascot-front"><MascotView {slot} layer="front" /></div>
		{/if}
	</div>
</div>

<style>
	.result-layer {
		position: fixed;
		inset: 0;
		z-index: 55;
		pointer-events: none;
	}
	.result-dim {
		position: absolute;
		background: rgba(15, 23, 42, 0.18);
		border-radius: 6px;
	}
	.result-stage {
		position: absolute;
		pointer-events: none;
	}
	.result-card {
		position: relative;
		z-index: 1;
		pointer-events: auto;
		width: min(360px, calc(100dvw - 24px));
		align-items: center;
		gap: 10px;
		padding: 28px 22px 22px;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 18px 40px rgba(15, 23, 42, 0.25);
		text-align: center;
		transform: scale(var(--s, 1));
		transform-origin: top left;
		outline: none;
	}
	.result-card[data-outcome='win'] {
		border-color: color-mix(in srgb, #f59e0b 70%, var(--border));
	}
	.result-close {
		position: absolute;
		top: 8px;
		right: 8px;
	}
	.result-title {
		margin-top: auto;
		font-size: 28px;
		font-weight: 900;
		line-height: 1.15;
		padding: 0 28px;
	}
	.result-card[data-outcome='win'] .result-title {
		color: #b45309;
	}
	:global(html[data-resolved-mode='dark']) .result-card[data-outcome='win'] .result-title {
		color: #fbbf24;
	}
	.result-reason {
		margin: 0;
		font-size: 15px;
		font-weight: 700;
		color: var(--muted);
	}
	.result-stats {
		display: flex;
		gap: 12px;
		font-size: 12.5px;
		font-weight: 700;
		color: var(--muted);
	}
	.result-talk {
		margin: 2px 0 0;
		padding: 6px 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--surface-2);
		font-size: 13.5px;
		font-weight: 600;
	}
	.result-actions {
		padding-top: 6px;
		margin-top: auto;
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 8px;
		width: 100%;
	}
	.mascot {
		position: absolute;
		pointer-events: none;
		transform: scale(var(--s, 1));
	}
	.mascot :global(.mascot-svg) {
		display: block;
		overflow: visible;
	}
	.mascot-back {
		z-index: 0;
	}
	.mascot-front {
		z-index: 2;
	}

	/* Pose placement. Card size is read from the card via percentages of the stage. */
	.win-jump .mascot-front {
		left: 50%;
		bottom: 100%;
		margin-bottom: -6px;
		transform: translateX(-50%) scale(var(--s, 1));
		transform-origin: bottom center;
	}
	.win-peek .mascot-back {
		left: 50%;
		bottom: 100%;
		margin-bottom: -14px;
		transform: translateX(-50%) scale(var(--s, 1));
		transform-origin: bottom center;
	}
	.win-peek .mascot-front {
		left: 50%;
		top: 0;
		margin-top: -2px;
		transform: translateX(-50%) scale(var(--s, 1));
		transform-origin: top center;
	}
	.lose-sit .mascot-front,
	.lose-flop .mascot-front {
		left: 50%;
		bottom: 100%;
		margin-bottom: -4px;
		transform: translateX(-50%) scale(var(--s, 1));
		transform-origin: bottom center;
	}
	.draw-highfive .mascot-front,
	.draw-cheer .mascot-front {
		left: 50%;
		bottom: 100%;
		margin-bottom: -8px;
		transform: translateX(-50%) scale(var(--s, 1));
		transform-origin: bottom center;
	}

	.mascot :global(.m-up) {
		opacity: 0;
	}
	.cheer .mascot :global(.m-up) {
		opacity: 1;
	}
	.cheer .mascot :global(.m-down) {
		opacity: 0;
	}
	.cheer .mascot :global(.m-cloud) {
		opacity: 0;
		transform: translateY(-6px);
	}
	.mascot :global(.m-up),
	.mascot :global(.m-down),
	.mascot :global(.m-cloud) {
		transition:
			opacity 220ms ease,
			transform 220ms ease;
	}

	@media (prefers-reduced-motion: no-preference) {
		.result-card {
			animation: result-pop 260ms ease-out;
		}
		.win-jump .mascot :global(.m-jump) {
			animation: mascot-jump 900ms ease-in-out infinite;
			transform-origin: bottom center;
		}
		.win-peek .mascot :global(.m-peek) {
			animation: mascot-peek 520ms ease-out both;
		}
		.lose-sit .mascot :global(.m-sit),
		.lose-flop .mascot :global(.m-sit) {
			animation: mascot-drop 420ms ease-out both;
		}
		.mascot :global(.m-drop) {
			animation: mascot-rain 900ms linear infinite;
		}
		.draw-highfive .mascot :global(.m-five),
		.draw-cheer .mascot :global(.m-five) {
			animation: mascot-bounce 1.2s ease-in-out infinite;
			transform-origin: bottom center;
		}
	}
	@keyframes result-pop {
		from {
			opacity: 0;
		}
	}
	@keyframes mascot-jump {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(-12px);
		}
	}
	@keyframes mascot-peek {
		from {
			transform: translateY(40px);
		}
	}
	@keyframes mascot-drop {
		from {
			transform: translateY(-16px);
			opacity: 0;
		}
	}
	@keyframes mascot-rain {
		to {
			transform: translateY(6px);
			opacity: 0.2;
		}
	}
	@keyframes mascot-bounce {
		0%,
		100% {
			transform: translateY(0);
		}
		50% {
			transform: translateY(-5px);
		}
	}
</style>
