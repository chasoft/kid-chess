<script lang="ts">
	import { config } from '#lib/url-config.svelte.js';
	import { pieceSvg } from '#lib/board/piece-art.js';
	import { xiangqiPieceDataUrl } from '#lib/board/xiangqi-styles.js';
	import { shogiPieceCanvas } from '#lib/board/shogi-pieces.js';
	import type { GameType } from '#lib/types.js';

	let { game, fill = false }: { game: GameType; fill?: boolean } = $props();

	const chessUrl = (key: string) =>
		'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(pieceSvg(config.pieces, key) ?? '');
	const xqUrl = (side: 'w' | 'b', role: 'k' | 'r' | 'n' | 'c') =>
		xiangqiPieceDataUrl(config.xqpieces, side, role);

	const chessPieces = $derived([
		{ src: chessUrl('wN'), x: 30, y: 16, s: 34, r: -10 },
		{ src: chessUrl('bP'), x: 52, y: 40, s: 20, r: 4 },
		{ src: chessUrl('wK'), x: 40, y: 52, s: 34, r: -4 },
		{ src: chessUrl('bK'), x: 72, y: 22, s: 26, r: 6 }
	]);
	const xqPieces = $derived([
		{ src: xqUrl('b', 'n'), x: 22, y: 4, s: 26 },
		{ src: xqUrl('b', 'c'), x: 66, y: 6, s: 24 },
		{ src: xqUrl('w', 'k'), x: 46, y: 50, s: 28 },
		{ src: xqUrl('w', 'c'), x: 76, y: 52, s: 24 }
	]);
	const upPieces = $derived([
		{ src: xqUrl('b', 'k'), x: 38, y: 4, s: 26 },
		{ src: xqUrl('w', 'k'), x: 50, y: 52, s: 28 }
	]);
	const downPieces: { side: 'red' | 'black'; x: number; y: number; s: number }[] = [
		{ side: 'black', x: 10, y: 8, s: 22 },
		{ side: 'black', x: 70, y: 4, s: 22 },
		{ side: 'red', x: 12, y: 54, s: 22 },
		{ side: 'red', x: 78, y: 50, s: 22 }
	];
	const ckPieces = [
		{ side: 'd', x: 14, y: 62 },
		{ side: 'd', x: 40, y: 62, king: true },
		{ side: 'd', x: 66, y: 62 },
		{ side: 'l', x: 27, y: 14 },
		{ side: 'l', x: 53, y: 14 },
		{ side: 'l', x: 66, y: 38 }
	];
	const goStones = [
		{ side: 'b', x: 31.25, y: 31.25 },
		{ side: 'w', x: 43.75, y: 31.25 },
		{ side: 'b', x: 43.75, y: 43.75 },
		{ side: 'w', x: 56.25, y: 43.75 },
		{ side: 'b', x: 56.25, y: 56.25 },
		{ side: 'w', x: 68.75, y: 56.25 },
		{ side: 'b', x: 31.25, y: 56.25 }
	];
	const otDiscs = [
		{ side: 'b', x: 37.5, y: 37.5 },
		{ side: 'w', x: 62.5, y: 37.5 },
		{ side: 'w', x: 37.5, y: 62.5 },
		{ side: 'b', x: 62.5, y: 62.5 },
		{ side: 'b', x: 62.5, y: 12.5 },
		{ side: 'w', x: 12.5, y: 62.5 }
	];
	const shogiArt = [
		{ role: 'rook', x: 14, y: 8, s: 30, r: 180 },
		{ role: 'silver', x: 56, y: 12, s: 28, r: 180 },
		{ role: 'king', x: 34, y: 48, s: 36, r: 0 },
		{ role: 'knight', x: 68, y: 56, s: 28, r: 0 }
	];
	const gmStones = [
		{ side: 'b', x: 20, y: 20, win: true },
		{ side: 'w', x: 35, y: 20 },
		{ side: 'w', x: 50, y: 20 },
		{ side: 'b', x: 35, y: 35, win: true },
		{ side: 'b', x: 65, y: 35 },
		{ side: 'b', x: 50, y: 50, win: true },
		{ side: 'w', x: 65, y: 50 },
		{ side: 'b', x: 65, y: 65, win: true },
		{ side: 'b', x: 80, y: 80, win: true }
	];
</script>

