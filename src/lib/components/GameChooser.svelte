<script lang="ts">
	import AppVersion from '#lib/components/AppVersion.svelte';
	import { config, chooseGame } from '#lib/url-config.svelte.js';
	import { pieceSvg } from '#lib/board/piece-art.js';
	import { xiangqiPieceDataUrl } from '#lib/board/xiangqi-styles.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';
	import { app } from '#lib/app.svelte.js';
	import { readRememberChoice, saveDefaultGame } from '#lib/default-game.js';

	function chessUrl(key: string) {
		return (
			'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pieceSvg(config.pieces, key) ?? '')
		);
	}

	const chessPieces = $derived([
		{ src: chessUrl('wN'), x: 30, y: 14, s: 30, r: -10 },
		{ src: chessUrl('wP'), x: 14, y: 42, s: 18, r: -6 },
		{ src: chessUrl('bP'), x: 46, y: 36, s: 18, r: 4 },
		{ src: chessUrl('wK'), x: 38, y: 48, s: 30, r: -4 },
		{ src: chessUrl('bK'), x: 68, y: 22, s: 22, r: 6 }
	]);

	const xqPieces = $derived([
		{ src: xiangqiPieceDataUrl(config.xqpieces, 'b', 'r'), x: 6, y: 2, s: 20 },
		{ src: xiangqiPieceDataUrl(config.xqpieces, 'b', 'n'), x: 34, y: 0, s: 22 },
		{ src: xiangqiPieceDataUrl(config.xqpieces, 'b', 'c'), x: 66, y: 2, s: 20 },
		{ src: xiangqiPieceDataUrl(config.xqpieces, 'w', 'k'), x: 52, y: 46, s: 22 },
		{ src: xiangqiPieceDataUrl(config.xqpieces, 'w', 'c'), x: 72, y: 48, s: 20 },
		{ src: xiangqiPieceDataUrl(config.xqpieces, 'w', 'r'), x: 8, y: 42, s: 20 }
	]);

	let remember = $state(readRememberChoice());

	function pick(game: GameType) {
		saveDefaultGame(remember ? game : null);
		if (remember) void app.setPreferredGame(game);
		void chooseGame(game);
	}
</script>

