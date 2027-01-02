<script lang="ts">
	export type IconName =
		| 'play'
		| 'chess'
		| 'xiangqi'
		| 'jieqi'
		| 'gomoku'
		| 'checkers'
		| 'go'
		| 'othello'
		| 'shogi'
		| 'backgammon'
		| 'chart'
		| 'users'
		| 'switch-user'
		| 'settings'
		| 'actions'
		| 'bot'
		| 'computer'
		| 'two-players'
		| 'hint'
		| 'shield'
		| 'undo'
		| 'flip'
		| 'mirror'
		| 'plus'
		| 'refresh'
		| 'crown'
		| 'star'
		| 'star-filled'
		| 'heart'
		| 'heart-filled'
		| 'check'
		| 'close'
		| 'chevron-right'
		| 'chevron-down'
		| 'arrow-left'
		| 'arrow-right'
		| 'skip-back'
		| 'skip-forward'
		| 'trophy'
		| 'lock'
		| 'unlock'
		| 'volume'
		| 'volume-x'
		| 'download'
		| 'upload'
		| 'palette'
		| 'sparkles'
		| 'search'
		| 'trash'
		| 'swords'
		| 'book'
		| 'flame'
		| 'target'
		| 'shuffle'
		| 'wifi'
		| 'wifi-off'
		| 'pencil'
		| 'branch'
		| 'eye'
		| 'maximize'
		| 'minimize'
		| 'width-fluid'
		| 'width-fixed'
		| 'sun'
		| 'moon'
		| 'monitor'
		| 'globe';

	let {
		name,
		size = 18,
		strokeWidth = 2,
		class: className = ''
	}: {
		name: IconName;
		size?: number;
		strokeWidth?: number;
		class?: string;
	} = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="none"
	stroke="currentColor"
	stroke-width={strokeWidth}
	stroke-linecap="round"
	stroke-linejoin="round"
	class={['ico-svg', className]}
	aria-hidden="true"
