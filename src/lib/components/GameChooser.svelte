<script lang="ts">
	import AppVersion from '#lib/components/AppVersion.svelte';
	import { config, chooseGame } from '#lib/url-config.svelte.js';
	import { pieceSvg } from '#lib/board/piece-art.js';
	import { xiangqiPieceDataUrl } from '#lib/board/xiangqi-styles.js';
	import { t } from '#lib/i18n/index.svelte.js';
	import type { GameType } from '#lib/types.js';
	import { gameInfo } from '#lib/game/catalog.js';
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

	const upPieces = $derived([
		{ src: xiangqiPieceDataUrl(config.xqpieces, 'b', 'k'), x: 40, y: 2, s: 20 },
		{ src: xiangqiPieceDataUrl(config.xqpieces, 'w', 'k'), x: 44, y: 50, s: 22 },
		{ src: xiangqiPieceDataUrl(config.xqpieces, 'w', 'n'), x: 72, y: 46, s: 18 }
	]);
	const downPieces: { side: 'red' | 'black'; x: number; y: number; s: number }[] = [
		{ side: 'black', x: 8, y: 4, s: 18 },
		{ side: 'black', x: 68, y: 0, s: 18 },
		{ side: 'black', x: 22, y: 16, s: 17 },
		{ side: 'black', x: 56, y: 14, s: 17 },
		{ side: 'red', x: 8, y: 50, s: 18 },
		{ side: 'red', x: 30, y: 48, s: 17 },
		{ side: 'red', x: 56, y: 54, s: 18 }
	];

	// A short Gomoku game: Black makes five in a row on the diagonal.
	const gmStones = [
		{ side: 'b', x: 20, y: 20, win: true },
		{ side: 'w', x: 35, y: 20 },
		{ side: 'w', x: 50, y: 20 },
		{ side: 'b', x: 35, y: 35, win: true },
		{ side: 'w', x: 50, y: 35 },
		{ side: 'b', x: 65, y: 35 },
		{ side: 'b', x: 50, y: 50, win: true },
		{ side: 'w', x: 65, y: 50 },
		{ side: 'b', x: 80, y: 50 },
		{ side: 'b', x: 65, y: 65, win: true },
		{ side: 'w', x: 35, y: 65 },
		{ side: 'b', x: 80, y: 80, win: true }
	];

	let remember = $state(readRememberChoice());

	function pick(game: GameType) {
		saveDefaultGame(remember ? game : null);
		if (remember) void app.setPreferredGame(game);
		void chooseGame(game);
	}
</script>

