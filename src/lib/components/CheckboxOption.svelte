<script lang="ts">
	let {
		label,
		hint,
		checked = $bindable(false),
		onchange,
		testid,
		type = 'checkbox',
		name,
		value
	}: {
		label: string;
		hint?: string;
		checked?: boolean;
		onchange?: (checked: boolean) => void;
		testid?: string;
		type?: 'checkbox' | 'radio';
		name?: string;
		value?: string;
	} = $props();

	const id = $props.id();
</script>

<label class={['checkbox-option', { explained: !!hint }]}>
	<input
		{type}
		{name}
		{value}
		data-testid={testid}
		{checked}
		aria-labelledby={id + '-label'}
		aria-describedby={hint ? id + '-hint' : undefined}
		onchange={(e) => {
			checked = e.currentTarget.checked;
			onchange?.(checked);
		}}
	/>
	<span class="option-text">
		<span id={id + '-label'}>{label}</span>
		{#if hint}<span class="option-hint" id={id + '-hint'}>{hint}</span>{/if}
	</span>
</label>

<style>
	.checkbox-option {
		display: flex;
		align-items: center;
		gap: 8px;
		min-height: var(--btn-height-touch);
		padding: 5px 0;
		border-radius: 4px;
		font-size: 14px;
		font-weight: 500;
		line-height: 20px;
		color: var(--text);
		cursor: pointer;
		touch-action: manipulation;
	}
	.explained {
		align-items: flex-start;
	}
	input {
		appearance: none;
		width: 20px;
		height: 20px;
		margin: 0;
		border: 1.5px solid var(--border-strong);
		border-radius: 4px;
		background: var(--surface);
		display: grid;
		place-items: center;
		flex: none;
		cursor: pointer;
		transition:
			background 120ms ease,
			border-color 120ms ease;
	}
	input:checked {
		background: var(--accent);
		border-color: var(--accent);
	}
	input:checked::after {
		content: '';
		width: 5px;
		height: 10px;
		border: solid var(--accent-text);
		border-width: 0 2px 2px 0;
		transform: rotate(45deg) translate(-1px, -1px);
	}
	input[type='radio'] {
		border-radius: 50%;
	}
	input[type='radio']:checked::after {
		width: 8px;
		height: 8px;
		border: 0;
		border-radius: 50%;
		background: var(--accent-text);
		transform: none;
	}
	@media (hover: hover) {
		.checkbox-option:hover input:not(:checked) {
			border-color: var(--accent);
		}
	}
	input:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.option-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.option-hint {
		font-size: 12.5px;
		font-weight: 400;
		line-height: 1.4;
		color: var(--muted);
	}
</style>
