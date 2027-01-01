<script lang="ts">
	import type { Snippet } from 'svelte';
	import { GAMES, SETTING_GAMES, type SettingId } from '#lib/game/catalog.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let {
		label,
		hint,
		setting,
		checked,
		disabled = false,
		testid,
		onchange,
		lead
	}: {
		label: string;
		hint?: string;
		/** Lists the games this option applies to under the label. */
		setting?: SettingId;
		checked: boolean;
		disabled?: boolean;
		testid: string;
		onchange: (checked: boolean) => void;
		lead?: Snippet;
	} = $props();

	const id = $props.id();

	const games = $derived.by(() => {
		const spec = setting ? SETTING_GAMES[setting] : 'all';
		if (spec === 'all') return '';
		return GAMES.filter((g) => (spec as readonly string[]).includes(g.type))
			.map((g) => t(g.name))
			.join(' · ');
	});

	const described = $derived(
		[hint && id + '-hint', games && id + '-games'].filter(Boolean).join(' ') || undefined
	);
</script>

<label class="s-row">
	{@render lead?.()}
	<span class="s-label">
		<span id="{id}-label">{label}</span>
		{#if hint}<span class="s-sub" id="{id}-hint">{hint}</span>{/if}
		{#if games}
			<span class="s-sub" id="{id}-games" data-testid="applies-{setting}">{games}</span>
		{/if}
	</span>
	<input
		type="checkbox"
		role="switch"
		data-testid={testid}
		{checked}
		{disabled}
		aria-labelledby="{id}-label"
		aria-describedby={described}
		onchange={(e) => onchange(e.currentTarget.checked)}
	/>
</label>

<style>
	input {
		appearance: none;
		position: relative;
		flex: none;
		width: 44px;
		height: 26px;
		margin: 0;
		border-radius: 13px;
		background: var(--border-strong);
		cursor: pointer;
		transition: background 120ms ease;
	}
	input::after {
		content: '';
		position: absolute;
		top: 2px;
		left: 2px;
		width: 22px;
		height: 22px;
		border-radius: 50%;
		background: #fff;
		box-shadow: 0 1px 3px rgba(0, 0, 0, 0.3);
		transition: transform 120ms ease;
	}
	input:checked {
		background: var(--accent);
	}
	input:checked::after {
		transform: translateX(18px);
	}
	input:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}
</style>
