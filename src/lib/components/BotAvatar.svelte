<script lang="ts">
	let {
		variant,
		size = 36
	}: {
		variant: string;
		size?: number;
	} = $props();
</script>

<svg
	width={size}
	height={size}
	viewBox="0 0 48 48"
	fill="none"
	class="bot-avatar"
	aria-hidden="true"
>
	{#if variant === 'chick'}
		<rect width="48" height="48" rx="14" fill="#FEF3C7" />
		<circle cx="24" cy="27" r="13" fill="#FBBF24" />
		<path
			d="M21 14c1-3 3-4 4-3 1 1 0 3 2 3"
			stroke="#F59E0B"
			stroke-width="2.5"
			stroke-linecap="round"
		/>
		<circle cx="19" cy="25" r="2.2" fill="#1F2937" />
		<circle cx="29" cy="25" r="2.2" fill="#1F2937" />
		<circle cx="19.7" cy="24.3" r="0.7" fill="#FFF" />
		<circle cx="29.7" cy="24.3" r="0.7" fill="#FFF" />
		<path d="M21 29.5 L24 33 L27 29.5 Z" fill="#F97316" />
		<ellipse cx="15" cy="29" rx="2.3" ry="1.3" fill="#FCA5A5" opacity="0.75" />
		<ellipse cx="33" cy="29" rx="2.3" ry="1.3" fill="#FCA5A5" opacity="0.75" />
	{:else if variant === 'fox'}
		<rect width="48" height="48" rx="14" fill="#FFEDD5" />
		<path d="M12 12 L19 20 L11 24 Z" fill="#EA580C" />
		<path d="M36 12 L29 20 L37 24 Z" fill="#EA580C" />
		<path d="M14 15 L17.5 19.5 L13 21.5 Z" fill="#FED7AA" />
		<path d="M34 15 L30.5 19.5 L35 21.5 Z" fill="#FED7AA" />
		<path
			d="M11 24 C11 17 17 15 24 15 C31 15 37 17 37 24 C37 32 30 37 24 39 C18 37 11 32 11 24 Z"
			fill="#F97316"
		/>
		<path
			d="M13 27 C17 29 21 31 24 39 C27 31 31 29 35 27 C34 33 29 37 24 39 C19 37 14 33 13 27 Z"
			fill="#FFF7ED"
		/>
		<circle cx="19" cy="24.5" r="2.1" fill="#1F2937" />
		<circle cx="29" cy="24.5" r="2.1" fill="#1F2937" />
		<circle cx="24" cy="31" r="2.2" fill="#1F2937" />
	{:else if variant === 'owl'}
		<rect width="48" height="48" rx="14" fill="#E0E7FF" />
		<path d="M13 13 L19 18 L13 21 Z" fill="#4F46E5" />
		<path d="M35 13 L29 18 L35 21 Z" fill="#4F46E5" />
		<circle cx="24" cy="26" r="13" fill="#6366F1" />
		<circle cx="18.5" cy="24" r="5" fill="#EEF2FF" />
		<circle cx="29.5" cy="24" r="5" fill="#EEF2FF" />
		<circle cx="18.5" cy="24" r="2.4" fill="#1E1B4B" />
		<circle cx="29.5" cy="24" r="2.4" fill="#1E1B4B" />
		<circle cx="19.3" cy="23.2" r="0.8" fill="#FFF" />
		<circle cx="30.3" cy="23.2" r="0.8" fill="#FFF" />
		<path d="M22 28.5 L24 32.5 L26 28.5 Z" fill="#F59E0B" />
	{:else if variant === 'lion'}
		<rect width="48" height="48" rx="14" fill="#FEF3C7" />
		<circle cx="24" cy="25" r="15.5" fill="#B45309" />
		<circle cx="14" cy="16" r="4" fill="#D97706" />
		<circle cx="34" cy="16" r="4" fill="#D97706" />
		<circle cx="24" cy="26" r="11" fill="#FBBF24" />
		<circle cx="19.5" cy="24.5" r="2" fill="#1F2937" />
		<circle cx="28.5" cy="24.5" r="2" fill="#1F2937" />
		<path d="M21.5 28.5 L26.5 28.5 L24 31.5 Z" fill="#78350F" />
		<path
			d="M21 33.5 Q24 35.5 27 33.5"
			stroke="#78350F"
			stroke-width="1.8"
			stroke-linecap="round"
		/>
	{:else if variant === 'dad'}
		<rect width="48" height="48" rx="14" fill="#CCFBF1" />
		<circle cx="24" cy="24" r="12.5" fill="#FDBA74" />
		<path
			d="M12 21 C12 13 18 10 24 10 C30 10 36 13 36 21 C33 17 29 16 24 16 C19 16 15 17 12 21 Z"
			fill="#1E293B"
		/>
		<path
			d="M13 27 C13 34 18 38 24 38 C30 38 35 34 35 27 C32 30 28 31 24 31 C20 31 16 30 13 27 Z"
			fill="#1E293B"
		/>
		<rect
			x="15"
			y="21"
			width="7.5"
			height="5"
			rx="2"
			stroke="#0F172A"
			stroke-width="1.8"
			fill="#FFF"
			fill-opacity="0.6"
		/>
		<rect
			x="25.5"
			y="21"
			width="7.5"
			height="5"
			rx="2"
			stroke="#0F172A"
			stroke-width="1.8"
			fill="#FFF"
			fill-opacity="0.6"
		/>
		<line x1="22.5" y1="23.5" x2="25.5" y2="23.5" stroke="#0F172A" stroke-width="1.8" />
		<path d="M21 33 Q24 35 27 33" stroke="#F8FAFC" stroke-width="1.6" stroke-linecap="round" />
	{:else if variant === 'gm'}
		<rect width="48" height="48" rx="14" fill="#EDE9FE" />
		<path d="M10 34 L13 16 L20 23 L24 12 L28 23 L35 16 L38 34 Z" fill="#7C3AED" />
		<rect x="11" y="34" width="26" height="4.5" rx="2" fill="#5B21B6" />
		<circle cx="24" cy="11" r="2.5" fill="#FBBF24" />
		<circle cx="13" cy="15" r="2" fill="#FBBF24" />
		<circle cx="35" cy="15" r="2" fill="#FBBF24" />
		<circle cx="24" cy="28" r="2.2" fill="#FDE68A" />
	{:else if variant === 'hotseat'}
		<rect width="48" height="48" rx="14" fill="#E0F2FE" />
		<circle cx="18" cy="19" r="5" fill="#0284C7" />
		<path d="M10 34 C10 28.5 13.5 26 18 26 C22.5 26 26 28.5 26 34" fill="#0284C7" />
		<circle cx="31" cy="20" r="4.5" fill="#38BDF8" />
		<path d="M25 34 C25 29.5 27.5 27 31.5 27 C35.5 27 38 29.5 38 34" fill="#38BDF8" />
	{:else}
		<rect width="48" height="48" rx="14" fill="#DCFCE7" />
		<circle cx="24" cy="19" r="6" fill="#16A34A" />
		<path d="M13 36 C13 29.5 18 26.5 24 26.5 C30 26.5 35 29.5 35 36" fill="#16A34A" />
	{/if}
</svg>

<style>
	.bot-avatar {
		display: block;
		flex-shrink: 0;
		border-radius: 10px;
	}
</style>
