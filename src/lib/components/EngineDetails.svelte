<script lang="ts">
	import Icon, { type IconName } from '#lib/components/Icon.svelte';
	import { engineCards } from '#lib/engine/info.js';
	import { engineManager, type EngineId } from '#lib/engine/manager.svelte.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';

	const cards = engineCards();
	let tick = $state(0);
	/** The engine waiting for a second tap before it is removed. */
	let confirming = $state<EngineId | null>(null);
	$effect(() => {
		const sync = () => tick++;
		for (const card of cards) void engineManager.refreshStored(card.game);
		return engineManager.subscribe(sync);
	});

	const mb = (bytes: number) => (bytes / 1e6).toFixed(1);
	const time = (at: number) =>
		new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

	function statusText(game: (typeof cards)[number]['game']): string {
		void tick;
		const s = engineManager.records[game].status;
		if (!s) return t('doctor.idle');
		if (s.phase === 'download')
			return t('engine.download', { loaded: mb(s.loaded), total: mb(s.total) });
		if (s.phase === 'starting') return t('engine.starting');
		if (s.phase === 'ready') return t('doctor.ready');
		if (s.phase === 'basic') return t('engine.basic');
		return t(('engine.' + s.reason) as MessageKey);
	}

	function storedText(game: (typeof cards)[number]['game']): string {
		void tick;
		const r = engineManager.records[game];
		if (!r.opfs) return t('doctor.noOpfs');
		if (!r.stored) return r.storedVersion ? t('doctor.oldStored') : t('engine.notSaved');
		if (r.doctor.verified === true) return t('doctor.verified');
		if (r.doctor.verified === false) return t('doctor.damaged');
		return t('doctor.stored');
	}

	function errorText(message: string): string {
		if (/out of memory/i.test(message)) return t('engine.memory');
		if (message === 'offline' || message === 'stalled' || message === 'error')
			return t(('engine.' + message) as MessageKey);
		// A failed Cờ Úp start already says which step failed; show it as it is.
		if (message.startsWith('Cờ Úp engine failed')) return message;
		// Raw browser exceptions, often minified, mean nothing to a kid or parent.
		if (technical(message)) return t('doctor.storageError');
		return message;
	}

	/** Browser exceptions and storage write errors, often minified or in English. */
	function technical(message: string): boolean {
		return /is not a function|undefined|null|TypeError|not a function|Error:|Storage worker|Storage write|downloaded but not saved/i.test(
			message
		);
	}

	type Tone = 'ok' | 'busy' | 'bad' | 'neutral';

	function statusLook(game: (typeof cards)[number]['game']): { tone: Tone; icon: IconName } {
		void tick;
		const s = engineManager.records[game].status;
		if (!s) return { tone: 'neutral', icon: 'computer' };
		if (s.phase === 'ready') return { tone: 'ok', icon: 'check' };
		if (s.phase === 'download') return { tone: 'busy', icon: 'download' };
		if (s.phase === 'starting') return { tone: 'busy', icon: 'refresh' };
		if (s.phase === 'basic') return { tone: 'neutral', icon: 'computer' };
		return { tone: 'bad', icon: s.reason === 'offline' ? 'wifi-off' : 'close' };
	}

	function storedLook(game: (typeof cards)[number]['game']): { tone: Tone; icon: IconName } {
		void tick;
		const r = engineManager.records[game];
		if (!r.opfs) return { tone: 'neutral', icon: 'wifi' };
		if (!r.stored)
			return r.storedVersion
				? { tone: 'busy', icon: 'refresh' }
				: { tone: 'neutral', icon: 'download' };
		if (r.doctor.verified === false) return { tone: 'bad', icon: 'close' };
		return { tone: 'ok', icon: 'check' };
	}

	/** The one thing worth knowing about an engine while its row is closed. */
	function summary(
		game: (typeof cards)[number]['game'],
		updateReady: boolean
	): { tone: Tone; icon: IconName; text: string } {
		void tick;
		const r = engineManager.records[game];
		const phase = r.status?.phase;
		if (r.doctor.busy || phase === 'download' || phase === 'starting')
			return { tone: 'busy', icon: 'refresh', text: t('doctor.working') };
		if (phase === 'failed' || r.doctor.verified === false || r.doctor.result === 'failed')
			return { tone: 'bad', icon: 'close', text: t('doctor.problem') };
		if (updateReady) return { tone: 'busy', icon: 'refresh', text: t('doctor.update') };
		if (phase === 'basic')
			return { tone: 'neutral', icon: 'computer', text: t('engine.mode.basic') };
		if (r.stored) return { tone: 'ok', icon: 'check', text: t('doctor.stored') };
		return { tone: 'neutral', icon: 'download', text: t('engine.notSaved') };
	}

	const actions = ['check', 'redownload', 'update'] as const;
