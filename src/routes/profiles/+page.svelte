<script lang="ts">
	import { app } from '#lib/app.svelte.js';
	import { backupFileName, describeSummary, exportBackup, importBackup } from '#lib/backup.js';
	import Icon from '#lib/components/Icon.svelte';
	import PinPad from '#lib/components/PinPad.svelte';
	import { AVATARS, type GameType, type Profile } from '#lib/types.js';

	let editingId = $state<string | null>(null);
	let creating = $state(false);
	let name = $state('');
	let avatar = $state<string>(AVATARS[0]);
	let preferredGame = $state<GameType>('chess');
	let formError = $state('');

	let pendingSwitch = $state<Profile | null>(null);
	let switchError = $state('');

	let pinTarget = $state<Profile | null>(null);
	let pinStep = $state<'enter' | 'confirm'>('enter');
	let firstPin = $state('');
	let pinError = $state('');

	let confirmDelete = $state<string | null>(null);
	let syncMessage = $state('');
	let syncError = $state('');
	let fileInput: HTMLInputElement;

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

	async function save() {
		if (!name.trim()) {
			formError = 'Please type a name.';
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
	}

	async function confirmSwitch(pin: string) {
		if (!pendingSwitch) return;
		if (await app.unlock(pendingSwitch.id, pin)) {
			app.switchTo(pendingSwitch.id);
			pendingSwitch = null;
		} else {
			switchError = 'Wrong PIN, try again!';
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
			pinError = 'PINs did not match. Try again.';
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
		syncMessage = `Exported ${backup.profiles.length} profile(s) and ${backup.games.length} game(s).`;
	}

	async function doImport(event: Event) {
		const input = event.currentTarget as HTMLInputElement;
		const file = input.files?.[0];
		input.value = '';
		if (!file) return;
		syncMessage = '';
		syncError = '';
		try {
			const summary = await importBackup(await file.text());
			await app.refresh();
			if (!app.activeId && app.profiles[0]) app.switchTo(app.profiles[0].id);
			syncMessage = 'Imported! ' + describeSummary(summary);
		} catch (err) {
			syncError = err instanceof Error ? err.message : 'Could not import this file.';
		}
	}
</script>

<svelte:head><title>Profiles · Kid Chess</title></svelte:head>

<div class="page-scroll">
	<div class="page-inner">
		<div class="page-header">
			<h1 class="page-title">
				<Icon name="users" size={22} />
				<span>Player Profiles</span>
			</h1>
			<button type="button" class="btn btn-primary" data-testid="new-profile" onclick={startCreate}>
				<Icon name="plus" size={16} />
				<span>New Profile</span>
			</button>
		</div>

		{#if creating || editingId}
			<section class="card" data-testid="profile-form">
				<h2>{creating ? 'Create Profile' : 'Edit Profile'}</h2>
				<div class="field">
					<label for="profile-name">Name</label>
					<input
						id="profile-name"
						class="input"
						type="text"
						maxlength="24"
						placeholder="e.g. Alex"
						bind:value={name}
						data-testid="profile-name"
					/>
				</div>
				<div class="field">
					<label>Avatar</label>
					<div class="avatar-grid">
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
					<label>Favorite Game</label>
					<div class="segmented" style="max-width: 300px">
						<button
							type="button"
							aria-pressed={preferredGame === 'chess'}
							onclick={() => (preferredGame = 'chess')}
						>
							<Icon name="chess" size={15} />
							<span>Chess</span>
						</button>
						<button
							type="button"
							aria-pressed={preferredGame === 'xiangqi'}
							onclick={() => (preferredGame = 'xiangqi')}
						>
							<Icon name="xiangqi" size={15} />
							<span>Xiangqi</span>
						</button>
					</div>
				</div>
				{#if formError}<p class="pin-error" style="text-align: left">{formError}</p>{/if}
				<div style="display: flex; gap: 8px">
					<button type="button" class="btn btn-primary" data-testid="save-profile" onclick={save}>
						<Icon name="check" size={15} />
						<span>Save Profile</span>
					</button>
					<button
						type="button"
						class="btn"
						onclick={() => {
							creating = false;
							editingId = null;
						}}
					>
						Cancel
					</button>
				</div>
			</section>
		{/if}

		<section class="card" data-testid="profile-list">
			<h2>Saved Players</h2>
			{#if app.profiles.length === 0}
				<p class="muted" style="margin: 0">
					No profiles yet. Tap <strong>New Profile</strong> to save your games and Beat Dad badges!
				</p>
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
												Active
											</span>
										{/if}
										{#if p.pinHash}
											<Icon name="lock" size={14} class="muted" />
										{/if}
									</div>
									<div class="muted" style="font-size: 12px; font-weight: 600">
										Prefers {p.preferredGame === 'xiangqi' ? 'Xiangqi' : 'Chess'}
									</div>
								</div>
							</div>
							<div class="profile-actions">
								{#if p.id !== app.activeId}
									<button type="button" class="btn btn-primary" onclick={() => choose(p)}>
										Switch
									</button>
								{:else if p.pinHash}
									<button
										type="button"
										class="btn"
										data-testid="lock-profile"
										onclick={() => app.lock(p.id)}
									>
										<Icon name="lock" size={14} />
										<span>Lock</span>
									</button>
								{/if}
								<button type="button" class="btn" data-testid="set-pin" onclick={() => startPin(p)}>
									<Icon name={p.pinHash ? 'lock' : 'unlock'} size={14} />
									<span>{p.pinHash ? 'Change PIN' : 'Set PIN'}</span>
								</button>
								{#if p.pinHash}
									<button type="button" class="btn" onclick={() => removePin(p)}>Remove PIN</button>
								{/if}
								<button type="button" class="btn" onclick={() => startEdit(p)}>Edit</button>
								{#if confirmDelete === p.id}
									<button type="button" class="btn btn-danger" onclick={() => remove(p.id)}>
										Confirm Delete
									</button>
									<button type="button" class="btn" onclick={() => (confirmDelete = null)}>
										Cancel
									</button>
								{:else}
									<button
										type="button"
										class="btn btn-danger"
										aria-label="Delete profile"
										onclick={() => (confirmDelete = p.id)}
									>
										<Icon name="trash" size={15} />
									</button>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>

		<section class="card">
			<h2>
				<Icon name="download" size={17} />
				<span>Backup &amp; Transfer</span>
			</h2>
			<p class="muted" style="margin: 0 0 12px; font-size: 13.5px">
				All profiles and games stay locally on this device. Export a file to move them to another
				iPad or computer.
			</p>
			<div style="display: flex; flex-wrap: wrap; gap: 10px">
				<button type="button" class="btn" data-testid="export" onclick={doExport}>
					<Icon name="download" size={15} />
					<span>Export Backup</span>
				</button>
				<button type="button" class="btn" data-testid="import" onclick={() => fileInput.click()}>
					<Icon name="upload" size={15} />
					<span>Import Backup</span>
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
				<p class="notice" style="margin-top: 12px" data-testid="sync-message">{syncMessage}</p>
			{/if}
			{#if syncError}
				<p class="pin-error" style="margin-top: 12px; text-align: left" data-testid="sync-error">
					{syncError}
				</p>
			{/if}
		</section>
	</div>
</div>

{#if pendingSwitch}
	<div class="modal-backdrop" role="presentation">
		<div class="modal-panel" style="max-width: 340px; padding: 20px">
			<div class="modal-body">
				<PinPad
					title="Enter PIN for {pendingSwitch.name}"
					error={switchError}
					oncomplete={confirmSwitch}
					oncancel={() => (pendingSwitch = null)}
				/>
			</div>
		</div>
	</div>
{/if}

{#if pinTarget}
	<div class="modal-backdrop" role="presentation">
		<div class="modal-panel" style="max-width: 340px; padding: 20px">
			<div class="modal-body">
				<PinPad
					title={pinStep === 'enter'
						? `Choose a 4-digit PIN for ${pinTarget.name}`
						: 'Enter the PIN again to confirm'}
					error={pinError}
					oncomplete={pinEntered}
					oncancel={() => (pinTarget = null)}
				/>
			</div>
		</div>
	</div>
{/if}
