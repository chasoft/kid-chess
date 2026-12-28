<script lang="ts">
	import { app } from '#lib/app.svelte.js';
	import { PIECE_STYLES, pieceSvg } from '#lib/board/pieces.js';
	import {
		XIANGQI_BOARD_STYLES,
		XIANGQI_PIECE_STYLES,
		xiangqiMarkSegments,
		xiangqiPieceDataUrl
	} from '#lib/board/xiangqi-styles.js';
	import Icon from '#lib/components/Icon.svelte';
	import { pwa } from '#lib/pwa.svelte.js';
	import { THEMES } from '#lib/themes.js';

	const sound = $derived(app.active?.soundEnabled ?? true);

	// Mini board preview: 9x10 grid in a 100x112 box, cell 10.
	const MC = 10;
	const MX = (c: number) => 10 + c * MC;
	const MY = (r: number) => 11 + r * MC;
	const marks = xiangqiMarkSegments(MC, MX, MY);
	const hlines = Array.from({ length: 10 }, (_, r) => r);
	const vlines = Array.from({ length: 9 }, (_, f) => f);
	const previewPieces = [
		['w', 'k'],
		['w', 'c'],
		['b', 'n'],
		['b', 'r']
	] as const;
</script>

<svelte:head><title>Settings · Kid Chess</title></svelte:head>

