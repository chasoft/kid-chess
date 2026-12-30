<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { engineCards } from '#lib/engine/info.js';
	import { engineManager, type DoctorAction } from '#lib/engine/manager.svelte.js';
	import { t, type MessageKey } from '#lib/i18n/index.svelte.js';

	const cards = engineCards();
	let tick = $state(0);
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
		if (message === 'offline' || message === 'stalled' || message === 'error')
			return t(('engine.' + message) as MessageKey);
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

	const actions: DoctorAction[] = ['restart', 'check', 'redownload', 'update'];
</script>

<div class="engines">
	{#each cards as engine (engine.game)}
		{@const rec = (void tick, engineManager.records[engine.game])}
		{@const pack = engineManager.pack(engine.game)}
		{@const updateReady = rec.opfs && !!rec.storedVersion && rec.storedVersion !== pack.version}
		<article data-testid="engine-info-{engine.game}" id="engine-{engine.game}">
			<h3>
				<span class="eng-title">
					<span class="eng-icon" data-game={engine.game}>
						<Icon name={engine.game} size={20} />
					</span>{engine.name}
				</span> <span>{t(('game.' + engine.game) as MessageKey)}</span>
			</h3>
			<dl>
				<div class="row">
					<dt>{t('doctor.status')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd data-testid="doctor-status-{engine.game}">{statusText(engine.game)}</dd>
				</div>
				<div class="row">
					<dt>{t('engine.version')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd>{engine.version} ({engine.package})</dd>
				</div>
				<div class="row">
					<dt>{t('engine.size')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd>{mb(rec.bytes || engine.bytes)} MB</dd>
				</div>
				<div class="row">
					<dt>{t('doctor.storage')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd data-testid="doctor-stored-{engine.game}" data-saved={rec.stored}>
						{storedText(engine.game)}
					</dd>
				</div>
				<div class="row">
					<dt>{t('engine.mode')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd data-mode={engine.mode}>{t(('engine.mode.' + engine.mode) as MessageKey)}</dd>
				</div>
				<div class="row">
					<dt>{t('doctor.lastError')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd>
						{#if rec.lastError}
							{errorText(rec.lastError.message)}
							· {time(rec.lastError.at)}
							{#if technical(rec.lastError.message)}
								<small class="error-detail">{rec.lastError.message}</small>
							{/if}
						{:else}
							{t('doctor.none')}
						{/if}
					</dd>
				</div>
				<div class="row">
					<dt>{t('engine.license')}</dt>
					<span class="leader" aria-hidden="true"></span>
					<dd>
						{engine.license} ·
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- external site -->
						<a href={engine.source} target="_blank" rel="noreferrer">{t('engine.source')}</a>
					</dd>
				</div>
			</dl>

			<div class="result" role="status" data-testid="doctor-result-{engine.game}">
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
				{:else if rec.doctor.result === 'ok'}
					<Icon name="check" size={14} />
					{rec.doctor.testMove ? t('doctor.okMove', { move: rec.doctor.testMove }) : t('doctor.ok')}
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
							onclick={() => void engineManager.run(engine.game, action)}
						>
							{t(('doctor.' + action) as MessageKey)}
						</button>
					{/if}
				{/each}
			</div>
		</article>
	{/each}
</div>

<style>
	.engines {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
		gap: 12px;
	}
	article {
		display: flex;
		flex-direction: column;
		padding: 12px 14px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: var(--surface-2);
	}
	h3 {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		margin: 0 0 8px;
		font-size: 15px;
		font-weight: 700;
	}
	h3 span {
		color: var(--muted);
		font-weight: 600;
	}
	dl {
		display: flex;
		flex-direction: column;
		gap: 6px;
		margin: 0;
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
	}
	.leader {
		flex: 1 1 12px;
		min-width: 12px;
		border-bottom: 2px dotted color-mix(in srgb, var(--muted) 55%, transparent);
		transform: translateY(-0.25em);
	}
	dd {
		margin: 0;
		font-weight: 600;
		max-width: 65%;
		text-align: right;
		overflow-wrap: anywhere;
	}
	a {
		color: inherit;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: auto;
		padding-top: 10px;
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
		font-weight: 600;
	}
	button:disabled {
		opacity: 0.55;
	}
	button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.result {
		display: flex;
		align-items: center;
		gap: 4px;
		min-height: 22px;
		margin-top: 8px;
		font-size: 13.5px;
		font-weight: 600;
	}

	.eng-title {
		display: inline-flex;
		align-items: center;
		gap: 8px;
	}
	.eng-icon {
		display: inline-grid;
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
