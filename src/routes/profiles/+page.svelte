<script lang="ts">
	import { pinFade, pinRise } from '#lib/pinMotion.js';
	import { trapDialog } from '#lib/dialog.js';
	import { resetConfigParams } from '#lib/url-config.svelte.js';
	import { app } from '#lib/app.svelte.js';
	import { profileMenu } from '#lib/profile-menu.svelte.js';
	import { onMount } from 'svelte';
	import {
		BackupError,
		backupFileName,
		exportBackup,
		importBackup,
		type MergeSummary
	} from '#lib/backup.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';
	import Icon from '#lib/components/Icon.svelte';
	import GamePicker from '#lib/components/GamePicker.svelte';
	import { watchSegmentFit } from '#lib/fit-segmented.js';
	import PinPad from '#lib/components/PinPad.svelte';
	import { AVATARS, GUEST_AVATAR, type GameType, type Profile } from '#lib/types.js';
	import { GAMES, gameInfo } from '#lib/game/catalog.js';

	let editingId = $state<string | null>(null);
	let creating = $state(false);
	let name = $state('');
	let avatar = $state<string>(AVATARS[0]);
	let preferredGame = $state<GameType>('chess');
	let gameChoice: HTMLDivElement | undefined = $state();
	let gameMeasure: HTMLDivElement | undefined = $state();
	let gameWide = $state(true);

	$effect(() => {
		if (!gameChoice || !gameMeasure) return;
		const box = gameChoice;
		return watchSegmentFit(
			box,
			gameMeasure,
			() => box.clientWidth,
			(wide) => (gameWide = wide)
		);
	});
	let formError = $state<MessageKey | ''>('');

	let pendingSwitch = $state<Profile | null>(null);
	let switchError = $state<MessageKey | ''>('');

	let pinTarget = $state<Profile | null>(null);
	let pinStep = $state<'enter' | 'confirm'>('enter');
	let firstPin = $state('');
	let pinError = $state<MessageKey | ''>('');

	let confirmDelete = $state<string | null>(null);
	type SyncMessage =
		| { kind: 'exported'; profiles: number; games: number }
		| { kind: 'imported'; summary: MergeSummary }
		| null;
	let syncMessage = $state<SyncMessage>(null);
	let syncError = $state<MessageKey | ''>('');
	let syncErrorVersion = $state('');

	const syncText = $derived.by(() => {
		if (!syncMessage) return '';
		if (syncMessage.kind === 'exported')
			return t('profiles.exported', {
				profiles: syncMessage.profiles,
				games: syncMessage.games
			});
		const s = syncMessage.summary;
		const parts = [
			t('profiles.summaryProfiles', {
				added: s.profilesAdded,
				updated: s.profilesUpdated,
				kept: s.profilesKept
			}),
			t('profiles.summaryGames', {
				added: s.gamesAdded,
				updated: s.gamesUpdated,
				kept: s.gamesKept
			})
		];
		if (s.skipped) parts.push(t('profiles.summarySkipped', { count: s.skipped }));
		return t('profiles.imported') + ' ' + parts.join(' · ');
	});

	function backupErrorKey(err: unknown): MessageKey {
		if (!(err instanceof BackupError)) return 'profiles.importFailed';
		if (err.code === 'invalidJson') return 'backup.invalidJson';
		if (err.code === 'version') return 'backup.version';
		if (err.code === 'missing') return 'backup.missing';
		if (err.code === 'empty') return 'backup.empty';
		return 'backup.notBackup';
	}
	let fileInput = $state<HTMLInputElement>();

	function startCreate() {
		creating = true;
		editingId = null;
		name = '';
		avatar = AVATARS[Math.floor(Math.random() * AVATARS.length)];
		preferredGame = 'chess';
		formError = '';
	}

	function startEdit(p: Profile) {
		editingId = p.id;
		creating = false;
		name = p.name;
		avatar = p.avatar;
		preferredGame = p.preferredGame;
		formError = '';
	}

	onMount(() => {
		if (profileMenu.takeCreate()) startCreate();
	});

	async function save() {
		if (!name.trim()) {
			formError = 'profiles.nameRequired';
			return;
		}
		if (creating) await app.create({ name, avatar, preferredGame });
		else if (editingId) await app.update(editingId, { name, avatar, preferredGame });
		creating = false;
		editingId = null;
	}

	function choose(p: Profile) {
		if (p.id === app.activeId) return;
		if (p.pinHash && !app.unlocked.includes(p.id)) {
			pendingSwitch = p;
			switchError = '';
			return;
		}
		app.switchTo(p.id);
		void resetConfigParams();
	}

	/** A guest may only switch or create; saved profiles stay as they are, PIN or not. */
	function playAsGuest() {
		creating = false;
		editingId = null;
		confirmDelete = null;
		syncMessage = null;
		syncError = '';
		app.playAsGuest();
		void resetConfigParams();
	}

	async function confirmSwitch(pin: string) {
		if (!pendingSwitch) return;
		if (await app.unlock(pendingSwitch.id, pin)) {
			app.switchTo(pendingSwitch.id);
			void resetConfigParams();
			pendingSwitch = null;
		} else {
			switchError = 'lock.wrongPin';
		}
	}

	function startPin(p: Profile) {
		pinTarget = p;
		pinStep = 'enter';
		firstPin = '';
		pinError = '';
	}

	async function pinEntered(pin: string) {
		if (!pinTarget) return;
		if (pinStep === 'enter') {
			firstPin = pin;
			pinStep = 'confirm';
			pinError = '';
			return;
		}
		if (pin !== firstPin) {
			pinStep = 'enter';
			pinError = 'profiles.pinMismatch';
			return;
		}
		await app.setPin(pinTarget.id, pin);
		pinTarget = null;
	}

	async function removePin(p: Profile) {
		await app.removePin(p.id);
	}

	async function remove(id: string) {
		await app.remove(id);
		confirmDelete = null;
	}

	async function doExport() {
		syncError = '';
		const backup = await exportBackup();
		const blob = new Blob([JSON.stringify(backup, null, '	')], { type: 'application/json' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = backupFileName();
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
		syncMessage = {
			kind: 'exported',
			profiles: backup.profiles.length,
			games: backup.games.length
		};
	}

	async function doImport(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		syncMessage = null;
		syncError = '';
		try {
			const summary = await importBackup(await file.text());
			await app.refresh();
			if (!app.activeId && app.profiles[0]) app.switchTo(app.profiles[0].id);
			syncMessage = { kind: 'imported', summary };
		} catch (err) {
			syncError = backupErrorKey(err);
			syncErrorVersion =
				err instanceof BackupError
					? typeof err.version === 'number' || typeof err.version === 'string'
						? String(err.version)
						: ''
					: '';
		}
	}
</script>

<svelte:head><title>{t('profiles.title')}</title></svelte:head>

<div class="page-scroll">
	<div class="page-inner">
		<div class="page-header">
			<h1 class="page-title">
				<span class="hi hi-blue"><Icon name="users" size={22} /></span>
				<span>{t('profiles.heading')}</span>
			</h1>
			<div class="header-actions">
				{#if !app.guest}
					<button type="button" class="btn" data-testid="play-as-guest" onclick={playAsGuest}>
						<span aria-hidden="true">{GUEST_AVATAR}</span>
						<span>{t('profiles.playAsGuest')}</span>
					</button>
				{/if}
				<button
					type="button"
					class="btn btn-primary"
					data-testid="new-profile"
					onclick={startCreate}
				>
					<Icon name="plus" size={16} />
					<span>{t('profiles.new')}</span>
				</button>
			</div>
		</div>

		{#if creating || editingId}
			<section class="card" data-testid="profile-form">
				<h2>{creating ? t('profiles.create') : t('profiles.editTitle')}</h2>
				<div class="field">
					<label for="profile-name">{t('profiles.name')}</label>
					<input
						id="profile-name"
						class="input"
						type="text"
						maxlength="24"
						placeholder={t('profiles.namePlaceholder')}
						bind:value={name}
						data-testid="profile-name"
					/>
				</div>
				<div class="field">
					<span id="profile-avatar-label">{t('profiles.avatar')}</span>
					<div class="avatar-grid" role="group" aria-labelledby="profile-avatar-label">
						{#each AVATARS as a (a)}
							<button
								type="button"
								class="avatar-pick"
								aria-pressed={avatar === a}
								onclick={() => (avatar = a)}
							>
								{a}
							</button>
						{/each}
					</div>
				</div>
				<div class="field">
					<span id="profile-game-label">{t('profiles.favoriteGame')}</span>
					<div class="game-choice" bind:this={gameChoice}>
						<div class="game-measure-clip" aria-hidden="true">
							<div class="segmented game-measure" bind:this={gameMeasure}>
								{#each GAMES as g (g.type)}
									<button type="button" tabindex="-1">
										<Icon name={g.icon} size={15} />
										<span>{t(g.name)}</span>
									</button>
								{/each}
							</div>
						</div>
						{#if gameWide}
							<div
								class="segmented"
								role="group"
								aria-labelledby="profile-game-label"
								data-testid="profile-game-segmented"
							>
								{#each GAMES as g (g.type)}
									<button
										type="button"
										aria-pressed={preferredGame === g.type}
										onclick={() => (preferredGame = g.type)}
									>
										<Icon name={g.icon} size={15} />
										<span>{t(g.name)}</span>
									</button>
								{/each}
							</div>
						{:else}
							<GamePicker
								game={preferredGame}
								variant="header"
								testid="profile-game-picker"
								onpick={(next: GameType | 'all') => {
									if (next !== 'all') preferredGame = next;
								}}
							/>
						{/if}
					</div>
				</div>
				{#if formError}<p class="pin-error" style="text-align: left">{t(formError)}</p>{/if}
				<div style="display: flex; gap: 8px">
					<button type="button" class="btn btn-primary" data-testid="save-profile" onclick={save}>
						<Icon name="check" size={15} />
						<span>{t('profiles.save')}</span>
					</button>
					<button
						type="button"
						class="btn"
						onclick={() => {
							creating = false;
							editingId = null;
						}}
					>
						{t('profiles.close')}
					</button>
				</div>
			</section>
		{/if}

		<section class="card" data-testid="profile-list">
			<h2>{t('profiles.saved')}</h2>
			<p class="muted profile-help">{t('profiles.pinHelp')}</p>
			{#if app.profiles.length === 0}
				<p class="muted profiles-empty">{t('profiles.empty')}</p>
			{:else}
				<div class="profile-list">
					{#each app.profiles as p (p.id)}
						<div
							class={['profile-row', { active: p.id === app.activeId }]}
							data-testid="profile-{p.name}"
						>
							<div class="profile-info">
								<span style="font-size: 24px">{p.avatar}</span>
								<div>
									<div style="display: flex; align-items: center; gap: 6px">
										<span>{p.name}</span>
										{#if p.id === app.activeId}
											<span
												style="font-size: 11px; padding: 1px 7px; border-radius: 4px; background: var(--accent); color: var(--accent-text)"
											>
												{t('profiles.active')}
											</span>
										{/if}
										{#if p.pinHash}
											<Icon name="lock" size={14} class="muted" />
										{/if}
									</div>
									<div class="muted" style="font-size: 12px; font-weight: 600">
										{t('profiles.prefers', {
											game: t(gameInfo(p.preferredGame).name)
										})}
									</div>
								</div>
							</div>
							<div class="profile-actions">
								{#if p.id !== app.activeId}
									<button type="button" class="btn btn-primary" onclick={() => choose(p)}>
										{t('profiles.switch')}
									</button>
								{:else if p.pinHash}
									<button
										type="button"
										class="btn"
										data-testid="lock-profile"
										onclick={() => app.lock(p.id)}
									>
										<Icon name="lock" size={14} />
										<span>{t('profiles.lock')}</span>
									</button>
								{/if}
								{#if !app.guest}
									<button
										type="button"
										class="btn"
										data-testid="set-pin"
										onclick={() => startPin(p)}
									>
										<Icon name={p.pinHash ? 'lock' : 'unlock'} size={14} />
										<span>{p.pinHash ? t('profiles.changePin') : t('profiles.setPin')}</span>
									</button>
									{#if p.pinHash}
										<button type="button" class="btn" onclick={() => removePin(p)}>
											{t('profiles.removePin')}
										</button>
									{/if}
									<button type="button" class="btn" onclick={() => startEdit(p)}>
										{t('profiles.edit')}
									</button>
									{#if confirmDelete === p.id}
										<button type="button" class="btn btn-danger" onclick={() => remove(p.id)}>
											{t('profiles.confirmDelete')}
										</button>
										<button type="button" class="btn" onclick={() => (confirmDelete = null)}>
											{t('profiles.keep')}
										</button>
									{:else}
										<button
											type="button"
											class="btn btn-danger btn-icon"
											aria-label={t('profiles.delete')}
											onclick={() => (confirmDelete = p.id)}
										>
											<Icon name="trash" size={15} />
										</button>
									{/if}
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>

		{#if !app.guest}
			<section class="card">
				<h2>
					<span class="hi hi-teal"><Icon name="download" size={20} /></span>
					<span>{t('profiles.backup')}</span>
				</h2>
				<p class="muted" style="margin: 0 0 12px; font-size: 13.5px">
					{t('profiles.backupHelp')}
				</p>
				<div style="display: flex; flex-wrap: wrap; gap: 10px">
					<button type="button" class="btn" data-testid="export" onclick={doExport}>
						<Icon name="download" size={15} />
						<span>{t('profiles.export')}</span>
					</button>
					<button type="button" class="btn" data-testid="import" onclick={() => fileInput?.click()}>
						<Icon name="upload" size={15} />
						<span>{t('profiles.import')}</span>
					</button>
					<input
						bind:this={fileInput}
						type="file"
						accept=".json,.kidchess.json,application/json"
						style="display: none"
						data-testid="import-file"
						onchange={doImport}
					/>
				</div>
				{#if syncMessage}
					<p class="notice" style="margin-top: 12px" data-testid="sync-message">{syncText}</p>
				{/if}
				{#if syncError}
					<p class="pin-error" style="margin-top: 12px; text-align: left" data-testid="sync-error">
						{syncError ? t(syncError, { version: syncErrorVersion }) : ''}
					</p>
				{/if}
			</section>
		{/if}
	</div>
</div>

{#if pendingSwitch}
	<div class="modal-backdrop" role="presentation" transition:pinFade>
		<div
			class="modal-panel dialog-shell pin-dialog"
			style="max-width: 340px; padding: 20px"
			transition:pinRise
			role="dialog"
			aria-modal="true"
			aria-label={t('profiles.pinFor', { name: pendingSwitch.name })}
			use:trapDialog={{ close: () => (pendingSwitch = null), containerFocus: true }}
		>
			<div class="modal-body">
				<PinPad
					title={t('profiles.pinFor', { name: pendingSwitch.name })}
					error={switchError ? t(switchError) : ''}
					oncomplete={confirmSwitch}
					oncancel={() => (pendingSwitch = null)}
				/>
			</div>
		</div>
	</div>
{/if}

{#if pinTarget}
	<div class="modal-backdrop" role="presentation" transition:pinFade data-testid="set-pin-backdrop">
		<div
			class="modal-panel dialog-shell pin-dialog"
			style="max-width: 340px; padding: 20px"
			transition:pinRise
			role="dialog"
			aria-modal="true"
			aria-label={pinStep === 'enter'
				? t('profiles.choosePin', { name: pinTarget.name })
				: t('profiles.confirmPin')}
			use:trapDialog={{ close: () => (pinTarget = null), containerFocus: true }}
			data-testid="set-pin-dialog"
		>
			<div class="modal-body">
				<PinPad
					title={pinStep === 'enter'
						? t('profiles.choosePin', { name: pinTarget.name })
						: t('profiles.confirmPin')}
					error={pinError ? t(pinError) : ''}
					oncomplete={pinEntered}
					oncancel={() => (pinTarget = null)}
				/>
			</div>
		</div>
	</div>
{/if}

<style>
	.header-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.hi {
		display: inline-grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 6px;
	}
	.hi-blue {
		color: #1d4ed8;
		background: #dbeafe;
	}
	.hi-teal {
		color: #0f766e;
		background: #ccfbf1;
	}
	:global(html[data-resolved-mode='dark']) .hi-blue {
		color: #93c5fd;
		background: rgba(37, 99, 235, 0.25);
	}
	:global(html[data-resolved-mode='dark']) .hi-teal {
		color: #5eead4;
		background: rgba(13, 148, 136, 0.25);
	}
	.profiles-empty {
		margin: 0;
		white-space: pre-line;
		text-wrap: balance;
	}
	.profile-help {
		margin: 4px 0 12px;
		font-size: 13px;
	}

	.game-choice {
		position: relative;
		display: flex;
		justify-content: flex-start;
	}
	.game-choice .segmented {
		width: max-content;
		max-width: 100%;
	}
	/* The measured row is wider than a phone; clipped, it cannot make the page pan sideways. */
	.game-measure-clip {
		position: absolute;
		inset: 0;
		overflow: hidden;
		visibility: hidden;
		pointer-events: none;
	}
	.game-choice .segmented.game-measure {
		white-space: nowrap;
		width: max-content;
		max-width: none;
	}
	.game-measure button {
		white-space: nowrap;
	}
</style>
