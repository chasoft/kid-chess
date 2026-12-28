<script lang="ts">
	import { app } from '#lib/app.svelte.js';
	import { backupFileName, describeSummary, exportBackup, importBackup } from '#lib/backup.js';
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
		const blob = new Blob([JSON.stringify(backup, null, '\t')], { type: 'application/json' });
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

<h1>🧒 Profiles</h1>

<div class="page-grid">
	{#if pendingSwitch}
		<section class="card">
			<PinPad
				title="Enter PIN for {pendingSwitch.name}"
				error={switchError}
				oncomplete={confirmSwitch}
				oncancel={() => (pendingSwitch = null)}
			/>
		</section>
	{:else if pinTarget}
		<section class="card">
			<PinPad
				title={pinStep === 'enter'
					? `Choose a 4-digit PIN for ${pinTarget.name}`
					: 'Type the PIN again'}
				error={pinError}
				oncomplete={pinEntered}
				oncancel={() => (pinTarget = null)}
			/>
		</section>
	{:else}
		<section class="card">
			<div class="profile-list" data-testid="profile-list">
				{#each app.profiles as p (p.id)}
					<div
						class={['profile-item', { active: p.id === app.activeId }]}
						data-testid="profile-{p.name}"
					>
						<span class="avatar" aria-hidden="true">{p.avatar}</span>
						<span class="name">
							{p.name}
							{#if p.pinHash}<span aria-label="PIN protected">🔒</span>{/if}
							{#if p.id === app.activeId}<span class="muted"> · playing</span>{/if}
						</span>
						<div class="row">
							{#if p.id !== app.activeId}
								<button type="button" class="btn btn-primary" onclick={() => choose(p)}>
									Play as
								</button>
							{/if}
							<button type="button" class="btn" onclick={() => startEdit(p)}>Edit</button>
							{#if p.pinHash}
								{#if p.id === app.activeId && app.unlocked.includes(p.id)}
									<button
										type="button"
										class="btn"
										data-testid="lock-profile"
										onclick={() => app.lock(p.id)}
									>
										Lock
									</button>
								{/if}
								<button type="button" class="btn" onclick={() => startPin(p)}>Change PIN</button>
								<button type="button" class="btn" onclick={() => removePin(p)}>Remove PIN</button>
							{:else}
								<button type="button" class="btn" data-testid="set-pin" onclick={() => startPin(p)}>
									Set PIN
								</button>
							{/if}
							{#if confirmDelete === p.id}
								<button type="button" class="btn btn-danger" onclick={() => remove(p.id)}>
									Delete {p.name}?
								</button>
								<button type="button" class="btn" onclick={() => (confirmDelete = null)}>
									Keep
								</button>
							{:else}
								<button type="button" class="btn btn-danger" onclick={() => (confirmDelete = p.id)}>
									Delete
								</button>
							{/if}
						</div>
					</div>
				{:else}
					<p class="muted">No players yet. Create the first one!</p>
				{/each}
			</div>
			{#if !creating && !editingId}
				<button
					type="button"
					class="btn btn-primary"
					style="margin-top: 14px"
					data-testid="new-profile"
					onclick={startCreate}
				>
					➕ New player
				</button>
			{/if}
		</section>
	{/if}

	{#if creating || editingId}
		<section class="card" data-testid="profile-form">
			<h2>{creating ? 'New player' : 'Edit player'}</h2>
			<label for="profile-name" class="muted">Name</label>
			<input
				id="profile-name"
				type="text"
				maxlength="24"
				placeholder="Alex"
				bind:value={name}
				data-testid="profile-name"
			/>
			<p class="muted" style="margin-top: 12px">Avatar</p>
			<div class="avatar-pick">
				{#each AVATARS as a (a)}
					<button
						type="button"
						aria-pressed={avatar === a}
						aria-label="Avatar {a}"
						onclick={() => (avatar = a)}
					>
						{a}
					</button>
				{/each}
			</div>
			<p class="muted" style="margin-top: 12px">Favorite game</p>
			<div class="segmented" role="group" aria-label="Favorite game">
				<button
					type="button"
					aria-pressed={preferredGame === 'chess'}
					onclick={() => (preferredGame = 'chess')}
				>
					♟️ Chess
				</button>
				<button
					type="button"
					aria-pressed={preferredGame === 'xiangqi'}
					onclick={() => (preferredGame = 'xiangqi')}
				>
					🐘 Xiangqi
				</button>
			</div>
			{#if formError}<p class="pin-error" role="alert">{formError}</p>{/if}
			<div class="row" style="margin-top: 16px">
				<button type="button" class="btn btn-primary" data-testid="save-profile" onclick={save}>
					Save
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

	<section class="card">
		<h2>🔄 Backup & sync</h2>
		<p class="muted">
			Export all players and games to a <code>.kidchess.json</code> file. Import it on another browser
			or computer to sync — newer changes win, and nothing already here gets deleted.
		</p>
		<div class="row" style="margin-top: 12px">
			<button type="button" class="btn btn-primary" data-testid="export" onclick={doExport}>
				⬇️ Export
			</button>
			<button type="button" class="btn" data-testid="import" onclick={() => fileInput.click()}>
				⬆️ Import
			</button>
			<input
				bind:this={fileInput}
				type="file"
				accept=".json,application/json"
				hidden
				data-testid="import-file"
				onchange={doImport}
			/>
		</div>
		{#if syncMessage}<p class="notice" role="status" data-testid="sync-message">
				{syncMessage}
			</p>{/if}
		{#if syncError}<p class="pin-error" role="alert" data-testid="sync-error">{syncError}</p>{/if}
	</section>
</div>
