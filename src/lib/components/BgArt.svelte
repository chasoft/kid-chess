<script lang="ts">
	// Faint piece silhouettes in two opposite corners. Static SVG, no animation.
	let { game }: { game: 'chess' | 'xiangqi' | 'both' } = $props();
</script>

<div class="bg-art" aria-hidden="true" data-game={game}>
	<svg class="corner corner-tr" viewBox="0 0 200 200">
		{#if game === 'xiangqi'}
			<g fill="currentColor">
				<circle cx="128" cy="62" r="50" />
				<circle cx="52" cy="140" r="34" />
			</g>
			<g fill="none" stroke="var(--bg)" stroke-width="4">
				<circle cx="128" cy="62" r="40" />
				<circle cx="52" cy="140" r="26" />
			</g>
			<text x="128" y="80" text-anchor="middle" font-size="52" font-weight="700" fill="var(--bg)">
				帥
			</text>
			<text x="52" y="152" text-anchor="middle" font-size="34" font-weight="700" fill="var(--bg)">
				傌
			</text>
		{:else}
			<g fill="currentColor">
				<!-- king -->
				<path d="M124 8h8v10h10v8h-10v10h-8V26h-10v-8h10z" />
				<path
					d="M128 40c-22 0-36 14-36 30 0 12 8 20 16 26-8 8-12 22-12 40h64c0-18-4-32-12-40 8-6 16-14 16-26 0-16-14-30-36-30z"
				/>
				<path d="M84 142h88v12H84zM76 158h104v16H76z" />
				<!-- pawn -->
				<circle cx="46" cy="118" r="16" />
				<path d="M34 136h24c0 12 4 20 10 28H24c6-8 10-16 10-28z" />
				<path d="M18 166h56v12H18z" />
			</g>
		{/if}
	</svg>
	<svg class="corner corner-bl" viewBox="0 0 200 200">
		{#if game === 'xiangqi'}
			<g fill="currentColor">
				<circle cx="66" cy="136" r="50" />
				<circle cx="146" cy="62" r="32" />
			</g>
			<g fill="none" stroke="var(--bg)" stroke-width="4">
				<circle cx="66" cy="136" r="40" />
				<circle cx="146" cy="62" r="24" />
			</g>
			<text x="66" y="154" text-anchor="middle" font-size="52" font-weight="700" fill="var(--bg)">
				將
			</text>
			<text x="146" y="74" text-anchor="middle" font-size="32" font-weight="700" fill="var(--bg)">
				車
			</text>
		{:else if game === 'both'}
			<g fill="currentColor">
				<circle cx="66" cy="136" r="50" />
				<circle cx="146" cy="62" r="32" />
			</g>
			<g fill="none" stroke="var(--bg)" stroke-width="4">
				<circle cx="66" cy="136" r="40" />
				<circle cx="146" cy="62" r="24" />
			</g>
			<text x="66" y="154" text-anchor="middle" font-size="52" font-weight="700" fill="var(--bg)">
				將
			</text>
			<text x="146" y="74" text-anchor="middle" font-size="32" font-weight="700" fill="var(--bg)">
				車
			</text>
		{:else}
			<g fill="currentColor">
				<!-- knight -->
				<path
					d="M40 184h92v-14c0-30-4-50-18-68l10-18-16 4C102 76 90 70 76 68l-6 12c-14 8-24 22-27 36-1 7 3 12 9 12l15-2-10 14c-3 4-1 10 4 12l10 2C60 166 46 172 40 184z"
				/>
				<path d="M32 184h108v12H32z" />
				<!-- rook -->
				<path d="M138 92h10v10h8V92h10v10h8V92h10v22l-8 6v36l8 8v10h-56v-10l8-8v-36l-8-6z" />
			</g>
		{/if}
	</svg>
</div>

<style>
	.bg-art {
		position: fixed;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		overflow: hidden;
		color: var(--text);
	}
	.corner {
		position: absolute;
		width: min(34vw, 300px);
		height: min(34vw, 300px);
		opacity: 0.05;
	}
	.corner-tr {
		top: -4%;
		right: -3%;
	}
	.corner-bl {
		bottom: -4%;
		left: -2%;
	}
	.corner text {
		font-family: 'Noto Serif CJK SC', 'Songti SC', serif;
	}
</style>
