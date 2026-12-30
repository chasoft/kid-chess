<script lang="ts">
	import { PIN_LENGTH } from '#lib/pin.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		title = undefined,
		error = '',
		oncomplete,
		oncancel,
		avatar = undefined,
		color = undefined
	}: {
		title?: string;
		error?: string;
		oncomplete: (pin: string) => void;
		oncancel?: () => void;
		avatar?: string;
		color?: string;
	} = $props();

	let digits = $state('');
	let shake = $state(false);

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

	function digitOf(event: KeyboardEvent): string | null {
		if (/^\d$/.test(event.key)) return event.key;
		// Vietnamese input methods (fcitx5) report key "Process" or "Unidentified"; the code still names the key.
		const m = /^(?:Digit|Numpad)(\d)$/.exec(event.code);
		return m ? m[1] : null;
	}

	function onkeydown(event: KeyboardEvent) {
		if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
		const digit = digitOf(event);
		if (digit !== null) press(digit);
		else if (event.key === 'Backspace') backspace();
		else if (event.key === 'Escape') oncancel?.();
		else if (
			(event.key === 'Enter' || event.key === ' ') &&
			event.target instanceof HTMLElement &&
			event.target.classList.contains('key')
		) {
			// A key clicked earlier must not be pressed again by Enter or Space.
			event.preventDefault();
		}
	}
</script>

<svelte:window {onkeydown} />

<div class="pinpad" style:--pin={color} role="group" aria-label={title ?? t('pin.enter')}>
	{#if avatar}<div class="pin-avatar" aria-hidden="true">{avatar}</div>{/if}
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
			<button
				type="button"
				tabindex="-1"
				class="key"
				data-testid="pin-{d}"
				onclick={(e) => {
					(e.currentTarget as HTMLElement).blur();
					press(d);
				}}
			>
				{d}
			</button>
		{/each}
		{#if oncancel}
			<button
				type="button"
				tabindex="-1"
				class="key key-alt"
				onclick={(e) => {
					(e.currentTarget as HTMLElement).blur();
					oncancel?.();
				}}
			>
				{t('pin.cancel')}
			</button>
		{:else}
			<span></span>
		{/if}
		<button
			type="button"
			tabindex="-1"
			class="key"
			data-testid="pin-0"
			onclick={(e) => {
				(e.currentTarget as HTMLElement).blur();
				press('0');
			}}
		>
			0
		</button>
		<button
			type="button"
			tabindex="-1"
			class="key key-alt"
			aria-label={t('pin.delete')}
			onclick={(e) => {
				(e.currentTarget as HTMLElement).blur();
				backspace();
			}}
		>
			⌫
		</button>
	</div>
</div>

<style>
	.pin-avatar {
		width: 84px;
		height: 84px;
		border-radius: 10px;
		display: grid;
		place-items: center;
		font-size: 52px;
		line-height: 1;
		margin-bottom: 10px;
		background: color-mix(in srgb, var(--pin, var(--accent)) 16%, var(--surface));
		border: 2px solid color-mix(in srgb, var(--pin, var(--accent)) 45%, transparent);
	}
	.pinpad:focus {
		outline: none;
	}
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
		background: var(--pin, var(--accent));
		border-color: var(--pin, var(--accent));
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
		border-radius: 6px;
		border: 1px solid color-mix(in srgb, var(--pin, var(--accent)) 28%, var(--border));
		background: color-mix(in srgb, var(--pin, var(--accent)) 12%, var(--surface));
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
