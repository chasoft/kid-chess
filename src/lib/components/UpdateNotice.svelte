<script lang="ts">
	import { version } from '$app/env';
	import { pwa } from '#lib/pwa.svelte.js';
	import { config, setConfig } from '#lib/url-config.svelte.js';
	import { app } from '#lib/app.svelte.js';
	import FlagIcon from '#lib/components/FlagIcon.svelte';
	import { t, i18n } from '#lib/i18n/index.svelte.js';
	import Icon from '#lib/components/Icon.svelte';
	import { versionDiff } from '#lib/version-diff.js';
	import type { IconName } from '#lib/components/Icon.svelte';

	let { where }: { where: 'phone' | 'desktop' } = $props();
	let open = $state(false);
	let root: HTMLDivElement | undefined = $state();

	function toggle() {
		open = !open;
	}

	function later() {
		open = false;
	}

	function switchLanguage() {
		const next = i18n.locale === 'vi' ? 'en' : 'vi';
		void setConfig({ lang: next });
		const id = app.active?.id;
		if (id) void app.update(id, { locale: next });
	}

	function onWindow(event: PointerEvent) {
		if (open && root && !root.contains(event.target as Node)) open = false;
	}

	function onKey(event: KeyboardEvent) {
		if (open && event.key === 'Escape') open = false;
	}

	type Note = { icon: IconName; en: string; vi: string };
	let notes = $state<Note[]>([]);

	$effect(() => {
		if (!pwa.waiting) {
			notes = [];
			return;
		}
		const next = pwa.nextVersion?.version;
		let cancelled = false;
		fetch('/version.json', { cache: 'no-store' })
			.then((res) => (res.ok ? res.json() : null))
			.then((body: { version?: string; notes?: Note[] } | null) => {
				if (cancelled || !body) return;
				if (next && body.version !== next) return;
				notes = Array.isArray(body.notes) ? body.notes.slice(0, 3) : [];
			})
			.catch(() => {
				if (!cancelled) notes = [];
			});
		return () => {
			cancelled = true;
		};
	});

	const diff = $derived(versionDiff(version, pwa.nextVersion?.version ?? version));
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
				<rect x="3" y="10" width="18" height="11" rx="2" fill="#ffffff" />
				<rect x="2" y="7" width="20" height="4.5" rx="1.4" fill="#ffffff" />
				<rect x="10.6" y="7" width="2.8" height="14" fill="#c2410c" />
				<path
					d="M12 7C9.5 7 7 6.4 7 4.6 7 3.2 8.8 2.8 10 3.8c1 .8 1.6 2 2 3.2 0.4-1.2 1-2.4 2-3.2 1.2-1 3-.6 3 .8C17 6.4 14.5 7 12 7Z"
					fill="#ffedd5"
				/>
				<path d="m20.2 1 .6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6Z" fill="#ffffff" />
			</svg>
			{#if where === 'desktop'}<span class="notice-label">{t('update.rail')}</span>{/if}
			<span class="notice-dot" aria-hidden="true"></span>
		</button>
		{#if open}
			<div
				class="dialog-shell popover"
				role="dialog"
				aria-label={t('update.availableTitle')}
				data-testid="update-popover"
			>
				<div class="popover-head">
					<svg class="gift" viewBox="0 0 24 24" width="44" height="44" aria-hidden="true">
						<rect x="3" y="10" width="18" height="11" rx="2" fill="#ffffff" />
						<rect x="2" y="7" width="20" height="4.5" rx="1.4" fill="#ffffff" />
						<rect x="10.6" y="7" width="2.8" height="14" fill="#c2410c" />
						<path
							d="M12 7C9.5 7 7 6.4 7 4.6 7 3.2 8.8 2.8 10 3.8c1 .8 1.6 2 2 3.2 0.4-1.2 1-2.4 2-3.2 1.2-1 3-.6 3 .8C17 6.4 14.5 7 12 7Z"
							fill="#ffedd5"
						/>
						<path d="m20.2 1 .6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6Z" fill="#ffffff" />
					</svg>
					<p class="title">{t('update.availableTitle')}</p>
					<button
						type="button"
						class="btn-icon lang-toggle"
						data-testid="update-language"
						aria-label={i18n.locale === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt'}
						title={i18n.locale === 'vi' ? 'Switch to English' : 'Chuyển sang tiếng Việt'}
						onclick={switchLanguage}
					>
						<FlagIcon locale={i18n.locale} size={17} />
					</button>
				</div>
				<div class="popover-body">
					<div class="versions">
						<span class="badge old" title={version} data-testid="update-current">
							{#if diff.prefix}<span class="same">{diff.prefix}</span>{/if}<span class="changed">
								{diff.changed}
							</span>
						</span>
						{#if pwa.nextVersion}
							<span class="arrow" aria-hidden="true">→</span>
							<span class="badge new" title={pwa.nextVersion.version} data-testid="update-next">
								{diff.next}
							</span>
						{/if}
					</div>
					{#if notes.length}
						<div class="whats-new" data-testid="update-notes">
							<p class="whats-new-title">{t('update.whatsNew')}</p>
							<ul>
								{#each notes as note (note.en)}
									<li>
										<Icon name={note.icon} size={16} />
										<span>{i18n.locale === 'vi' ? note.vi : note.en}</span>
									</li>
								{/each}
							</ul>
						</div>
					{/if}
					{#if pwa.applying}<p data-testid="update-applying">{t('update.applying')}</p>{/if}
					<div class="actions">
						<button type="button" class="btn" data-testid="update-later" onclick={later}>
							{t('update.later')}
						</button>
						<button
							type="button"
							class="btn btn-primary"
							data-testid="update-now"
							disabled={pwa.applying}
							onclick={() => void pwa.updateNow()}
						>
							{t('update.now')}
						</button>
					</div>
					<p class="next-note">
						{config.updates === 'press' ? t('update.onlyPressed') : t('update.nextOpen')}
					</p>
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
		border: 1px solid #9a3412;
		border-radius: 6px;
		background: #c2410c;
		color: #ffffff;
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
		border: 2px solid #ffffff;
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
			border: 1px solid #9a3412;
			border-radius: var(--rail-foot-radius);
			background: #c2410c;
			box-shadow: var(--shadow);
			font: inherit;
		}
		.desktop .notice-icon:hover {
			background: #9a3412;
		}
		.notice-label {
			max-width: 100%;
			font-size: 12px;
			font-weight: 700;
			line-height: 1.15;
			text-align: center;
			color: #ffffff;
		}
	}
	.popover {
		position: absolute;
		--dialog-width: min(320px, calc(100vw - 16px));
		width: var(--dialog-width);
		max-height: calc(100dvh - 16px);
		overflow: auto;
		padding: 0;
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
	.popover-head {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 14px 16px;
		background: color-mix(in srgb, #c2410c 16%, var(--surface));
		border-bottom: 1px solid color-mix(in srgb, #c2410c 22%, var(--border));
	}
	.lang-toggle {
		margin-left: auto;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		border: 0;
		background: transparent;
		border-radius: 6px;
	}
	.lang-toggle :global(.flag) {
		border-radius: 4px;
		box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.18);
	}
	.gift {
		display: block;
		flex: none;
		padding: 6px;
		border-radius: 8px;
		background: #c2410c;
		box-sizing: content-box;
		transform-origin: 50% 80%;
		animation: gift-wiggle 2.4s ease-in-out infinite;
	}
	@keyframes gift-wiggle {
		0%,
		70%,
		100% {
			transform: rotate(0deg);
		}
		76% {
			transform: rotate(-8deg);
		}
		82% {
			transform: rotate(7deg);
		}
		88% {
			transform: rotate(-4deg);
		}
		94% {
			transform: rotate(2deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.gift {
			animation: none;
		}
	}
	.title {
		margin: 0;
		font-size: 18px;
		font-weight: 800;
	}
	.popover-body {
		display: flex;
		flex-direction: column;
		justify-content: center;
		flex: 1;
		min-height: 0;
		padding: 12px 14px 12px;
	}
	.versions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: center;
		gap: 8px;
		margin-bottom: 10px;
	}
	.badge {
		display: inline-flex;
		align-items: center;
		min-height: 28px;
		padding: 0 10px;
		border-radius: 6px;
		font-weight: 800;
		font-variant-numeric: tabular-nums;
	}
	.badge.old {
		background: var(--surface-2);
		color: var(--muted);
		border: 1px solid var(--border);
	}
	.badge.old .changed {
		color: var(--accent);
		font-weight: 800;
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	.badge.new {
		background: var(--accent);
		color: var(--accent-text);
	}
	.arrow {
		color: var(--muted);
		font-weight: 800;
	}
	.whats-new {
		margin: 0 0 10px;
	}
	.whats-new-title {
		margin: 0 0 6px;
		font-size: 12px;
		font-weight: 800;
		color: var(--muted);
	}
	.whats-new ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.whats-new li {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		font-weight: 700;
		line-height: 1.3;
	}
	.whats-new li :global(svg) {
		margin-top: 1px;
		color: var(--accent);
	}
	.actions {
		display: flex;
		gap: 8px;
		margin-top: 4px;
	}
	.actions .btn {
		flex: 1;
	}
	.next-note {
		margin: 8px 0 0;
		font-size: 12px;
		color: var(--muted);
		text-align: center;
	}
</style>