<section class="chooser" data-testid="game-chooser">
	<div class="chooser-inner">
		<header class="hero">
			<img class="hero-logo" src="/icons/icon.svg" alt="" width="96" height="96" />
			<div class="hero-text">
				<p class="eyebrow">{t('chooser.eyebrow')}</p>
				<h1><span class="brand-a">a</span>Chess</h1>
			</div>
		</header>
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
								style="left:{p.x}%;top:{p.y}%;--s:{p.s};transform:rotate({p.r}deg)"
							/>
						{/each}
					</span>
				</span>
				<span class="shade"></span>
				<span class="copy">
					<strong>{t(gameInfo('chess').name)}</strong>
					<span>{t(gameInfo('chess').tagline)}</span>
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
							<img src={p.src} alt="" style="left:{p.x}%;top:{p.y}%;--s:{p.s}" />
						{/each}
					</span>
					<span class="river"><span>楚河</span><span>漢界</span></span>
				</span>
				<span class="shade"></span>
				<span class="copy">
					<strong>{t(gameInfo('xiangqi').name)}</strong>
					<span>{t(gameInfo('xiangqi').tagline)}</span>
				</span>
			</button>

			<button
				type="button"
				class="choice jieqi"
				data-testid="choose-jieqi"
				onclick={() => pick('jieqi')}
			>
				<span class="scene" aria-hidden="true">
					<span class="tilt xq-board">
						{#each upPieces as p, i (i)}
							<img src={p.src} alt="" style="left:{p.x}%;top:{p.y}%;--s:{p.s}" />
						{/each}
						{#each downPieces as p, i (i)}
							<span class={['down', p.side]} style="left:{p.x}%;top:{p.y}%;--s:{p.s}"></span>
						{/each}
					</span>
					<span class="river"><span>楚河</span><span>漢界</span></span>
				</span>
				<span class="shade"></span>
				<span class="copy">
					<strong>{t(gameInfo('jieqi').name)}</strong>
					<span>{t(gameInfo('jieqi').tagline)}</span>
				</span>
			</button>

			<button
				type="button"
				class="choice gomoku"
				data-testid="choose-gomoku"
				onclick={() => pick('gomoku')}
			>
				<span class="scene" aria-hidden="true">
					<span class="tilt gm-board">
						{#each gmStones as s, i (i)}
							<span class={['stone', s.side, { win: s.win }]} style="left:{s.x}%;top:{s.y}%"></span>
						{/each}
					</span>
				</span>
				<span class="shade"></span>
				<span class="copy">
					<strong>{t(gameInfo('gomoku').name)}</strong>
					<span>{t(gameInfo('gomoku').tagline)}</span>
				</span>
			</button>
		</div>

		<label class="remember">
			<input type="checkbox" data-testid="remember-choice" bind:checked={remember} />
			<span>{t('chooser.remember')}</span>
		</label>
		<AppVersion />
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
	}
	.chooser-inner {
		width: min(1560px, 100%);
		height: 100%;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: clamp(4px, 1dvh, 12px);
		min-height: 0;
	}
	.hero {
		display: flex;
		align-items: center;
		gap: clamp(10px, 1.6vw, 24px);
	}
	.hero-logo {
		display: block;
		width: clamp(52px, min(9vw, 12dvh), 124px);
		height: auto;
		border-radius: 22%;
		transform: rotate(-6deg);
		box-shadow: 0 6px 14px rgba(20, 60, 30, 0.22);
	}
	.hero-text {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
	}
	.eyebrow {
		margin: 0;
		font-size: clamp(14px, min(1.7vw, 2.6dvh), 24px);
		font-weight: 800;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--accent);
	}
	h1 {
		margin: 0;
		font-size: clamp(52px, min(8.5vw, 12dvh), 128px);
		font-weight: 900;
		line-height: 0.95;
		letter-spacing: -0.045em;
		color: var(--text);
	}
	.brand-a {
		color: #2f7d4a;
	}
	:global(html[data-resolved-mode='dark']) .brand-a {
		color: #6cc585;
	}
	.lead {
		margin: clamp(2px, 0.8dvh, 10px) 0 clamp(6px, 1.6dvh, 20px);
		color: var(--text);
		font-weight: 800;
		font-size: clamp(20px, min(2.6vw, 3.8dvh), 38px);
		line-height: 1.15;
	}
	.chooser-inner :global([data-testid='app-version']) {
		margin-top: clamp(4px, 1dvh, 12px);
		font-size: 12px;
		opacity: 0.7;
	}
	.choices {
		width: 100%;
		flex: 0 1 auto;
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: clamp(12px, 1.6vw, 24px);
	}
	.choice {
		appearance: none;
		position: relative;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 10px;
		padding: 0;
		height: clamp(220px, 46dvh, 620px);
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
		container-type: size;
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
	.tilt .down {
		position: absolute;
		aspect-ratio: 1;
		border-radius: 50%;
		box-sizing: border-box;
		border: 2px solid rgba(255, 248, 230, 0.75);
		box-shadow:
			inset 0 0 0 3px rgba(255, 248, 230, 0.35),
			0 8px 6px rgba(30, 16, 4, 0.35);
	}
	.tilt .down.red {
		background: radial-gradient(circle at 38% 32%, #d9564a, #9e2b24 70%);
	}
	.tilt .down.black {
		background: radial-gradient(circle at 38% 32%, #4a5560, #1d262e 70%);
	}
	/* Piece size follows the card width, capped by its height so wide, short cards keep sensible pieces. */
	.tilt img,
	.tilt .down {
		width: min(calc(var(--s) * 1%), calc(var(--s) * 1.35cqh));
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
		font-size: clamp(26px, min(3.4vw, 5dvh), 52px);
		line-height: 1.1;
		text-shadow: 0 2px 8px rgba(0, 0, 0, 0.45);
	}
	.copy span {
		color: rgba(255, 255, 255, 0.9);
		font-size: clamp(14px, 1.2vw, 20px);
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
			gap: 10px;
		}
		.choice {
			height: auto;
			min-height: 0;
			flex: 1 1 0;
		}
		.choices {
			flex: 1 1 auto;
			min-height: 0;
			max-height: 760px;
			grid-template-rows: repeat(2, 1fr);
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
		.hero,
		.lead {
			display: none; /* the top bar already says aChess */
		}
		.choices {
			grid-template-columns: repeat(2, 1fr);
		}
		.choice {
			min-height: 0;
			height: 46dvh;
		}
	}
	.gm-board {
		background-color: #e9c285;
		background-image:
			linear-gradient(to right, rgba(90, 58, 30, 0.75) 1px, transparent 1px),
			linear-gradient(to bottom, rgba(90, 58, 30, 0.75) 1px, transparent 1px);
		background-size: 15% 15%;
		background-position: 5% 5%;
		border: 1px solid rgba(90, 58, 30, 0.8);
	}
	.gm-board .stone {
		position: absolute;
		width: 12%;
		aspect-ratio: 1;
		border-radius: 50%;
		transform: translate(-50%, -50%);
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
	}
	.gm-board .stone.b {
		background: radial-gradient(circle at 35% 30%, #555b63, #15181c 70%);
	}
	.gm-board .stone.w {
		background: radial-gradient(circle at 35% 30%, #ffffff, #e4e0d8 75%);
	}
	.gm-board .stone.win {
		outline: 2px solid #16a34a;
	}
</style>
