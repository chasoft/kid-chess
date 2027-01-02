<script lang="ts">
	import { drawShogiPiece } from '#lib/board/shogi-pieces.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
	import { handSquare, SHOGI_HAND_ROLES, type HandPiece } from '#lib/game/shogi.js';
	import type { Side } from '#lib/game/types.js';

	let {
		side,
		sideName,
		pieces,
		kanji,
		selected,
		enabled,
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
>
	<span class="who">{t('shogi.hand', { side: sideName })}</span>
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
</div>

<style>
	.hand {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 4px;
		min-height: 46px;
		width: 100%;
	}

	.who {
		font-size: 0.75rem;
		font-weight: 700;
		opacity: 0.7;
		margin-right: 4px;
	}

	.held {
		position: relative;
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		padding: 0;
		border: 2px solid transparent;
		border-radius: 10px;
		background: transparent;
		cursor: pointer;
		touch-action: manipulation;
	}

	.held:disabled {
		cursor: default;
	}

	.held.picked {
		border-color: #d97706;
		background: rgba(245, 158, 11, 0.22);
	}

	.held canvas {
		width: 40px;
		height: 40px;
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
</style>