<div class="page-scroll">
	<div class="page-inner">
		<div class="page-header">
			<h1 class="page-title">
				<Icon name="settings" size={22} />
				<span>Settings</span>
			</h1>
		</div>

		<div class="page-grid">
			<section class="card span-2">
				<h2>
					<Icon name="palette" size={17} />
					<span>Board &amp; App Theme</span>
				</h2>
				{#if app.active}
					<p class="muted" style="margin: -4px 0 12px; font-size: 13px">
						Saved automatically for {app.active.name}.
					</p>
				{/if}
				<div class="theme-grid">
					{#each THEMES as theme (theme.id)}
						<button
							type="button"
							class="theme-card"
							aria-pressed={app.theme === theme.id}
							data-testid="theme-{theme.id}"
							onclick={() => app.setTheme(theme.id)}
						>
							<span class="swatches" aria-hidden="true">
								{#each theme.swatches as color (color)}
									<span style="background: {color}"></span>
								{/each}
							</span>
							<div class="theme-meta">
								<span>{theme.name}</span>
								{#if app.theme === theme.id}
									<Icon name="check" size={15} strokeWidth={2.8} />
								{/if}
							</div>
							<span class="theme-tag">{theme.tagline}</span>
						</button>
					{/each}
				</div>
			</section>

			<section class="card span-2" data-testid="piece-style-section">
				<h2>
					<Icon name="chess" size={17} />
					<span>Chess Piece Style</span>
				</h2>
				<div class="piece-style-grid">
					{#each PIECE_STYLES as style (style.id)}
						<button
							type="button"
							class="theme-card piece-style-card"
							aria-pressed={app.pieceStyle === style.id}
							data-testid="piece-style-{style.id}"
							onclick={() => app.setPieceStyle(style.id)}
						>
							<span class="piece-preview" aria-hidden="true">
								{#each ['wK', 'wQ', 'bN', 'bR'] as key, i (key)}
									<span class={['piece-cell', { dark: i % 2 === 1 }]}>
										<img
											src={'data:image/svg+xml;charset=utf-8,' +
												encodeURIComponent(pieceSvg(style.id, key) ?? '')}
											alt=""
										/>
									</span>
								{/each}
							</span>
							<div class="theme-meta">
								<span>{style.name}</span>
								{#if app.pieceStyle === style.id}
									<Icon name="check" size={15} strokeWidth={2.8} />
								{/if}
							</div>
							<span class="theme-tag">{style.tagline}</span>
						</button>
					{/each}
				</div>
			</section>

			<section class="card span-2" data-testid="xiangqi-piece-style-section">
				<h2>
					<Icon name="chess" size={17} />
					<span>Xiangqi Piece Style</span>
				</h2>
				<div class="piece-style-grid">
					{#each XIANGQI_PIECE_STYLES as style (style.id)}
						<button
							type="button"
							class="theme-card piece-style-card"
							aria-pressed={app.xiangqiPieceStyle === style.id}
							data-testid="xiangqi-piece-style-{style.id}"
							onclick={() => app.setXiangqiPieceStyle(style.id)}
						>
							<span class="piece-preview xq-preview" aria-hidden="true">
								{#each previewPieces as [side, role] (side + role)}
									<span class="piece-cell">
										<img src={xiangqiPieceDataUrl(style.id, side, role)} alt="" />
									</span>
								{/each}
							</span>
							<div class="theme-meta">
								<span>{style.name}</span>
								{#if app.xiangqiPieceStyle === style.id}
									<Icon name="check" size={15} strokeWidth={2.8} />
								{/if}
							</div>
							<span class="theme-tag">{style.tagline}</span>
						</button>
					{/each}
				</div>
			</section>

			<section class="card span-2" data-testid="xiangqi-board-style-section">
				<h2>
					<Icon name="chess" size={17} />
					<span>Xiangqi Board Style</span>
				</h2>
				<div class="piece-style-grid board-style-grid">
					{#each XIANGQI_BOARD_STYLES as style (style.id)}
						<button
							type="button"
							class="theme-card piece-style-card"
							aria-pressed={app.xiangqiBoardStyle === style.id}
							data-testid="xiangqi-board-style-{style.id}"
							onclick={() => app.setXiangqiBoardStyle(style.id)}
						>
							<span class="board-preview" aria-hidden="true">
								<svg viewBox="0 0 100 112">
									{#if style.id === 'double-frame'}
										<rect
											x={MX(0) - 2.6}
											y={MY(0) - 2.6}
											width={8 * MC + 5.2}
											height={9 * MC + 5.2}
											fill="none"
											stroke="currentColor"
											stroke-width="1.7"
										/>
									{/if}
									<g stroke="currentColor" stroke-width="0.8" stroke-linecap="square">
										{#each hlines as r (r)}
											<line x1={MX(0)} y1={MY(r)} x2={MX(8)} y2={MY(r)} />
										{/each}
										{#each vlines as f (f)}
											{#if f === 0 || f === 8}
												<line x1={MX(f)} y1={MY(0)} x2={MX(f)} y2={MY(9)} />
											{:else}
												<line x1={MX(f)} y1={MY(0)} x2={MX(f)} y2={MY(4)} />
												<line x1={MX(f)} y1={MY(5)} x2={MX(f)} y2={MY(9)} />
											{/if}
										{/each}
										<line x1={MX(3)} y1={MY(0)} x2={MX(5)} y2={MY(2)} />
										<line x1={MX(5)} y1={MY(0)} x2={MX(3)} y2={MY(2)} />
										<line x1={MX(3)} y1={MY(7)} x2={MX(5)} y2={MY(9)} />
										<line x1={MX(5)} y1={MY(7)} x2={MX(3)} y2={MY(9)} />
									</g>
									<g stroke="currentColor" stroke-width="0.8">
										{#each marks as m, i (i)}
											<line x1={m.x1} y1={m.y1} x2={m.x2} y2={m.y2} />
										{/each}
									</g>
								</svg>
							</span>
							<div class="theme-meta">
								<span>{style.name}</span>
								{#if app.xiangqiBoardStyle === style.id}
									<Icon name="check" size={15} strokeWidth={2.8} />
								{/if}
							</div>
							<span class="theme-tag">{style.tagline}</span>
						</button>
					{/each}
				</div>
			</section>

			<section class="card">
				<h2>
					<Icon name={sound ? 'volume' : 'volume-x'} size={17} />
					<span>Sound Effects</span>
				</h2>
				{#if app.active}
					<p class="muted" style="margin: 0 0 12px; font-size: 13.5px">
						Move clicks, captures, checks, and celebration sounds.
					</p>
					<button
						type="button"
						class={['btn', { 'btn-primary': sound }]}
						aria-pressed={sound}
						data-testid="sound-toggle"
						onclick={() => app.setSound(!sound)}
					>
						<Icon name={sound ? 'volume' : 'volume-x'} size={16} />
						<span>{sound ? 'Sound On' : 'Sound Off'}</span>
					</button>
				{:else}
					<p class="muted" style="margin: 0; font-size: 13.5px">
						Create a player profile to save sound preferences.
					</p>
				{/if}
			</section>

			<section class="card" data-testid="install-card">
				<h2>
					<Icon name="download" size={17} />
					<span>Install &amp; Offline</span>
				</h2>
				<p
					style="margin: 0 0 12px; font-size: 13.5px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap"
				>
					<span style="display: inline-flex; align-items: center; gap: 5px; font-weight: 700">
						<Icon name={pwa.offlineReady ? 'check' : 'refresh'} size={15} />
						{pwa.offlineReady ? 'Ready offline' : 'Preparing offline cache…'}
					</span>
					<span class="muted">·</span>
					<span class="muted" style="display: inline-flex; align-items: center; gap: 5px">
						<Icon name={pwa.online ? 'wifi' : 'wifi-off'} size={14} />
						{pwa.online ? 'Online' : 'Offline'}
					</span>
				</p>
				<div>
					{#if pwa.standalone || pwa.installed}
						<p class="notice">Kid Chess is installed on this device.</p>
					{:else if pwa.canInstall}
						<button
							type="button"
							class="btn btn-primary"
							data-testid="install-button"
							onclick={() => pwa.install()}
						>
							<Icon name="download" size={15} />
							<span>Install Kid Chess</span>
						</button>
					{:else if pwa.isIOS}
						<p class="notice" data-testid="ios-install-tip">
							On iPad or iPhone: tap <strong>Share</strong> then
							<strong>Add to Home Screen</strong>.
						</p>
					{:else}
						<p class="muted" style="margin: 0; font-size: 13px">
							Use your browser's menu and choose <strong>Install app</strong> or
							<strong>Add to Home Screen</strong>.
						</p>
					{/if}
				</div>
			</section>
		</div>
	</div>
</div>

<style>
	.piece-style-grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
		gap: 10px;
	}
	.piece-preview {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		border-radius: 6px;
		overflow: hidden;
		border: 1px solid var(--border);
	}
	.piece-cell {
		display: flex;
		align-items: center;
		justify-content: center;
		aspect-ratio: 1;
		background: var(--board-light, #eeeed2);
	}
	.piece-cell.dark {
		background: var(--board-dark, #769656);
	}
	.piece-cell img {
		display: block;
		width: 88%;
		height: 88%;
	}
	.xq-preview .piece-cell {
		background: var(--xq-board, #f2dcb2);
	}
	.board-style-grid {
		grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
	}
	.board-preview {
		display: flex;
		justify-content: center;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--xq-board, #f2dcb2);
		color: var(--xq-line, #3e2513);
		padding: 4px 0;
	}
	.board-preview svg {
		display: block;
		height: 132px;
		width: auto;
	}
</style>
