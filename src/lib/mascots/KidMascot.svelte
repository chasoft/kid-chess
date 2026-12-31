<script lang="ts">
	import type { MascotSlot } from './types.js';

	let { slot, layer }: { slot: MascotSlot; layer: 'back' | 'front' } = $props();
</script>

{#if slot === 'win-jump' && layer === 'front'}
	<svg
		class="mascot-svg m-pose-jump"
		viewBox="0 0 120 110"
		width="120"
		height="110"
		aria-hidden="true"
		xmlns="http://www.w3.org/2000/svg"
	>
		<g class="m-jump">
			<path
				d="M44 92 L40 106 M76 92 L82 106"
				stroke="#334155"
				stroke-width="7"
				stroke-linecap="round"
			/>
			<path
				d="M42 62 Q60 54 78 62 L80 94 L40 94 Z"
				fill="#f59e0b"
				stroke="#2b2118"
				stroke-width="2.5"
				stroke-linejoin="round"
			/>
			<path
				d="M44 66 Q28 52 24 34"
				stroke="#f8cfa6"
				stroke-width="7"
				stroke-linecap="round"
				fill="none"
			/>
			<path
				d="M76 66 Q92 52 96 34"
				stroke="#f8cfa6"
				stroke-width="7"
				stroke-linecap="round"
				fill="none"
			/>
			<circle cx="23" cy="31" r="6" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" /><circle
				cx="97"
				cy="31"
				r="6"
				fill="#f8cfa6"
				stroke="#2b2118"
				stroke-width="2"
			/>

			<circle cx="38" cy="38" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
			<circle cx="82" cy="38" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
			<circle cx="60" cy="36" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
			<path d="M37 32 Q40 9 60 11 Q82 9 83 33 Q74 22 64 24 Q52 18 37 32Z" fill="#3b2a22" />

			<path
				d="M47 37 Q52 30 57 37"
				fill="none"
				stroke="#2b2118"
				stroke-width="2.5"
				stroke-linecap="round"
			/>
			<path
				d="M63 37 Q68 30 73 37"
				fill="none"
				stroke="#2b2118"
				stroke-width="2.5"
				stroke-linecap="round"
			/>
			<ellipse cx="46" cy="43" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
			<ellipse cx="74" cy="43" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" /><path
				d="M52 45 Q60 53 68 45"
				fill="#b4443a"
				stroke="#2b2118"
				stroke-width="2"
				stroke-linejoin="round"
			/>
		</g>
	</svg>
{/if}
{#if slot === 'win-peek' && layer === 'back'}
	<svg
		class="mascot-svg"
		viewBox="0 0 140 80"
		width="140"
		height="80"
		aria-hidden="true"
		xmlns="http://www.w3.org/2000/svg"
	>
		<g class="m-peek">
			<path
				d="M40 80 Q42 52 70 52 Q98 52 100 80 Z"
				fill="#f59e0b"
				stroke="#2b2118"
				stroke-width="2.5"
			/>

			<circle cx="48" cy="38" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
			<circle cx="92" cy="38" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
			<circle cx="70" cy="36" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
			<path d="M47 32 Q50 9 70 11 Q92 9 93 33 Q84 22 74 24 Q62 18 47 32Z" fill="#3b2a22" />

			<path
				d="M57 35 Q62 28 67 35"
				fill="none"
				stroke="#2b2118"
				stroke-width="2.5"
				stroke-linecap="round"
			/>
			<path
				d="M73 35 Q78 28 83 35"
				fill="none"
				stroke="#2b2118"
				stroke-width="2.5"
				stroke-linecap="round"
			/>
			<ellipse cx="56" cy="43" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
			<ellipse cx="84" cy="43" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" /><path
				d="M62 43 Q70 51 78 43"
				fill="#b4443a"
				stroke="#2b2118"
				stroke-width="2"
				stroke-linejoin="round"
			/>
		</g>
	</svg>
{/if}
{#if slot === 'win-peek' && layer === 'front'}
	<svg
		class="mascot-svg"
		viewBox="0 0 140 26"
		width="140"
		height="26"
		aria-hidden="true"
		xmlns="http://www.w3.org/2000/svg"
	>
		<g class="m-grip">
			<path
				d="M36 4 Q34 14 40 20 M50 4 Q50 14 48 20"
				stroke="#f8cfa6"
				stroke-width="5"
				stroke-linecap="round"
			/>
			<path
				d="M90 4 Q92 14 86 20 M104 4 Q104 14 106 20"
				stroke="#f8cfa6"
				stroke-width="5"
				stroke-linecap="round"
			/>
			<rect
				x="30"
				y="0"
				width="26"
				height="12"
				rx="6"
				fill="#f8cfa6"
				stroke="#2b2118"
				stroke-width="2"
			/>
			<rect
				x="84"
				y="0"
				width="26"
				height="12"
				rx="6"
				fill="#f8cfa6"
				stroke="#2b2118"
				stroke-width="2"
			/>
		</g>
	</svg>
{/if}
{#if slot === 'lose-sit' && layer === 'front'}
	<svg
		class="mascot-svg"
		viewBox="0 0 170 96"
		width="170"
		height="96"
		aria-hidden="true"
		xmlns="http://www.w3.org/2000/svg"
	>
		<g class="m-sit">
			<path
				d="M52 92 L118 92 L112 70 L58 70 Z"
				fill="#334155"
				stroke="#2b2118"
				stroke-width="2.5"
				stroke-linejoin="round"
			/>
			<path
				d="M62 50 Q85 42 108 50 L114 74 L56 74 Z"
				fill="#3b82f6"
				stroke="#2b2118"
				stroke-width="2.5"
				stroke-linejoin="round"
			/>
			<g class="m-down">
				<circle cx="63" cy="38" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="107" cy="38" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="85" cy="36" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
				<path d="M62 32 Q65 9 85 11 Q107 9 108 33 Q99 22 89 24 Q77 18 62 32Z" fill="#3b2a22" />

				<circle cx="77" cy="40" r="3" fill="#2b2118" />
				<circle cx="93" cy="40" r="3" fill="#2b2118" /><path
					d="M79 51 Q85 46 91 51"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.2"
					stroke-linecap="round"
				/>
				<path
					d="M66 62 Q72 50 80 50 M104 62 Q98 50 90 50"
					stroke="#f8cfa6"
					stroke-width="7"
					stroke-linecap="round"
					fill="none"
				/>
				<circle cx="80" cy="52" r="6" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" /><circle
					cx="90"
					cy="52"
					r="6"
					fill="#f8cfa6"
					stroke="#2b2118"
					stroke-width="2"
				/>
			</g>
			<g class="m-up">
				<circle cx="63" cy="34" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="107" cy="34" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="85" cy="32" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
				<path d="M62 28 Q65 5 85 7 Q107 5 108 29 Q99 18 89 20 Q77 14 62 28Z" fill="#3b2a22" />

				<circle cx="77" cy="28" r="3" fill="#2b2118" />
				<circle cx="93" cy="28" r="3" fill="#2b2118" />
				<ellipse cx="71" cy="39" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
				<ellipse cx="99" cy="39" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" /><path
					d="M79 42 Q85 47 91 42"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.2"
					stroke-linecap="round"
				/>
				<path
					d="M66 62 Q70 56 76 56 M104 62 Q100 56 94 56"
					stroke="#f8cfa6"
					stroke-width="7"
					stroke-linecap="round"
					fill="none"
				/>
				<circle cx="77" cy="57" r="6" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" /><circle
					cx="93"
					cy="57"
					r="6"
					fill="#f8cfa6"
					stroke="#2b2118"
					stroke-width="2"
				/>
			</g>
			<g class="m-cloud">
				<path
					d="M126 30 Q122 18 134 16 Q138 6 150 10 Q162 8 162 18 Q172 20 166 30 Z"
					fill="#94a3b8"
					stroke="#64748b"
					stroke-width="2"
					stroke-linejoin="round"
				/>
				<path
					class="m-drop"
					d="M136 36 L134 42 M148 36 L146 42 M160 36 L158 42"
					stroke="#60a5fa"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
			</g>
		</g>
	</svg>
{/if}
{#if slot === 'lose-flop' && layer === 'front'}
	<svg
		class="mascot-svg"
		viewBox="0 0 180 80"
		width="180"
		height="80"
		aria-hidden="true"
		xmlns="http://www.w3.org/2000/svg"
	>
		<g class="m-sit">
			<path
				d="M40 78 Q60 52 110 54 L150 62 L150 78 Z"
				fill="#3b82f6"
				stroke="#2b2118"
				stroke-width="2.5"
				stroke-linejoin="round"
			/>
			<path d="M62 76 L118 76" stroke="#f8cfa6" stroke-width="9" stroke-linecap="round" />
			<g class="m-down">
				<circle cx="70" cy="46" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="114" cy="46" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="92" cy="44" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
				<path d="M69 40 Q72 17 92 19 Q114 17 115 41 Q106 30 96 32 Q84 26 69 40Z" fill="#3b2a22" />

				<circle cx="84" cy="48" r="3" fill="#2b2118" />
				<circle cx="100" cy="48" r="3" fill="#2b2118" /><path
					d="M86 59 Q92 54 98 59"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.2"
					stroke-linecap="round"
				/>
			</g>
			<g class="m-up">
				<circle cx="70" cy="40" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="114" cy="40" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="92" cy="38" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
				<path d="M69 34 Q72 11 92 13 Q114 11 115 35 Q106 24 96 26 Q84 20 69 34Z" fill="#3b2a22" />

				<circle cx="84" cy="34" r="3" fill="#2b2118" />
				<circle cx="100" cy="34" r="3" fill="#2b2118" />
				<ellipse cx="78" cy="45" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
				<ellipse cx="106" cy="45" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" /><path
					d="M86 48 Q92 53 98 48"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.2"
					stroke-linecap="round"
				/>
			</g>
			<g class="m-cloud">
				<path
					d="M136 26 Q132 14 144 12 Q148 2 160 6 Q172 4 172 14 Q180 16 176 26 Z"
					fill="#94a3b8"
					stroke="#64748b"
					stroke-width="2"
					stroke-linejoin="round"
				/>
				<path
					class="m-drop"
					d="M146 32 L144 38 M158 32 L156 38 M170 32 L168 38"
					stroke="#60a5fa"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
			</g>
		</g>
	</svg>
{/if}
{#if slot === 'draw-highfive' && layer === 'front'}
	<svg
		class="mascot-svg"
		viewBox="0 0 380 108"
		width="380"
		height="108"
		aria-hidden="true"
		xmlns="http://www.w3.org/2000/svg"
	>
		<g class="m-five">
			<g>
				<path
					d="M28 84 L24 104 M54 84 L60 104"
					stroke="#334155"
					stroke-width="7"
					stroke-linecap="round"
				/>
				<path
					d="M22 56 Q40 48 58 56 L60 86 L20 86 Z"
					fill="#f59e0b"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linejoin="round"
				/>
				<path
					d="M54 60 Q110 52 184 24"
					stroke="#f8cfa6"
					stroke-width="7"
					stroke-linecap="round"
					fill="none"
				/>
				<path
					d="M24 62 Q14 72 16 84"
					stroke="#f8cfa6"
					stroke-width="7"
					stroke-linecap="round"
					fill="none"
				/>
				<circle cx="186" cy="22" r="6" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />

				<circle cx="18" cy="34" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="62" cy="34" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="40" cy="32" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
				<path d="M17 28 Q20 5 40 7 Q62 5 63 29 Q54 18 44 20 Q32 14 17 28Z" fill="#3b2a22" />

				<path
					d="M27 33 Q32 26 37 33"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
				<path
					d="M43 33 Q48 26 53 33"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
				<ellipse cx="26" cy="39" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
				<ellipse cx="54" cy="39" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" /><path
					d="M32 41 Q40 49 48 41"
					fill="#b4443a"
					stroke="#2b2118"
					stroke-width="2"
					stroke-linejoin="round"
				/>
			</g>
			<g transform="translate(380 0) scale(-1 1)">
				<path
					d="M28 84 L24 104 M54 84 L60 104"
					stroke="#334155"
					stroke-width="7"
					stroke-linecap="round"
				/>
				<path
					d="M22 56 Q40 48 58 56 L60 86 L20 86 Z"
					fill="#3b82f6"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linejoin="round"
				/>
				<path
					d="M54 60 Q110 52 184 24"
					stroke="#f8cfa6"
					stroke-width="7"
					stroke-linecap="round"
					fill="none"
				/>
				<path
					d="M24 62 Q14 72 16 84"
					stroke="#f8cfa6"
					stroke-width="7"
					stroke-linecap="round"
					fill="none"
				/>
				<circle cx="186" cy="22" r="6" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />

				<circle cx="18" cy="34" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="62" cy="34" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="40" cy="32" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
				<path d="M17 28 Q20 5 40 7 Q62 5 63 29 Q54 18 44 20 Q32 14 17 28Z" fill="#3b2a22" />

				<path
					d="M27 33 Q32 26 37 33"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
				<path
					d="M43 33 Q48 26 53 33"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
				<ellipse cx="26" cy="39" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
				<ellipse cx="54" cy="39" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" /><path
					d="M32 41 Q40 49 48 41"
					fill="#b4443a"
					stroke="#2b2118"
					stroke-width="2"
					stroke-linejoin="round"
				/>
			</g><path
				class="m-spark"
				d="M190 4 L190 12 M178 8 L183 15 M202 8 L197 15"
				stroke="#f59e0b"
				stroke-width="2.5"
				stroke-linecap="round"
			/>
		</g>
	</svg>
{/if}
{#if slot === 'draw-cheer' && layer === 'front'}
	<svg
		class="mascot-svg"
		viewBox="0 0 150 100"
		width="150"
		height="100"
		aria-hidden="true"
		xmlns="http://www.w3.org/2000/svg"
	>
		<g class="m-five">
			<g transform="translate(4 0)">
				<path
					d="M22 76 L20 94 M42 76 L46 94"
					stroke="#334155"
					stroke-width="7"
					stroke-linecap="round"
				/>
				<path
					d="M16 50 Q32 44 48 50 L50 78 L14 78 Z"
					fill="#f59e0b"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linejoin="round"
				/>
				<path
					d="M18 54 Q8 42 8 28 M46 54 Q58 44 62 30"
					stroke="#f8cfa6"
					stroke-width="7"
					stroke-linecap="round"
					fill="none"
				/>
				<circle cx="8" cy="25" r="6" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" /><circle
					cx="63"
					cy="27"
					r="6"
					fill="#f8cfa6"
					stroke="#2b2118"
					stroke-width="2"
				/>

				<circle cx="10" cy="30" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="54" cy="30" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="32" cy="28" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
				<path d="M9 24 Q12 1 32 3 Q54 1 55 25 Q46 14 36 16 Q24 10 9 24Z" fill="#3b2a22" />

				<path
					d="M19 29 Q24 22 29 29"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
				<path
					d="M35 29 Q40 22 45 29"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
				<ellipse cx="18" cy="35" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
				<ellipse cx="46" cy="35" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" /><path
					d="M24 37 Q32 45 40 37"
					fill="#b4443a"
					stroke="#2b2118"
					stroke-width="2"
					stroke-linejoin="round"
				/>
			</g>
			<g transform="translate(78 0)">
				<path
					d="M22 76 L20 94 M42 76 L46 94"
					stroke="#334155"
					stroke-width="7"
					stroke-linecap="round"
				/>
				<path
					d="M16 50 Q32 44 48 50 L50 78 L14 78 Z"
					fill="#3b82f6"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linejoin="round"
				/>
				<path
					d="M18 54 Q8 42 8 28 M46 54 Q58 44 62 30"
					stroke="#f8cfa6"
					stroke-width="7"
					stroke-linecap="round"
					fill="none"
				/>
				<circle cx="8" cy="25" r="6" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" /><circle
					cx="63"
					cy="27"
					r="6"
					fill="#f8cfa6"
					stroke="#2b2118"
					stroke-width="2"
				/>

				<circle cx="10" cy="30" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="54" cy="30" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
				<circle cx="32" cy="28" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
				<path d="M9 24 Q12 1 32 3 Q54 1 55 25 Q46 14 36 16 Q24 10 9 24Z" fill="#3b2a22" />

				<path
					d="M19 29 Q24 22 29 29"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
				<path
					d="M35 29 Q40 22 45 29"
					fill="none"
					stroke="#2b2118"
					stroke-width="2.5"
					stroke-linecap="round"
				/>
				<ellipse cx="18" cy="35" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
				<ellipse cx="46" cy="35" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" /><path
					d="M24 37 Q32 45 40 37"
					fill="#b4443a"
					stroke="#2b2118"
					stroke-width="2"
					stroke-linejoin="round"
				/>
			</g>
		</g>
	</svg>
{/if}

{#if slot === 'ask-think' && layer === 'front'}
	<svg
		class="mascot-svg"
		viewBox="0 0 140 112"
		width="140"
		height="112"
		aria-hidden="true"
		xmlns="http://www.w3.org/2000/svg"
	>
		<g class="m-think">
			<path
				d="M52 94 L48 108 M86 94 L92 108"
				stroke="#334155"
				stroke-width="7"
				stroke-linecap="round"
			/>
			<path
				d="M46 62 Q70 54 94 62 L96 96 L44 96 Z"
				fill="#f59e0b"
				stroke="#2b2118"
				stroke-width="2.5"
				stroke-linejoin="round"
			/>
			<path
				d="M48 68 Q34 78 36 90"
				stroke="#f8cfa6"
				stroke-width="7"
				stroke-linecap="round"
				fill="none"
			/>
			<circle cx="36" cy="92" r="6" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
			<path
				d="M92 66 Q112 58 108 36 Q104 24 92 28"
				stroke="#f8cfa6"
				stroke-width="7"
				stroke-linecap="round"
				fill="none"
			/>
			<circle cx="90" cy="26" r="6.5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />

			<circle cx="48" cy="40" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
			<circle cx="92" cy="40" r="5" fill="#f8cfa6" stroke="#2b2118" stroke-width="2" />
			<circle cx="70" cy="38" r="23" fill="#f8cfa6" stroke="#2b2118" stroke-width="2.5" />
			<path d="M47 34 Q50 11 70 13 Q92 11 93 35 Q84 24 74 26 Q62 20 47 34Z" fill="#3b2a22" />

			<circle cx="61" cy="38" r="3" fill="#2b2118" />
			<circle cx="79" cy="36" r="3" fill="#2b2118" />
			<path
				d="M55 30 Q61 26 67 30"
				fill="none"
				stroke="#2b2118"
				stroke-width="2.2"
				stroke-linecap="round"
			/>
			<path
				d="M74 28 Q80 24 86 29"
				fill="none"
				stroke="#2b2118"
				stroke-width="2.2"
				stroke-linecap="round"
			/>
			<ellipse cx="56" cy="45" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
			<ellipse cx="84" cy="45" rx="4" ry="2.5" fill="#f49a8a" opacity=".7" />
			<ellipse cx="70" cy="49" rx="4.5" ry="5.5" fill="#b4443a" stroke="#2b2118" stroke-width="2" />
			<text
				x="112"
				y="22"
				font-size="22"
				font-weight="800"
				fill="#0f766e"
				font-family="system-ui, sans-serif"
			>
				?
			</text>
		</g>
	</svg>
{/if}
