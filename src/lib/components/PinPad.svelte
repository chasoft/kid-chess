<script lang="ts">
	import { PIN_LENGTH } from '#lib/pin.js';
	import { onMount } from 'svelte';
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		title = undefined,
		error = '',
		oncomplete,
		oncancel
	}: {
		title?: string;
		error?: string;
		oncomplete: (pin: string) => void;
		oncancel?: () => void;
	} = $props();

	let digits = $state('');
	let padEl: HTMLDivElement | undefined = $state();
	let shake = $state(false);

	onMount(() => {
		padEl?.querySelector<HTMLElement>('button')?.focus();
	});

	$effect(() => {
		if (!error) return;
		shake = false;
		const id = requestAnimationFrame(() => (shake = true));
		return () => cancelAnimationFrame(id);
	});

	function press(d: string) {
		if (digits.length >= PIN_LENGTH) return;
		digits += d;
		if (digits.length === PIN_LENGTH) {
			const pin = digits;
			setTimeout(() => {
				oncomplete(pin);
				digits = '';
			}, 120);
		}
	}

	function backspace() {
		digits = digits.slice(0, -1);
	}

	function onkeydown(event: KeyboardEvent) {
		if (/^\d$/.test(event.key)) press(event.key);
		else if (event.key === 'Backspace') backspace();
		else if (event.key === 'Escape') oncancel?.();
	}
</script>

<svelte:window {onkeydown} />

<div class="pinpad" bind:this={padEl} role="group" aria-label={title ?? t('pin.enter')}>
	<p class="pinpad-title">{title ?? t('pin.enter')}</p>
	<div
		class={['dots', { shake }]}
		role="status"
		aria-live="polite"
		aria-label={t('pin.digits', { count: digits.length, total: PIN_LENGTH })}
	>
		{#each Array.from({ length: PIN_LENGTH }), i (i)}
			<span class={['dot', { filled: i < digits.length }]}></span>
		{/each}
	</div>
	{#if error}<p class="pin-error" role="alert">{error}</p>{/if}
	<div class="keys">
		{#each ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as d (d)}
			<button type="button" class="key" data-testid="pin-{d}" onclick={() => press(d)}>{d}</button>
		{/each}
		{#if oncancel}
			<button type="button" class="key key-alt" onclick={oncancel}>{t('pin.cancel')}</button>
		{:else}
			<span></span>
		{/if}
		<button type="button" class="key" data-testid="pin-0" onclick={() => press('0')}>0</button>
		<button type="button" class="key key-alt" aria-label={t('pin.delete')} onclick={backspace}>
			⌫
		</button>
	</div>
</div>

<style>
	.pinpad {
		display: flex;
		flex-direction: column;
		align-items: center;
		width: 100%;
	}
	.pinpad-title {
		margin: 0 0 12px;
		font-size: 16px;
		font-weight: 800;
		text-align: center;
		line-height: 1.3;
	}
	.dots {
		display: flex;
		justify-content: center;
		gap: 12px;
		margin: 4px 0 16px;
	}
	.dot {
		width: 16px;
		height: 16px;
		border-radius: 50%;
		border: 2px solid var(--border-strong);
		background: transparent;
	}
	.dot.filled {
		background: var(--accent);
		border-color: var(--accent);
	}
	.keys {
		display: grid;
		grid-template-columns: repeat(3, minmax(64px, 76px));
		justify-content: center;
		gap: 10px;
		width: 100%;
	}
	.key {
		height: 60px;
		min-height: 56px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--text);
		font-size: 22px;
		font-weight: 800;
	}
	.key:hover {
		background: var(--surface-hover);
	}
	.key:active {
		background: var(--accent-soft);
	}
	.key-alt {
		font-size: 15px;
		font-weight: 700;
		color: var(--muted);
	}
</style>
