<script lang="ts">
	import { onDestroy } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import Icon from '#lib/components/Icon.svelte';
	import PinPad from '#lib/components/PinPad.svelte';
	import ProfileList from '#lib/components/ProfileList.svelte';
	import { app } from '#lib/app.svelte.js';
	import { trapDialog } from '#lib/dialog.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
	import { pinFade, pinRise } from '#lib/pinMotion.js';
	import { profileMenu } from '#lib/profile-menu.svelte.js';
	import { keepParams, resetConfigParams } from '#lib/url-config.svelte.js';
	import type { Profile } from '#lib/types.js';

	let pending = $state<Profile | null>(null);
	let error = $state<MessageKey | ''>('');
	let panel: HTMLDivElement | undefined = $state();

	function close() {
		pending = null;
		error = '';
		profileMenu.close();
	}

	/** Escape and the backdrop step back from the PIN pad first. */
	function back() {
		if (pending) pending = null;
		else close();
	}

	function switchTo(id: string) {
		app.switchTo(id);
		close();
		void resetConfigParams();
	}

	function pick(p: Profile) {
		if (p.id === app.activeId) return close();
		if (p.pinHash && !app.unlocked.includes(p.id)) {
			pending = p;
			error = '';
			// The picked row is about to go away; keep focus in the dialog.
			panel?.focus();
			return;
		}
		switchTo(p.id);
	}

	function pickGuest() {
		if (app.guest) return close();
		app.playAsGuest();
		close();
		void resetConfigParams();
	}

	async function confirm(pin: string) {
		if (!pending) return;
		const id = pending.id;
		if (await app.unlock(id, pin)) switchTo(id);
		else error = 'lock.wrongPin';
	}

	afterNavigate(close);
	onDestroy(close);
</script>

{#if profileMenu.anchor}
	<div
		class="modal-backdrop switch-backdrop"
		role="presentation"
		transition:pinFade
		onclick={(e) => {
			if (e.target === e.currentTarget) close();
		}}
	>
		<div
			bind:this={panel}
			class="modal-panel switch-panel"
			style:--anchor-top="{profileMenu.anchor.bottom + 6}px"
			style:--anchor-right="{window.innerWidth - profileMenu.anchor.right}px"
			transition:pinRise
			role="dialog"
			aria-modal="true"
			aria-label={pending ? t('profiles.pinFor', { name: pending.name }) : t('switcher.title')}
			data-testid="profile-switcher"
			use:trapDialog={{ close: back, containerFocus: true }}
		>
			<div class="switch-body">
				{#if pending}
					<PinPad
						title={t('profiles.pinFor', { name: pending.name })}
						avatar={pending.avatar}
						error={error ? t(error) : ''}
						oncomplete={confirm}
						oncancel={back}
					/>
				{:else}
					<h2>{t('switcher.title')}</h2>
					<ProfileList onpick={pick} onguest={pickGuest} />
					<!-- eslint-disable svelte/no-navigation-without-resolve -->
					<div class="switch-actions">
						<a
							class="btn"
							data-testid="switcher-new"
							href={keepParams(resolve('/profiles'))}
							onclick={() => profileMenu.requestCreate()}
						>
							<Icon name="plus" size={15} />
							<span>{t('profiles.new')}</span>
						</a>
						<a class="btn" data-testid="switcher-manage" href={keepParams(resolve('/profiles'))}>
							<Icon name="users" size={15} />
							<span>{t('switcher.manage')}</span>
						</a>
					</div>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				{/if}
			</div>
		</div>
	</div>
{/if}

<style>
	.switch-panel {
		max-width: 340px;
	}
	.switch-body {
		min-height: 0;
		overflow-y: auto;
		padding: 16px;
	}
	h2 {
		margin: 0 0 10px;
		font-size: 17px;
		font-weight: 800;
	}
	.switch-actions {
		display: flex;
		gap: 8px;
		margin-top: 12px;
	}
	.switch-actions .btn {
		flex: 1;
		justify-content: center;
		text-decoration: none;
	}
	/* Phones and narrow windows: a bottom sheet, within reach of a thumb. */
	@media (max-width: 899px) {
		.switch-backdrop {
			place-items: end center;
			padding: 0;
		}
		.switch-panel {
			max-width: 480px;
			max-height: 85dvh;
			border-radius: 16px 16px 0 0;
		}
		.switch-body {
			padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
		}
	}
	/* Desktop: a dropdown under the chip. */
	@media (min-width: 900px) {
		.switch-backdrop {
			background: rgba(15, 23, 42, 0.2);
		}
		.switch-panel {
			position: fixed;
			top: var(--anchor-top);
			right: var(--anchor-right);
			width: 320px;
			max-height: calc(100dvh - var(--anchor-top) - 12px);
		}
	}
</style>
