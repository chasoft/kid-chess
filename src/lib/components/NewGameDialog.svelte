<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import Board from '#lib/board/Board.svelte';
	import type { BoardState } from '#lib/board/renderer.js';
	import MoveBadge from '#lib/components/MoveBadge.svelte';
	import { trapDialog } from '#lib/dialog.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import { mascotById, pickSlot } from '#lib/mascots/index.js';

	let {
		anchor,
		moves,
		board,
		mascot: mascotId = null,
		oncontinue,
		onnew
	}: {
		anchor?: HTMLElement;
		moves: number;
		board: BoardState;
		mascot?: string | null;
		oncontinue: () => void;
		onnew: () => void;
	} = $props();

	const mascot = $derived(mascotById(mascotId));
	const slot = $derived(pickSlot(mascot, 'ask'));
	const layers = $derived(mascot.layers[slot] ?? []);
	const MascotView = $derived(mascot.view);

	const title = $derived(t('play.confirmNewTitle'));
	const detail = $derived(
		moves === 1 ? t('play.confirmNewOne') : t('play.confirmNewMany', { n: moves })
	);

	const detailParts = $derived.by(() => {
		const match = /\d+\s+(?:moves?|nước)/u.exec(detail);
		if (!match) return { before: detail, count: '', after: '' };
		return {
			before: detail.slice(0, match.index),
			count: match[0],
			after: detail.slice(match.index + match[0].length)
		};
	});
	const thumbnail = $derived<BoardState>({
		...board,
		selected: null,
		targets: [],
		mustCapture: [],
		victims: [],
		hintArrow: null,
		thinkingArrow: null,
		threats: [],
		liveStones: undefined
	});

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

<div class="ask-layer" data-testid="confirm-new" {@attach portal}>
	<button
		type="button"
		class="ask-backdrop"
		aria-label={t('update.keepPlaying')}
		tabindex="-1"
		onclick={oncontinue}
	></button>
	{#if dim}
		<div
			class="ask-dim"
			style:left="{dim.left}px"
			style:top="{dim.top}px"
			style:width="{dim.width}px"
			style:height="{dim.height}px"
		></div>
	{/if}
	<div
		class={['ask-stage', slot]}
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
			class="dialog-shell ask-card"
			role="dialog"
			aria-modal="true"
			aria-label={title}
			bind:this={card}
			use:trapDialog={{ close: oncontinue, containerFocus: true }}
		>
			<div class="ask-content">
				<strong class="ask-title">{title}</strong>
				<div class="ask-summary">
					<div class="ask-board" data-testid="new-game-board" inert>
						<Board board={thumbnail} ontap={() => {}} ondrop={() => {}} />
					</div>
					<p class="ask-detail">
						{detailParts.before}{#if detailParts.count}<MoveBadge
								move={{ label: detailParts.count }}
								accent
							/>{/if}{detailParts.after}
					</p>
				</div>
			</div>
			<div class="ask-actions">
				<button type="button" class="btn" data-testid="confirm-new-cancel" onclick={oncontinue}>
					<Icon name="play" size={15} />
					<span>{t('update.keepPlaying')}</span>
				</button>
				<button type="button" class="btn btn-primary" data-testid="confirm-new-ok" onclick={onnew}>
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
	.ask-layer {
		position: fixed;
		inset: 0;
		z-index: 55;
	}
	.ask-backdrop {
		position: absolute;
		inset: 0;
		border: 0;
		padding: 0;
		background: transparent;
		cursor: default;
	}
	.ask-dim {
		position: absolute;
		background: rgba(15, 23, 42, 0.18);
		border-radius: 6px;
		pointer-events: none;
	}
	.ask-stage {
		position: absolute;
		pointer-events: none;
	}
	.ask-card {
		position: relative;
		z-index: 1;
		pointer-events: auto;
		width: min(360px, calc(100dvw - 24px));
		align-items: center;
		gap: 14px;
		padding: 24px 22px 20px;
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
	.ask-title {
		font-size: 26px;
		font-weight: 900;
		line-height: 1.15;
	}
	.ask-detail {
		margin: 0;
		font-size: 15px;
		line-height: 1.5;
		font-weight: 600;
		color: var(--text);
	}
	.ask-content {
		width: 100%;
		margin-block: auto;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
	}
	.ask-summary {
		display: flex;
		align-items: center;
		gap: 14px;
		width: 100%;
		text-align: left;
	}
	.ask-board {
		flex: none;
		width: 100px;
		height: 100px;
	}
	.ask-board :global(canvas) {
		box-shadow: none;
	}
	.ask-actions {
		margin-top: auto;
		flex-shrink: 0;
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
	.ask-think .mascot-front {
		left: 50%;
		bottom: 100%;
		margin-bottom: -6px;
		transform: translateX(-50%) scale(var(--s, 1));
		transform-origin: bottom center;
	}

	@media (prefers-reduced-motion: no-preference) {
		.ask-card {
			animation: ask-pop 260ms ease-out;
		}
		.ask-think .mascot :global(.m-think) {
			animation: mascot-think 1.6s ease-in-out infinite;
			transform-origin: bottom center;
		}
	}
	@keyframes ask-pop {
		from {
			opacity: 0;
		}
	}
	@keyframes mascot-think {
		0%,
		100% {
			transform: rotate(0deg);
		}
		50% {
			transform: rotate(-4deg);
		}
	}
</style>
