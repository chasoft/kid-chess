<script lang="ts">
	import { drawShogiPiece } from '#lib/board/shogi-pieces.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
	import { handSquare, SHOGI_HAND_ROLES, type HandPiece } from '#lib/game/shogi.js';
	import type { Side } from '#lib/game/types.js';
	import type { ShogiHandsLayout } from '#lib/url-config.js';

	let {
		side,
		sideName,
		pieces,
		kanji,
		selected,
		enabled,
		layout = 'bars',
		align = 'top',
		height,
		onpick
	}: {
		side: Side;
		sideName: string;
		pieces: HandPiece[];
		kanji: boolean;
		/** The board selection; a held piece is `*role`. */
		selected: string | null;
		/** Whether this side may drop a piece now. */
		enabled: boolean;
		layout?: ShogiHandsLayout;
		align?: 'top' | 'bottom';
		height?: string;
		onpick: (from: string) => void;
	} = $props();

	const held = $derived(SHOGI_HAND_ROLES.flatMap((role) => pieces.filter((p) => p.role === role)));

	const art = (role: string, useKanji: boolean) => (canvas: HTMLCanvasElement) => {
		const px = Math.round(40 * Math.min(window.devicePixelRatio || 1, 3));
		canvas.width = px;
		canvas.height = px;
		const ctx = canvas.getContext('2d');
		if (ctx) drawShogiPiece(ctx, px, role, useKanji);
	};

	const label = (p: HandPiece) =>
		t('shogi.held', { piece: t(`shogi.piece.${p.role}` as MessageKey), n: p.count });
</script>

<div
	class="hand"
	role="group"
	aria-label={t('shogi.hand', { side: sideName })}
	data-testid={'shogi-hand-' + side}
	data-layout={layout}
	data-align={align}
	data-empty={held.length === 0 ? 'true' : 'false'}
	data-active={enabled && held.length > 0 ? 'true' : 'false'}
	style:height={layout === 'sides' ? height : undefined}
>
	<span class="who">{t('shogi.hand', { side: sideName })}</span>
	<div class="pieces">
		{#if held.length === 0}
			<span class="empty-slot" aria-hidden="true">{t('shogi.handEmpty')}</span>
		{:else}
			{#each held as p (p.role)}
				<button
					type="button"
					class={['held', { picked: enabled && selected === handSquare(p.role) }]}
					disabled={!enabled}
					aria-pressed={selected === handSquare(p.role)}
					aria-label={label(p)}
					title={label(p)}
					data-testid={`hand-${side}-${p.role}`}
					onclick={() => onpick(handSquare(p.role))}
				>
					<canvas {@attach art(p.role, kanji)}></canvas>
					{#if p.count > 1}<span class="count">{p.count}</span>{/if}
				</button>
			{/each}
		{/if}
	</div>
</div>

<style>
	.hand {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 4px 10px;
		min-height: 46px;
		width: 100%;
		border-radius: 8px;
		background: var(--surface);
		border: 1px solid var(--border);
		box-shadow: var(--shadow);
		box-sizing: border-box;
		transition: border-color 140ms ease;
	}

	.hand[data-active='true'] {
		border-color: color-mix(in srgb, var(--accent) 45%, var(--border));
	}

	.hand[data-layout='sides'] {
		flex-direction: column;
		justify-content: flex-start;
		width: 68px;
		min-height: 0;
		height: 100%;
		padding: 8px 4px;
		gap: 6px;
		flex-shrink: 0;
		overflow-y: auto;
	}

	.hand[data-layout='sides'][data-align='bottom'] {
		flex-direction: column-reverse;
	}

	.who {
		font-size: 0.72rem;
		font-weight: 750;
		color: var(--muted);
		white-space: nowrap;
		flex-shrink: 0;
	}

	.hand[data-layout='sides'] .who {
		font-size: 0.65rem;
		line-height: 1.15;
		text-align: center;
		white-space: normal;
		max-width: 100%;
		overflow-wrap: anywhere;
	}

	.pieces {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 4px;
		flex: 1;
		min-width: 0;
	}

	.hand[data-layout='sides'] .pieces {
		flex-direction: column;
		flex-wrap: nowrap;
		justify-content: flex-start;
		width: 100%;
	}

	.hand[data-layout='sides'][data-align='bottom'] .pieces {
		justify-content: flex-end;
	}

	.empty-slot {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 4px 10px;
		border: 1px dashed var(--border-strong, var(--border));
		border-radius: 6px;
		background: var(--surface-2);
		color: var(--muted);
		font-size: 0.72rem;
		font-weight: 650;
		opacity: 0.85;
		user-select: none;
	}

	.hand[data-layout='sides'] .empty-slot {
		width: 46px;
		min-height: 46px;
		padding: 4px 2px;
		text-align: center;
		font-size: 0.65rem;
		line-height: 1.2;
	}

	.held {
		position: relative;
		display: grid;
		place-items: center;
		width: 42px;
		height: 42px;
		padding: 0;
		border: 2px solid transparent;
		border-radius: 10px;
		background: transparent;
		cursor: pointer;
		touch-action: manipulation;
		flex-shrink: 0;
	}

	.held:disabled {
		cursor: default;
	}

	.held.picked {
		border-color: #d97706;
		background: rgba(245, 158, 11, 0.22);
	}

	.held canvas {
		width: 38px;
		height: 38px;
	}

	.count {
		position: absolute;
		right: -2px;
		bottom: -2px;
		min-width: 18px;
		border-radius: 9px;
		background: #1f2937;
		color: #fff;
		font-size: 0.72rem;
		font-weight: 800;
		line-height: 18px;
		text-align: center;
	}

	@media (max-width: 480px) {
		.hand[data-layout='sides'] {
			width: 50px;
			padding: 6px 2px;
		}
		.hand[data-layout='sides'] .empty-slot {
			width: 38px;
			min-height: 38px;
		}
		.hand[data-layout='sides'] .held {
			width: 38px;
			height: 38px;
		}
		.hand[data-layout='sides'] .held canvas {
			width: 34px;
			height: 34px;
		}
	}
</style>