</script>

<div class="engines">
	{#each cards as engine (engine.game)}
		{@const rec = (void tick, engineManager.records[engine.game])}
		{@const pack = engineManager.pack(engine.game)}
		{@const updateReady = rec.opfs && !!rec.storedVersion && rec.storedVersion !== pack.version}
		{@const look = summary(engine.game, updateReady)}
		<details data-testid="engine-info-{engine.game}" id="engine-{engine.game}">
			<summary>
				<span class="eng-icon" data-game={engine.game}>
					<Icon name={engine.game} size={20} />
				</span>
				<span class="eng-title">
					<strong>{t(('game.' + engine.game) as MessageKey)}</strong>
					<span class="pkg">{engine.name}</span>
				</span>
				<span class="badge" data-tone={look.tone} data-testid="engine-summary-{engine.game}">
					<Icon name={look.icon} size={13} />{look.text}
				</span>
				<span class="chevron" aria-hidden="true"><Icon name="arrow-right" size={16} /></span>
			</summary>
			<dl>
				<div class="row">
					<dt>{t('doctor.status')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd data-testid="doctor-status-{engine.game}">
						<span class="badge" data-tone={statusLook(engine.game).tone}>
							<Icon name={statusLook(engine.game).icon} size={13} />{statusText(engine.game)}
						</span>
					</dd>
				</div>
				<div class="row">
					<dt>{t('engine.version')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd class="version">
						<span class="chip">{engine.version}</span>
						<span class="pkg">{engine.package}</span>
					</dd>
				</div>
				<div class="row">
					<dt>{t('engine.size')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd class="muted-icon inline">
						<Icon name="download" size={13} /><span class="num">
							{mb(rec.bytes || engine.bytes)} MB
						</span>
					</dd>
				</div>
				<div class="row">
					<dt>{t('doctor.storage')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd data-testid="doctor-stored-{engine.game}" data-saved={rec.stored}>
						<span class="badge" data-tone={storedLook(engine.game).tone}>
							<Icon name={storedLook(engine.game).icon} size={13} />{storedText(engine.game)}
						</span>
					</dd>
				</div>
				<div class="row">
					<dt>{t('engine.mode')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd class="muted-icon inline" data-mode={engine.mode}>
						<Icon name={engine.mode === 'threads' ? 'branch' : 'computer'} size={13} />{t(
							('engine.mode.' + engine.mode) as MessageKey
						)}
					</dd>
				</div>
				<div class="row">
					<dt>{t('doctor.lastError')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd>
						{#if rec.lastError}
							<span class="bad inline">
								<Icon name="close" size={13} />{errorText(rec.lastError.message)}
							</span>
							<span class="pkg">· {time(rec.lastError.at)}</span>
							{#if technical(rec.lastError.message) || /out of memory/i.test(rec.lastError.message)}
								<small class="error-detail">{rec.lastError.message}</small>
							{/if}
						{:else}
							<span class="none inline"><Icon name="check" size={13} />{t('doctor.none')}</span>
						{/if}
					</dd>
				</div>
				<div class="row">
					<dt>{t('engine.license')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd class="license">
						<span class="badge" data-tone="neutral">
							<Icon name="shield" size={13} />{engine.license}
						</span>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- external site -->
						<a href={engine.source} target="_blank" rel="noreferrer">
							{t('engine.source')}<Icon name="arrow-right" size={12} />
						</a>
						{#if engine.also}
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- external site -->
							<a href={engine.also.source} target="_blank" rel="noreferrer">{engine.also.name}</a>
						{/if}
					</dd>
				</div>
			</dl>
			{#if engine.note}
				<p class="note">{t(engine.note)}</p>
			{/if}

			<div
				class="result"
				class:shown={!!rec.doctor.busy || !!rec.doctor.result}
				role="status"
				data-testid="doctor-result-{engine.game}"
			>
				{#if rec.doctor.busy}
					{#if rec.doctor.progress && rec.doctor.progress.total}
						{t('engine.download', {
							loaded: mb(rec.doctor.progress.loaded),
							total: mb(rec.doctor.progress.total)
						})}
						{Math.floor((rec.doctor.progress.loaded / rec.doctor.progress.total) * 100)}%
					{:else}
						{t('doctor.working')}
					{/if}
				{:else if rec.doctor.result === 'saved' || rec.doctor.result === 'checked'}
					<Icon name="check" size={14} />
					{t(rec.doctor.result === 'saved' ? 'doctor.savedOk' : 'doctor.checkedOk')}
				{:else if rec.doctor.result === 'removed'}
					<Icon name="check" size={14} />
					{t('doctor.removedOk')}
				{:else if rec.doctor.result === 'bad'}
					{t('doctor.damaged')}
				{:else if rec.doctor.result === 'failed'}
					{t('doctor.failed')}
				{/if}
			</div>

			<div class="actions" role="group" aria-label={t('doctor.actions', { name: engine.name })}>
				{#each actions as action (action)}
					{#if action !== 'update' || updateReady}
						<button
							type="button"
							data-testid="doctor-{action}-{engine.game}"
							disabled={!!rec.doctor.busy}
							onclick={() => {
								confirming = null;
								void engineManager.run(engine.game, action);
							}}
						>
							{action === 'redownload' && !rec.stored
								? t('doctor.download')
								: t(('doctor.' + action) as MessageKey)}
						</button>
					{/if}
				{/each}
				{#if rec.savedBytes > 0 && confirming !== engine.game}
					<button
						type="button"
						class="remove"
						data-testid="doctor-remove-{engine.game}"
						disabled={!!rec.doctor.busy}
						onclick={() => (confirming = engine.game)}
					>
						{t('doctor.remove')}
					</button>
				{/if}
			</div>
			{#if confirming === engine.game}
				<div class="confirm" role="group" aria-label={t('doctor.remove')}>
					<p>{t('doctor.removeAsk')}</p>
					<div class="actions">
						<button
							type="button"
							class="remove"
							data-testid="doctor-remove-confirm-{engine.game}"
							disabled={!!rec.doctor.busy}
							onclick={() => {
								confirming = null;
								void engineManager.remove(engine.game);
							}}
						>
							{t('doctor.removeNow')}
						</button>
						<button type="button" onclick={() => (confirming = null)}>{t('doctor.cancel')}</button>
					</div>
				</div>
			{/if}
		</details>
	{/each}
</div>

<style>
	.engines {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	details {
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--surface);
	}
	summary {
		display: flex;
		align-items: center;
		gap: 10px;
		min-height: 56px;
		padding: 8px 12px;
		list-style: none;
		cursor: pointer;
		border-radius: 6px;
	}
	summary::-webkit-details-marker {
		display: none;
	}
	@media (hover: hover) {
		summary:hover {
			background: var(--surface-hover);
		}
	}
	summary:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.eng-title strong {
		font-weight: 400;
	}
	.eng-title {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		line-height: 1.3;
	}
	.chevron {
		display: inline-flex;
		color: var(--muted);
	}
	details[open] .chevron {
		transform: rotate(90deg);
	}
	.note {
		margin: 8px 0 0;
		padding-inline: 12px;
		color: var(--muted);
		font-size: 12px;
	}
	dl,
	.result,
	.actions {
		padding-inline: 12px;
	}
	dl {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
		padding-block: 10px 0;
		border-top: 1px solid var(--border);
		font-size: 13.5px;
	}
	/* Label and value on one line, joined by a dotted leader that sits on the text baseline. */
	.row {
		display: flex;
		align-items: baseline;
		gap: 6px;
	}
	dt {
		color: var(--muted);
		white-space: nowrap;
	}
	.leader {
		flex: 1 1 12px;
		min-width: 12px;
		border-bottom: 2px dotted color-mix(in srgb, var(--muted) 55%, transparent);
		transform: translateY(-0.25em);
	}
	dd {
		margin: 0;
		font-weight: 400;
		max-width: 70%;
		text-align: right;
		overflow-wrap: anywhere;
	}
	.badge {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		padding: 1px 6px;
		border-radius: 5px;
		font-size: 12.5px;
		line-height: 1.45;
		text-align: left;
		color: var(--text);
		background: color-mix(in srgb, var(--text) 8%, transparent);
	}
	.badge[data-tone='ok'] {
		color: #166534;
		background: #dcfce7;
	}
	.badge[data-tone='busy'] {
		color: #92400e;
		background: #fef3c7;
	}
	.badge[data-tone='bad'] {
		color: #b91c1c;
		background: #fee2e2;
	}
	:global(html[data-resolved-mode='dark']) .badge[data-tone='ok'] {
		color: #86efac;
		background: rgba(22, 163, 74, 0.22);
	}
	:global(html[data-resolved-mode='dark']) .badge[data-tone='busy'] {
		color: #fcd34d;
		background: rgba(217, 119, 6, 0.25);
	}
	:global(html[data-resolved-mode='dark']) .badge[data-tone='bad'] {
		color: #fca5a5;
		background: rgba(220, 38, 38, 0.25);
	}
	.inline,
	.version,
	.license {
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
		flex-wrap: wrap;
		gap: 4px;
	}
	.muted-icon :global(svg) {
		color: var(--muted);
	}
	.num {
		font-variant-numeric: tabular-nums;
	}
	.chip {
		padding: 0 6px;
		border: 1px solid var(--border);
		border-radius: 5px;
		background: var(--surface);
		font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
		font-size: 12.5px;
		font-weight: 400;
		white-space: nowrap;
	}
	.pkg {
		color: var(--muted);
		font-size: 12px;
		font-weight: 400;
		overflow-wrap: anywhere;
	}
	.none {
		color: var(--muted);
		font-weight: 400;
	}
	.bad {
		color: #b91c1c;
	}
	:global(html[data-resolved-mode='dark']) .bad {
		color: #fca5a5;
	}
	.error-detail {
		display: block;
		color: var(--muted);
		font-size: 11.5px;
		font-weight: 400;
	}
	a {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		color: var(--accent);
		text-decoration: underline;
		text-underline-offset: 2px;
		white-space: nowrap;
	}
	:global(html[data-resolved-mode='dark']) a {
		color: #93c5fd;
	}
	a :global(svg) {
		transform: rotate(-45deg);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		padding-block: 10px 12px;
	}
	button {
		min-height: 44px;
		padding: 0 10px;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background: color-mix(in srgb, var(--text) 7%, var(--surface));
		color: inherit;
		font: inherit;
		font-size: 13.5px;
		font-weight: 400;
	}
	.remove {
		color: #b91c1c;
	}
	:global(html[data-resolved-mode='dark']) .remove {
		color: #fca5a5;
	}
	.confirm p {
		margin: 0;
		padding-inline: 12px;
		font-size: 13.5px;
	}
	button:disabled {
		opacity: 0.55;
	}
	button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.result {
		display: none;
		align-items: center;
		gap: 4px;
		margin-top: 8px;
		font-size: 13.5px;
		font-weight: 400;
	}
	.result.shown {
		display: flex;
	}

	.eng-icon {
		display: inline-grid;
		flex: none;
		place-items: center;
		width: 32px;
		height: 32px;
		border-radius: 6px;
		color: #1d4ed8;
		background: #dbeafe;
	}
	.eng-icon[data-game='xiangqi'] {
		color: #b91c1c;
		background: #fee2e2;
	}
	:global(html[data-resolved-mode='dark']) .eng-icon {
		color: #93c5fd;
		background: rgba(37, 99, 235, 0.25);
	}
	:global(html[data-resolved-mode='dark']) .eng-icon[data-game='xiangqi'] {
		color: #fca5a5;
		background: rgba(220, 38, 38, 0.25);
	}
</style>