<section class="chooser" data-testid="game-chooser">
	<div class="chooser-inner">
		<p class="eyebrow">{t('chooser.eyebrow')}</p>
		<h1>Kid Chess</h1>
		<AppVersion />
		<p class="lead">{t('game.choose')}</p>

		<div class="choices">
			<button
				type="button"
				class="choice chess"
				data-testid="choose-chess"
				onclick={() => pick('chess')}
			>
				<span class="scene" aria-hidden="true">
					<span class="tilt chess-board">
						{#each chessPieces as p, i (i)}
							<img
								src={p.src}
								alt=""
								style="left:{p.x}%;top:{p.y}%;width:{p.s}%;transform:rotate({p.r}deg)"
							/>
						{/each}
					</span>
				</span>
				<span class="shade"></span>
				<span class="copy">
					<strong>{t('game.chess')}</strong>
					<span>{t('chooser.chessTag')}</span>
				</span>
			</button>

			<button
				type="button"
				class="choice xiangqi"
				data-testid="choose-xiangqi"
				onclick={() => pick('xiangqi')}
			>
				<span class="scene" aria-hidden="true">
					<span class="tilt xq-board">
						{#each xqPieces as p, i (i)}
							<img src={p.src} alt="" style="left:{p.x}%;top:{p.y}%;width:{p.s}%" />
						{/each}
					</span>
					<span class="river"><span>楚河</span><span>漢界</span></span>
				</span>
				<span class="shade"></span>
				<span class="copy">
					<strong>{t('game.xiangqi')}</strong>
					<span>{t('chooser.xiangqiTag')}</span>
				</span>
			</button>
		</div>

		<label class="remember">
			<input type="checkbox" data-testid="remember-choice" bind:checked={remember} />
			<span>{t('chooser.remember')}</span>
		</label>
	</div>
</section>

<style>
	.chooser {
		height: 100%;
		width: 100%;
		overflow: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 18px;
		background:
			radial-gradient(circle at 18% 12%, var(--accent-soft), transparent 42%),
			radial-gradient(circle at 88% 88%, rgba(181, 29, 29, 0.08), transparent 40%), var(--bg);
	}
	.chooser-inner {
		width: min(920px, 100%);
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		min-height: 0;
	}
	.eyebrow {
		margin: 0;
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent);
	}
	h1 {
		margin: 0;
		font-size: clamp(32px, 5vw, 52px);
		line-height: 1.05;
		letter-spacing: -0.03em;
	}
	.lead {
		margin: 2px 0 16px;
		color: var(--muted);
		font-size: clamp(15px, 2vw, 18px);
	}
	.choices {
		width: 100%;
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 16px;
	}
	.choice {
		appearance: none;
		position: relative;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		padding: 0;
		min-height: 320px;
		color: #fff;
		text-align: left;
		box-shadow: var(--shadow);
		transition:
			transform 0.16s ease,
			box-shadow 0.16s ease;
	}
	.choice:hover {
		transform: translateY(-3px);
		box-shadow: var(--shadow-lg);
	}
	.choice:active {
		transform: translateY(-1px) scale(0.99);
	}
	.choice:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.scene {
		position: absolute;
		inset: 0;
		overflow: hidden;
	}
	.tilt {
		position: absolute;
		inset: -8% -8% -4% -8%;
		transform: perspective(900px) rotateX(28deg) rotateZ(-8deg) scale(1.08);
		transform-origin: 50% 40%;
	}
	.chess-board {
		background:
			linear-gradient(45deg, var(--board-dark) 25%, transparent 25%) 0 0 / 48px 48px,
			linear-gradient(-45deg, var(--board-dark) 25%, transparent 25%) 0 0 / 48px 48px,
			linear-gradient(45deg, transparent 75%, var(--board-dark) 75%) 0 0 / 48px 48px,
			linear-gradient(-45deg, transparent 75%, var(--board-dark) 75%) 0 0 / 48px 48px,
			var(--board-light);
	}
	.xq-board {
		background-color: var(--xq-board);
		background-image:
			repeating-linear-gradient(
				to right,
				transparent 0,
				transparent calc(12.5% - 1px),
				color-mix(in srgb, var(--xq-line) 78%, transparent) calc(12.5% - 1px),
				color-mix(in srgb, var(--xq-line) 78%, transparent) 12.5%
			),
			repeating-linear-gradient(
				to bottom,
				transparent 0,
				transparent calc(11.1% - 1px),
				color-mix(in srgb, var(--xq-line) 78%, transparent) calc(11.1% - 1px),
				color-mix(in srgb, var(--xq-line) 78%, transparent) 11.1%
			);
	}
	.river {
		position: absolute;
		left: 6%;
		right: 6%;
		top: 34%;
		z-index: 1;
		display: flex;
		justify-content: space-around;
		font-family: 'KaiTi', 'STKaiti', 'Kaiti SC', 'Noto Serif SC', serif;
		font-weight: 700;
		font-size: 26px;
		color: var(--xq-line);
		opacity: 0.78;
		letter-spacing: 0.2em;
	}
	.tilt img {
		position: absolute;
		height: auto;
		filter: drop-shadow(0 8px 6px rgba(30, 16, 4, 0.35));
	}
	.shade {
		position: absolute;
		inset: 0;
		background:
			linear-gradient(to top, rgba(18, 12, 8, 0.86) 0%, rgba(18, 12, 8, 0.45) 34%, transparent 64%),
			radial-gradient(circle at 50% 30%, transparent 40%, rgba(12, 8, 4, 0.22) 100%);
		pointer-events: none;
	}
	.copy {
		position: absolute;
		left: 16px;
		right: 16px;
		bottom: 14px;
		display: flex;
		flex-direction: column;
		gap: 2px;
		z-index: 1;
		color: #fff;
	}
	.copy strong {
		font-size: clamp(26px, 3.2vw, 36px);
		line-height: 1.1;
		text-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
	}
	.copy span {
		color: rgba(255, 255, 255, 0.9);
		font-size: 14px;
		text-shadow: 0 1px 4px rgba(0, 0, 0, 0.4);
	}
	.remember {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		margin-top: 14px;
		font-size: 15px;
		font-weight: 650;
		color: var(--text);
		cursor: pointer;
	}
	.remember input {
		width: 18px;
		height: 18px;
		accent-color: var(--accent);
	}

	@media (max-width: 700px) and (orientation: portrait) {
		.chooser {
			padding: 12px;
		}
		.chooser-inner {
			justify-content: center;
			height: 100%;
		}
		.choices {
			grid-template-columns: 1fr;
			gap: 12px;
		}
		.choice {
			min-height: 190px;
		}
		.tilt {
			transform: perspective(900px) rotateX(24deg) rotateZ(-6deg) scale(1.12);
		}
	}

	/* Phone held sideways */
	@media (max-height: 480px) {
		.chooser {
			padding: 8px 12px;
		}
		.eyebrow,
		.lead,
		h1 {
			display: none; /* the top bar already says Kid Chess */
		}
		.choices {
			grid-template-columns: 1fr 1fr;
		}
		.choice {
			min-height: 0;
			height: 46dvh;
		}
	}
</style>