>
	{#if name === 'heart' || name === 'heart-filled'}
		<path
			d="M12 20s-7.5-4.6-9-9.3C2 7.4 4.2 4.5 7.3 4.5c2 0 3.6 1.1 4.7 2.9 1.1-1.8 2.7-2.9 4.7-2.9 3.1 0 5.3 2.9 4.3 6.2-1.5 4.7-9 9.3-9 9.3Z"
			fill={name === 'heart-filled' ? 'currentColor' : 'none'}
		/>
	{:else if name === 'play'}
		<polygon points="6 4 20 12 6 20 6 4" />
	{:else if name === 'chess'}
		<path
			d="M12 3a3 3 0 0 0-3 3c0 1.2.7 2.2 1.7 2.7L9 15h6l-1.7-6.3A3 3 0 0 0 15 6a3 3 0 0 0-3-3Z"
		/>
		<path d="M7 18h10l1 3H6l1-3Z" />
		<path d="M8 15h8" />
	{:else if name === 'xiangqi'}
		<circle cx="12" cy="12" r="9" />
		<circle cx="12" cy="12" r="6.2" stroke-width={Math.max(1.2, strokeWidth - 0.6)} />
		<path d="M9.5 9.5h5M12 8v8M9 14.5h6" />
	{:else if name === 'jieqi'}
		<circle cx="12" cy="12" r="9" />
		<path d="M8.5 8.5h7v7h-7z" />
		<path d="M8.5 12h7M12 8.5v7" stroke-width={Math.max(1, strokeWidth - 0.8)} />
	{:else if name === 'go'}
		<path d="M4 4h16v16H4z" />
		<path
			d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"
			stroke-width={Math.max(1, strokeWidth - 0.6)}
		/>
		<circle cx="9.3" cy="9.3" r="2.4" fill="currentColor" />
		<circle cx="14.7" cy="14.7" r="2.4" />
		<circle cx="14.7" cy="9.3" r="2.4" fill="currentColor" />
	{:else if name === 'shogi'}
		<path d="M12 3l6 3 2 15H4L6 6z" />
		<path d="M9 11h6M12 9v8M9 15h6" stroke-width={Math.max(1, strokeWidth - 0.6)} />
	{:else if name === 'backgammon'}
		<rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
		<circle cx="8.5" cy="8.5" r="1.4" fill="currentColor" />
		<circle cx="15.5" cy="8.5" r="1.4" fill="currentColor" />
		<circle cx="12" cy="12" r="1.4" fill="currentColor" />
		<circle cx="8.5" cy="15.5" r="1.4" fill="currentColor" />
		<circle cx="15.5" cy="15.5" r="1.4" fill="currentColor" />
	{:else if name === 'othello'}
		<rect x="3.5" y="3.5" width="17" height="17" rx="2" />
		<circle cx="9" cy="9" r="3" fill="currentColor" />
		<circle cx="15" cy="15" r="3" fill="currentColor" />
		<circle cx="15" cy="9" r="3" />
		<circle cx="9" cy="15" r="3" />
	{:else if name === 'checkers'}
		<rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
		<path
			d="M3.5 9.2h17M3.5 14.8h17M9.2 3.5v17M14.8 3.5v17"
			stroke-width={Math.max(1, strokeWidth - 0.6)}
		/>
		<circle cx="6.3" cy="6.3" r="1.9" fill="currentColor" />
		<circle cx="17.7" cy="17.7" r="1.9" fill="currentColor" />
		<circle cx="12" cy="12" r="1.9" />
	{:else if name === 'gomoku'}
		<path d="M4 9h16M4 15h16M9 4v16M15 4v16" />
		<circle cx="9" cy="9" r="2.6" fill="currentColor" />
		<circle cx="15" cy="15" r="2.6" />
	{:else if name === 'chart'}
		<path d="M3 3v18h18" />
		<path d="m7 15 4-4 3 3 5-6" />
	{:else if name === 'users' || name === 'two-players'}
		<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
		<circle cx="9" cy="7" r="4" />
		<path d="M22 21v-2a4 4 0 0 0-3-3.87" />
		<path d="M16 3.13a4 4 0 0 1 0 7.75" />
	{:else if name === 'switch-user'}
		<circle cx="7" cy="7" r="3.5" />
		<path d="M2 21v-2a4 4 0 0 1 4-4h2a4 4 0 0 1 4 4v2" />
		<path d="M16 8h6m-3-3 3 3-3 3" />
		<path d="M22 16h-6m3-3-3 3 3 3" />
	{:else if name === 'actions'}
		<rect x="3" y="3" width="7" height="7" rx="1.5" />
		<rect x="14" y="3" width="7" height="7" rx="1.5" />
		<rect x="3" y="14" width="7" height="7" rx="1.5" />
		<rect x="14" y="14" width="7" height="7" rx="1.5" />
	{:else if name === 'settings'}
		<circle cx="12" cy="12" r="3" />
		<path
			d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"
		/>
	{:else if name === 'bot'}
		<rect x="4" y="8" width="16" height="11" rx="3" />
		<path d="M12 4v4" />
		<circle cx="12" cy="3" r="1" />
		<circle cx="9" cy="13.5" r="1" fill="currentColor" />
		<circle cx="15" cy="13.5" r="1" fill="currentColor" />
		<path d="M2 13h2M20 13h2" />
	{:else if name === 'computer'}
		<rect x="3" y="4" width="18" height="12" rx="1.5" />
		<path d="M8 20h8" />
		<path d="M12 16v4" />
	{:else if name === 'hint'}
		<path d="M9 18h6" />
		<path d="M10 22h4" />
		<path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.2 1 2V17h6v-.3c0-.8.4-1.5 1-2A7 7 0 0 0 12 2Z" />
	{:else if name === 'shield'}
		<path d="M12 3 4 6.5v5.3c0 4.6 3.4 8.2 8 9.2 4.6-1 8-4.6 8-9.2V6.5L12 3Z" />
	{:else if name === 'undo'}
		<path d="M9 14 4 9l5-5" />
		<path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
	{:else if name === 'flip'}
		<path d="m7 16-4-4 4-4" />
		<path d="M3 12h18" />
		<path d="m17 8 4 4-4 4" />
	{:else if name === 'mirror'}
		<path d="M12 3v18" stroke-dasharray="2 3" />
		<path d="M9 6 3 12l6 6V6Z" />
		<path d="m15 6 6 6-6 6V6Z" />
	{:else if name === 'plus'}
		<path d="M12 5v14M5 12h14" />
	{:else if name === 'refresh'}
		<path d="M3 12a9 9 0 0 1 15.5-6.3L21 8" />
		<path d="M21 3v5h-5" />
		<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16" />
		<path d="M3 21v-5h5" />
	{:else if name === 'crown'}
		<path d="m3 18 2-10 5 4 2-6 2 6 5-4 2 10H3Z" />
	{:else if name === 'star'}
		<polygon
			points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
		/>
	{:else if name === 'star-filled'}
		<polygon
			points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
			fill="currentColor"
		/>
	{:else if name === 'check'}
		<polyline points="20 6 9 17 4 12" />
	{:else if name === 'close'}
		<path d="M18 6 6 18M6 6l12 12" />
	{:else if name === 'chevron-right'}
		<polyline points="9 18 15 12 9 6" />
	{:else if name === 'chevron-down'}
		<polyline points="6 9 12 15 18 9" />
	{:else if name === 'arrow-left'}
		<polyline points="15 18 9 12 15 6" />
	{:else if name === 'arrow-right'}
		<polyline points="9 18 15 12 9 6" />
	{:else if name === 'skip-back'}
		<polygon points="19 20 9 12 19 4 19 20" />
		<line x1="5" y1="19" x2="5" y2="5" />
	{:else if name === 'skip-forward'}
		<polygon points="5 4 15 12 5 20 5 4" />
		<line x1="19" y1="5" x2="19" y2="19" />
	{:else if name === 'trophy'}
		<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
		<path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
		<path d="M4 22h16" />
		<path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
		<path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
		<path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
	{:else if name === 'lock'}
		<rect x="4" y="11" width="16" height="10" rx="2" />
		<path d="M8 11V7a4 4 0 0 1 8 0v4" />
	{:else if name === 'unlock'}
		<rect x="4" y="11" width="16" height="10" rx="2" />
		<path d="M8 11V7a4 4 0 0 1 7.5-1.9" />
	{:else if name === 'volume'}
		<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
		<path d="M15.5 8.5a5 5 0 0 1 0 7" />
		<path d="M19 5a9 9 0 0 1 0 14" />
	{:else if name === 'volume-x'}
		<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
		<line x1="22" y1="9" x2="16" y2="15" />
		<line x1="16" y1="9" x2="22" y2="15" />
	{:else if name === 'download'}
		<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
		<polyline points="7 10 12 15 17 10" />
		<line x1="12" y1="15" x2="12" y2="3" />
	{:else if name === 'upload'}
		<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
		<polyline points="17 8 12 3 7 8" />
		<line x1="12" y1="3" x2="12" y2="15" />
	{:else if name === 'palette'}
		<circle cx="13.5" cy="6.5" r="0.8" fill="currentColor" />
		<circle cx="17.5" cy="10.5" r="0.8" fill="currentColor" />
		<circle cx="8.5" cy="7.5" r="0.8" fill="currentColor" />
		<circle cx="6.5" cy="12.5" r="0.8" fill="currentColor" />
		<path
			d="M12 2a10 10 0 0 0 0 20 1.6 1.6 0 0 0 1.6-1.6c0-.4-.15-.8-.4-1.1a1.5 1.5 0 0 1 1.1-2.5H16a6 6 0 0 0 6-6c0-4.9-4.5-8.8-10-8.8Z"
		/>
	{:else if name === 'sparkles'}
		<path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z" />
		<path d="M19 3v3M20.5 4.5h-3M5 17v3M6.5 18.5h-3" />
	{:else if name === 'search'}
		<circle cx="11" cy="11" r="7" />
		<path d="m21 21-4.3-4.3" />
	{:else if name === 'trash'}
		<polyline points="3 6 5 6 21 6" />
		<path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
		<path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
	{:else if name === 'swords'}
		<path d="m14.5 17.5-11-11V3h3.5l11 11" />
		<path d="m13 19 6-6" />
		<path d="m16 16 4 4" />
		<path d="m19 21 2-2" />
		<path d="m9.5 17.5 11-11V3H17L6 14" />
		<path d="m11 19-6-6" />
		<path d="m8 16-4 4" />
		<path d="m5 21-2-2" />
	{:else if name === 'book'}
		<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
		<path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" />
	{:else if name === 'flame'}
		<path
			d="M12 22c4.5 0 7-3.2 7-7.2 0-3.5-2.2-6.5-4.3-8.6-.4-.4-1.1-.1-1.1.5 0 1.4-.7 2.5-1.6 3.1-.3-2.6-1.7-5.1-3.8-6.6-.4-.3-1 0-1 .5-.2 2.9-2.2 4.8-2.2 8.9C5 18.8 7.5 22 12 22Z"
		/>
	{:else if name === 'target'}
		<circle cx="12" cy="12" r="9" />
		<circle cx="12" cy="12" r="5" />
		<circle cx="12" cy="12" r="1.5" fill="currentColor" />
	{:else if name === 'shuffle'}
		<polyline points="16 3 21 3 21 8" />
		<line x1="4" y1="20" x2="21" y2="3" />
		<polyline points="21 16 21 21 16 21" />
		<line x1="15" y1="15" x2="21" y2="21" />
		<line x1="4" y1="4" x2="9" y2="9" />
	{:else if name === 'wifi'}
		<path d="M5 12.55a11 11 0 0 1 14.08 0" />
		<path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
		<line x1="12" y1="20" x2="12.01" y2="20" />
	{:else if name === 'branch'}
		<line x1="6" y1="3" x2="6" y2="15" />
		<circle cx="18" cy="6" r="3" />
		<circle cx="6" cy="18" r="3" />
		<path d="M18 9a9 9 0 0 1-9 9" />
	{:else if name === 'maximize'}
		<polyline points="15 3 21 3 21 9" />
		<polyline points="9 21 3 21 3 15" />
		<line x1="21" y1="3" x2="14" y2="10" />
		<line x1="3" y1="21" x2="10" y2="14" />
	{:else if name === 'minimize'}
		<polyline points="4 14 10 14 10 20" />
		<polyline points="20 10 14 10 14 4" />
		<line x1="14" y1="10" x2="21" y2="3" />
		<line x1="3" y1="21" x2="10" y2="14" />
	{:else if name === 'width-fluid'}
		<path d="M3 4v16M21 4v16" />
		<path d="M7 12h10M10 9l-3 3 3 3M14 9l3 3-3 3" />
	{:else if name === 'width-fixed'}
		<path d="M3 4v16M21 4v16" />
		<path d="M6 12h4M18 12h-4M7.500 9l3 3-3 3M16.500 9l-3 3 3 3" />
	{:else if name === 'sun'}
		<circle cx="12" cy="12" r="4" />
		<path
			d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
		/>
	{:else if name === 'moon'}
		<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
	{:else if name === 'monitor'}
		<rect x="3" y="4" width="18" height="12" rx="1.5" />
		<line x1="8" y1="20" x2="16" y2="20" />
		<line x1="12" y1="16" x2="12" y2="20" />
	{:else if name === 'globe'}
		<circle cx="12" cy="12" r="9" />
		<path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
	{:else if name === 'eye'}
		<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
		<circle cx="12" cy="12" r="3" />
	{:else if name === 'pencil'}
		<path d="M4 20h4L19 9l-4-4L4 16v4Z" />
		<path d="M13.5 6.5l4 4" />
	{:else if name === 'wifi-off'}
		<line x1="2" y1="2" x2="22" y2="22" />
		<path d="M8.5 16.5a5 5 0 0 1 7 0" />
		<path d="M2 8.82a15 15 0 0 1 4.17-2.65" />
		<path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" />
		<line x1="12" y1="20" x2="12.01" y2="20" />
	{/if}
</svg>

<style>
	.ico-svg {
		display: inline-block;
		flex-shrink: 0;
		vertical-align: middle;
	}
</style>
