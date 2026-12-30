<script lang="ts">
	import { version } from '$app/env';
	import { pwa } from '#lib/pwa.svelte.js';
	import { config } from '#lib/url-config.svelte.js';
	import { t } from '#lib/i18n/index.svelte.js';

	let { where }: { where: 'phone' | 'desktop' } = $props();
	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();

	function toggle() {
		open = !open;
	}

	function later() {
		open = false;
	}

	function onWindow(event: PointerEvent) {
		if (open && root && !root.contains(event.target as Node)) open = false;
	}

	function onKey(event: KeyboardEvent) {
		if (open && event.key === 'Escape') open = false;
	}

	function builtTime(iso: string): string {
		if (!iso) return '';
		const d = new Date(iso);
		if (Number.isNaN(d.getTime())) return '';
		return new Intl.DateTimeFormat('vi-VN', {
			timeZone: 'Asia/Saigon',
			day: '2-digit',
			month: '2-digit',
			year: 'numeric',
			hour: '2-digit',
			minute: '2-digit',
			hour12: false
		}).format(d);
	}
</script>

<svelte:window onpointerdown={onWindow} onkeydown={onKey} />

{#if pwa.waiting}
	<div class={['update-notice', where]} bind:this={root}>
		<button
			type="button"
			class="notice-icon"
			data-testid="update-icon"
			aria-label={t('update.available')}
			aria-expanded={open}
			onclick={toggle}
		>
			<svg class="notice-art" viewBox="0 0 24 24" width="28" height="28" aria-hidden="true">
				<!-- gift with a sparkle: something new -->
				<rect x="3" y="10" width="18" height="11" rx="2" fill="#f97316" />
				<rect x="2" y="7" width="20" height="4.5" rx="1.4" fill="#fb923c" />
				<rect x="10.6" y="7" width="2.8" height="14" fill="#fde68a" />
				<path
					d="M12 7C9.5 7 7 6.4 7 4.6 7 3.2 8.8 2.8 10 3.8c1 .8 1.6 2 2 3.2 0.4-1.2 1-2.4 2-3.2 1.2-1 3-.6 3 .8C17 6.4 14.5 7 12 7Z"
					fill="#fbbf24"
				/>
				<path d="m20.2 1 .6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6Z" fill="#facc15" />
			</svg>
			{#if where === 'desktop'}<span class="notice-label">{t('update.rail')}</span>{/if}
			<span class="notice-dot" aria-hidden="true"></span>
		</button>
		{#if open}
			<div
				class="popover"
				role="dialog"
				aria-label={t('update.available')}
				data-testid="update-popover"
			>
				<p class="title">{t('update.available')}</p>
				{#if pwa.nextVersion}
					<p data-testid="update-next">
						{t('update.newVersion', { version: pwa.nextVersion.version })}
						{#if builtTime(pwa.nextVersion.builtAt)}<span>
								· {builtTime(pwa.nextVersion.builtAt)}
							</span>{/if}
					</p>
				{/if}
				<p>{t('update.currentVersion', { version })}</p>
				<p>{config.updates === 'press' ? t('update.onlyPressed') : t('update.nextOpen')}</p>
				{#if pwa.applying}<p data-testid="update-applying">{t('update.applying')}</p>{/if}
				<div class="actions">
					<button type="button" data-testid="update-later" onclick={later}>
						{t('update.later')}
					</button>
					<button
						type="button"
						class="primary"
						data-testid="update-now"
						disabled={pwa.applying}
						onclick={() => void pwa.updateNow()}
					>
						{t('update.now')}
					</button>
				</div>
			</div>
		{/if}
	</div>
{/if}

<style>
	.update-notice {
		position: absolute;
		z-index: 40;
	}
	.update-notice.desktop {
		display: none;
	}
	@media (min-width: 900px) {
		.update-notice.phone {
			display: none;
		}
		.update-notice.desktop {
			display: block;
		}
	}
	.update-notice.phone {
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
	}
	.update-notice.desktop {
		position: relative;
		align-self: center;
	}
	.notice-icon {
		position: relative;
		width: 40px;
		height: 40px;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 1px solid var(--accent);
		border-radius: 6px;
		background: var(--accent-soft);
		color: var(--text);
		padding: 0;
	}
	.notice-art {
		display: block;
		flex-shrink: 0;
	}
	.notice-dot {
		position: absolute;
		top: -4px;
		right: -4px;
		width: 11px;
		height: 11px;
		border-radius: 50%;
		background: #ef4444;
		border: 2px solid var(--rail, var(--surface));
		box-sizing: content-box;
		animation: notice-beat 1.4s ease-in-out infinite;
	}
	@keyframes notice-beat {
		0%,
		100% {
			transform: scale(1);
			opacity: 1;
		}
		14% {
			transform: scale(1.35);
			opacity: 0.85;
		}
		28% {
			transform: scale(1);
			opacity: 1;
		}
		42% {
			transform: scale(1.25);
			opacity: 0.9;
		}
		56% {
			transform: scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.notice-dot {
			animation: none;
		}
	}
	@media (min-width: 900px) {
		/* Same box as the profile button below it (shared vars on .rail). */
		.desktop .notice-icon {
			width: var(--rail-foot-w);
			height: var(--rail-foot-h);
			flex-direction: column;
			gap: 3px;
			padding: 6px 3px;
			border: 1px solid var(--border);
			border-radius: var(--rail-foot-radius);
			background: var(--surface);
			box-shadow: var(--shadow);
			font: inherit;
		}
		.desktop .notice-icon:hover {
			border-color: var(--accent);
		}
		.notice-label {
			max-width: 100%;
			font-size: 12px;
			font-weight: 700;
			line-height: 1.15;
			text-align: center;
			color: var(--text);
		}
	}
	.popover {
		position: absolute;
		width: min(300px, calc(100vw - 16px));
		padding: 12px;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: var(--surface);
		color: var(--text);
		box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
		font-size: 13px;
		z-index: 60;
	}
	.phone .popover {
		top: calc(100% + 6px);
		left: 50%;
		transform: translateX(-50%);
	}
	.desktop .popover {
		left: calc(100% + 8px);
		bottom: 0;
	}
	.popover p {
		margin: 0 0 6px;
	}
	.title {
		font-weight: 800;
	}
	.actions {
		display: flex;
		gap: 8px;
		margin-top: 8px;
	}
	.actions button {
		flex: 1;
		min-height: 40px;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background: var(--surface-2);
		color: inherit;
		font: inherit;
		font-weight: 700;
	}
	.actions .primary {
		border-color: var(--accent);
		background: var(--accent-soft);
	}
</style>
