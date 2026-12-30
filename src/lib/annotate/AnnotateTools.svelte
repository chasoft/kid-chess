<script lang="ts">
	import { t } from '#lib/i18n/index.svelte.js';
	import Icon from '#lib/components/Icon.svelte';
	import { MARKS, NOTE_COLORS, type Mark, type NoteColor } from './model.js';

	let {
		color = $bindable(),
		mark = $bindable(),
		canUndo,
		canClear,
		onundo,
		onclear
	}: {
		color: NoteColor;
		mark: Mark | null;
		canUndo: boolean;
		canClear: boolean;
		onundo: () => void;
		onclear: () => void;
	} = $props();

	const GLYPH: Record<Mark, string> = {
		circle: '○',
		star: '★',
		check: '✓',
		cross: '✕',
		bang: '!',
		question: '?',
		'1': '1',
		'2': '2',
		'3': '3'
	};
</script>

<div class="note-tools" data-testid="note-tools" role="toolbar" aria-label={t('note.title')}>
	<div class="group colors" role="group" aria-label={t('note.color')}>
		{#each NOTE_COLORS as c (c)}
			<button
				type="button"
				class="tool swatch"
				data-testid={'note-color-' + c}
				data-color={c}
				aria-pressed={color === c}
				aria-label={t(('note.color.' + c) as 'note.color')}
				onclick={() => (color = c)}
			></button>
		{/each}
	</div>
	<div class="group marks" role="group" aria-label={t('note.marks')}>
		{#each MARKS as m (m)}
			<button
				type="button"
				class="tool glyph"
				data-testid={'note-mark-' + m}
				aria-pressed={mark === m}
				aria-label={t(('note.mark.' + m) as 'note.marks')}
				onclick={() => (mark = mark === m ? null : m)}
			>
				{#if m === 'circle'}
					<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
						<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.6" />
					</svg>
				{:else}
					{GLYPH[m]}
				{/if}
			</button>
		{/each}
	</div>
	<div class="group actions">
		<button
			type="button"
			class="tool text"
			data-testid="note-undo"
			aria-label={t('note.undo')}
			title={t('note.undo')}
			disabled={!canUndo}
			onclick={onundo}
		>
			<span class="label">{t('note.undo')}</span>
			<span class="ico" aria-hidden="true"><Icon name="undo" size={18} /></span>
		</button>
		<button
			type="button"
			class="tool text"
			data-testid="note-clear"
			aria-label={t('note.clear')}
			title={t('note.clear')}
			disabled={!canClear}
			onclick={onclear}
		>
			<span class="label">{t('note.clear')}</span>
			<span class="ico" aria-hidden="true">
				<svg
					viewBox="0 0 24 24"
					width="18"
					height="18"
					fill="none"
					stroke="currentColor"
					stroke-width="2.2"
					stroke-linecap="round"
					stroke-linejoin="round"
				>
					<path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />
				</svg>
			</span>
		</button>
	</div>
	<p class="shortcuts">{t('note.shortcuts')}</p>
</div>

<style>
	.note-tools {
		display: flex;
		flex-direction: column;
		gap: 8px;
		width: 100%;
		flex-shrink: 0;
	}
	.group {
		display: grid;
		gap: 6px;
	}
	.colors {
		grid-template-columns: repeat(4, minmax(0, 1fr));
	}
	.marks {
		grid-template-columns: repeat(3, minmax(0, 1fr));
	}
	.actions {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
	.tool {
		min-width: 0;
		height: 44px;
		padding: 0;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface);
		color: var(--text);
		cursor: pointer;
		display: inline-flex;
		align-items: center;
		justify-content: center;
	}
	.tool[aria-pressed='true'] {
		border-color: var(--text);
		box-shadow: inset 0 0 0 2px var(--text);
	}
	.tool:disabled {
		opacity: 0.45;
		cursor: default;
	}
	.swatch::before {
		content: '';
		width: 24px;
		height: 24px;
		border-radius: 4px;
		background: var(--sw);
		border: 1px solid rgba(0, 0, 0, 0.25);
	}
	.swatch[data-color='green'] {
		--sw: #16a34a;
	}
	.swatch[data-color='red'] {
		--sw: #e11d48;
	}
	.swatch[data-color='blue'] {
		--sw: #2563eb;
	}
	.swatch[data-color='yellow'] {
		--sw: #f59e0b;
	}
	.glyph {
		font-size: 20px;
		font-weight: 800;
		line-height: 1;
	}
	.text {
		padding: 0 10px;
		font-size: 13px;
		font-weight: 700;
	}
	.ico {
		display: none;
	}

	.shortcuts {
		margin: 0;
		color: var(--muted);
		font-size: 12px;
		line-height: 1.4;
	}
	/* Phone/portrait: the panel sits below the board, so keep it to two rows. */
	@media (max-width: 899px) {
		.shortcuts {
			display: none;
		}
		.note-tools {
			display: grid;
			grid-template-columns: repeat(4, minmax(0, 1fr)) repeat(2, minmax(0, 1.6fr));
			gap: 4px;
		}
		.colors {
			grid-row: 1;
			grid-column: 1 / 5;
			gap: 4px;
		}
		.actions {
			grid-row: 1;
			grid-column: 5 / 7;
			gap: 4px;
		}
		.marks {
			grid-row: 2;
			grid-column: 1 / 7;
			grid-template-columns: repeat(9, minmax(0, 1fr));
			gap: 4px;
		}
		.tool {
			height: 40px;
		}
		.text {
			padding: 0 4px;
			font-size: 12px;
		}
		.label {
			display: none;
		}
		.ico {
			display: inline-flex;
		}
	}
</style>
