<script lang="ts">
	import { PIN_LENGTH } from '#lib/pin.js';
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

<div class="pinpad" role="group" aria-label={title ?? t('pin.enter')}>
	<p class="pinpad-title">{title ?? t('pin.enter')}</p>
	<div
		class="dots"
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