<span class={['art', game, { fill }]} aria-hidden="true">
	{#if game === 'chess'}
		<span class="board chess-board">
			{#each chessPieces as p, i (i)}
				<img
					src={p.src}
					alt=""
					style="left:{p.x}%;top:{p.y}%;--s:{p.s};transform:rotate({p.r}deg)"
				/>
			{/each}
		</span>
	{:else if game === 'xiangqi' || game === 'jieqi'}
		<span class="board xq-board">
			{#if game === 'xiangqi'}
				{#each xqPieces as p, i (i)}
					<img src={p.src} alt="" style="left:{p.x}%;top:{p.y}%;--s:{p.s}" />
				{/each}
			{:else}
				{#each upPieces as p, i (i)}
					<img src={p.src} alt="" style="left:{p.x}%;top:{p.y}%;--s:{p.s}" />
				{/each}
				{#each downPieces as p, i (i)}
					<span class={['down', p.side]} style="left:{p.x}%;top:{p.y}%;--s:{p.s}"></span>
				{/each}
			{/if}
		</span>
	{:else if game === 'go'}
		<span class="board go-board">
			{#each goStones as s, i (i)}
				<span class={['stone', 'go-stone', s.side]} style="left:{s.x}%;top:{s.y}%"></span>
			{/each}
		</span>
	{:else if game === 'shogi'}
		<span class="board sg-board">
			{#each shogiArt as p, i (i)}
				<img
					src={shogiPieceCanvas(96, p.role, config.kanji).toDataURL()}
					alt=""
					style="left:{p.x}%;top:{p.y}%;--s:{p.s};transform:rotate({p.r}deg)"
				/>
			{/each}
		</span>
	{:else if game === 'othello'}
		<span class="board ot-board">
			{#each otDiscs as d, i (i)}
				<span class={['disc', d.side]} style="left:{d.x}%;top:{d.y}%"></span>
			{/each}
		</span>
	{:else if game === 'backgammon'}
		<svg class="board bg-board" viewBox="0 0 100 100" aria-hidden="true">
			<rect x="0" y="0" width="100" height="100" rx="6" fill="#5b3719" />
			<rect x="6" y="6" width="40" height="88" rx="2" fill="#e8d4ae" />
			<rect x="54" y="6" width="40" height="88" rx="2" fill="#e8d4ae" />
			<polygon points="8,6 19,6 13.5,44" fill="#a83c2d" />
			<polygon points="21,6 32,6 26.5,44" fill="#314c3f" />
			<polygon points="34,6 45,6 39.5,44" fill="#a83c2d" />
			<polygon points="56,6 67,6 61.5,44" fill="#314c3f" />
			<polygon points="69,6 80,6 74.5,44" fill="#a83c2d" />
			<polygon points="82,6 93,6 87.5,44" fill="#314c3f" />
			<polygon points="8,94 19,94 13.5,56" fill="#314c3f" />
			<polygon points="21,94 32,94 26.5,56" fill="#a83c2d" />
			<polygon points="34,94 45,94 39.5,56" fill="#314c3f" />
			<polygon points="56,94 67,94 61.5,56" fill="#a83c2d" />
			<polygon points="69,94 80,94 74.5,56" fill="#314c3f" />
			<polygon points="82,94 93,94 87.5,56" fill="#a83c2d" />
			<circle cx="13.5" cy="14" r="5.5" fill="#fbf7ee" stroke="#a69175" stroke-width="1" />
			<circle cx="13.5" cy="25" r="5.5" fill="#fbf7ee" stroke="#a69175" stroke-width="1" />
			<circle cx="87.5" cy="86" r="5.5" fill="#2a231e" stroke="#6b5b4e" stroke-width="1" />
			<circle cx="87.5" cy="75" r="5.5" fill="#2a231e" stroke="#6b5b4e" stroke-width="1" />
			<rect
				x="64"
				y="42"
				width="16"
				height="16"
				rx="3"
				fill="#fffdf8"
				stroke="#8c7253"
				stroke-width="1.2"
			/>
			<circle cx="69" cy="47" r="1.5" fill="#1f1a16" />
			<circle cx="75" cy="53" r="1.5" fill="#1f1a16" />
		</svg>
	{:else if game === 'checkers'}
		<span class="board ck-board">
			{#each ckPieces as p, i (i)}
				<span class={['disc', p.side, { king: p.king }]} style="left:{p.x}%;top:{p.y}%"></span>
			{/each}
		</span>
	{:else}
		<span class="board gm-board">
			{#each gmStones as s, i (i)}
				<span class={['stone', s.side, { win: s.win }]} style="left:{s.x}%;top:{s.y}%"></span>
			{/each}
		</span>
	{/if}
</span>

<style>
	.art {
		position: absolute;
		inset: 0;
		display: block;
		overflow: hidden;
		container-type: size;
		background: var(--board-light);
	}
	.art.xiangqi,
	.art.jieqi {
		background: var(--xq-board);
	}
	.art.checkers {
		background: var(--board-light);
	}
	.ck-board {
		background-color: var(--board-light);
		background-image: repeating-conic-gradient(var(--board-dark) 0% 25%, var(--board-light) 0% 50%);
		background-size: 25% 25%;
	}
	.disc {
		position: absolute;
		width: 20%;
		aspect-ratio: 1;
		border-radius: 50%;
		box-shadow: 0 2px 0 rgba(0, 0, 0, 0.25);
	}
	.disc.d {
		background: #3b2a22;
		border: 2px solid #1c120d;
	}
	.disc.l {
		background: #f6efe2;
		border: 2px solid #b9a98f;
	}
	.disc.king::after {
		content: '♛';
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		color: #f2b632;
		font-size: 60cqw;
	}
	.art.shogi {
		background: #e9c583;
	}
	.art.backgammon {
		background: #5b3719;
	}
	.art.gomoku {
		background: #e9c285;
	}
	.board {
		position: absolute;
		inset: 4%;
		border-radius: 4px;
	}
	.art.fill .board {
		inset: 0;
		border-radius: 0;
	}
	.chess-board {
		background:
			linear-gradient(45deg, var(--board-dark) 25%, transparent 25%) 0 0 / 25% 25%,
			linear-gradient(-45deg, var(--board-dark) 25%, transparent 25%) 0 0 / 25% 25%,
			linear-gradient(45deg, transparent 75%, var(--board-dark) 75%) 0 0 / 25% 25%,
			linear-gradient(-45deg, transparent 75%, var(--board-dark) 75%) 0 0 / 25% 25%,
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
	img,
	.down {
		position: absolute;
		width: min(calc(var(--s) * 1%), calc(var(--s) * 1.3cqh));
		height: auto;
		filter: drop-shadow(0 3px 3px rgba(30, 16, 4, 0.35));
	}
	.down {
		aspect-ratio: 1;
		border-radius: 50%;
		box-sizing: border-box;
		border: 1.5px solid rgba(255, 248, 230, 0.75);
	}
	.down.red {
		background: radial-gradient(circle at 38% 32%, #d9564a, #9e2b24 70%);
	}
	.down.black {
		background: radial-gradient(circle at 38% 32%, #4a5560, #1d262e 70%);
	}
	.go-board {
		background-color: #e9c285;
		background-image:
			linear-gradient(to right, rgba(90, 58, 30, 0.75) 1px, transparent 1px),
			linear-gradient(to bottom, rgba(90, 58, 30, 0.75) 1px, transparent 1px);
		background-size: 12.5% 12.5%;
		background-position: 6.25% 6.25%;
	}
	.go-stone {
		width: 11%;
	}
	.ot-board {
		background-color: #2f8f4e;
		background-image:
			linear-gradient(to right, rgba(10, 50, 25, 0.7) 1px, transparent 1px),
			linear-gradient(to bottom, rgba(10, 50, 25, 0.7) 1px, transparent 1px);
		background-size: 25% 25%;
	}
	.ot-board .disc {
		position: absolute;
		width: 20%;
		aspect-ratio: 1;
		border-radius: 50%;
		transform: translate(-50%, -50%);
	}
	.ot-board .disc.b {
		background: #1c1f22;
	}
	.ot-board .disc.w {
		background: #f4f1ea;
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
	.stone {
		position: absolute;
		width: 12%;
		aspect-ratio: 1;
		border-radius: 50%;
		transform: translate(-50%, -50%);
		box-shadow: 0 1px 2px rgba(0, 0, 0, 0.35);
	}
	.stone.b {
		background: radial-gradient(circle at 35% 30%, #555b63, #15181c 70%);
	}
	.stone.w {
		background: radial-gradient(circle at 35% 30%, #ffffff, #e4e0d8 75%);
	}
	.stone.win {
		outline: 2px solid #16a34a;
	}
</style>
