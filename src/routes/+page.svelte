<script lang="ts">
	import { app } from '#lib/app.svelte.js';
	import type { GameType } from '#lib/types.js';

	let localGame = $state<GameType>('chess');
	const game = $derived(app.active?.preferredGame ?? localGame);

	const chessBack = ['♜', '♞', '♝', '♛', '♚', '♝', '♞', '♜'];
	const chessBoard = Array.from({ length: 64 }, (_, i) => {
		const r = Math.floor(i / 8);
		const f = i % 8;
		let piece = '';
		if (r === 0) piece = chessBack[f];
		else if (r === 1) piece = '♟';
		else if (r === 6) piece = '♙';
		else if (r === 7) piece = chessBack[f].replace(/[♜♞♝♛♚]/, (c) => '♖♘♗♕♔'['♜♞♝♛♚'.indexOf(c)]);
		return { piece, dark: (r + f) % 2 === 1 };
	});

	// Xiangqi start position, top = black.
	const xqRows = [
		'rnbakabnr'.split(''),
		'.........'.split(''),
		'.c.....c.'.split(''),
		'p.p.p.p.p'.split(''),
		'.........'.split(''),
		'.........'.split(''),
		'P.P.P.P.P'.split(''),
		'.C.....C.'.split(''),
		'.........'.split(''),
		'RNBAKABNR'.split('')
	];
	const xqGlyph: Record<string, string> = {
		r: '車',
		n: '馬',
		b: '象',
		a: '士',
		k: '將',
		c: '砲',
		p: '卒',
		R: '车',
		N: '马',
		B: '相',
		A: '仕',
		K: '帅',
		C: '炮',
		P: '兵'
	};

	async function choose(next: GameType) {
		localGame = next;
		await app.setPreferredGame(next);
	}
</script>

<svelte:head><title>Play · Kid Chess</title></svelte:head>

<h1>Practice chess to beat your dad 🏆</h1>

<div class="row" style="margin-bottom: 16px">
	<div class="segmented" role="group" aria-label="Choose a game">
		<button
			type="button"
			aria-pressed={game === 'chess'}
			data-testid="game-chess"
			onclick={() => choose('chess')}
		>
			♟️ Chess
		</button>
		<button
			type="button"
			aria-pressed={game === 'xiangqi'}
			data-testid="game-xiangqi"
			onclick={() => choose('xiangqi')}
		>
			🐘 Xiangqi 象棋
		</button>
	</div>
</div>

<section class="card">
	<h2>{game === 'chess' ? 'International Chess · 8×8' : 'Chinese Chess · Xiangqi · 9×10'}</h2>
	{#if game === 'chess'}
		<div class="board board-chess" role="img" aria-label="Chess starting position">
			{#each chessBoard as sq, i (i)}
				<div class={['sq', sq.dark ? 'dark' : 'light']}>{sq.piece}</div>
			{/each}
		</div>
	{:else}
		<div class="board board-xiangqi" role="img" aria-label="Xiangqi starting position">
			{#each xqRows as row, r (r)}
				{#each row as cell, f (f)}
					<div
						class={[
							'xq',
							{
								'edge-l': f === 0,
								'edge-r': f === 8,
								'edge-t': r === 0,
								'edge-b': r === 9,
								river: r === 4 || r === 5
							}
						]}
					>
						{#if cell !== '.'}
							<span class={cell === cell.toUpperCase() ? 'red' : 'black'}>{xqGlyph[cell]}</span>
						{/if}
					</div>
				{/each}
			{/each}
		</div>
	{/if}
	<p class="notice" data-testid="board-note">
		🚧 The interactive GPU board with drag & drop, hints and engine play arrives in the next update.
	</p>
</section>
