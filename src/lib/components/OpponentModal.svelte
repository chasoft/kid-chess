<script lang="ts">
	import { LEVELS } from '#lib/engine/levels.js';
	import { t, tDynamic, type MessageKey } from '#lib/i18n/index.svelte.js';
	import type { Side } from '#lib/game/types.js';
	import type { GameType } from '#lib/types.js';
	import BotAvatar from './BotAvatar.svelte';
	import Icon from './Icon.svelte';
	import { trapDialog } from '#lib/dialog.js';
	import { config, setConfig } from '#lib/url-config.svelte.js';

	type Mode = 'bot' | 'hotseat';
	type SideChoice = Side | 'random';

	let {
		open,
		gameType,
		currentMode,
		currentLevel,
		currentSide,
		beatenLevels = [] as number[],
		onclose,
		onstart
	}: {
		open: boolean;
		gameType: GameType;
		currentMode: Mode;
		currentLevel: number;
		currentSide: Side;
		beatenLevels?: number[];
		onclose: () => void;
		onstart: (cfg: { mode: Mode; level: number; side: Side }) => void;
	} = $props();

	let tab = $state<Mode>('bot');
	let pickedLevel = $state(2);
	let pickedSide = $state<SideChoice>('w');

	$effect(() => {
		if (open) {
			tab = currentMode;
			pickedLevel = currentLevel;
			pickedSide = currentSide;
		}
	});

	const gomoku = $derived(gameType === 'gomoku');
	const firstSideName = $derived(
		gameType === 'gomoku' ? t('side.black') : gameType !== 'chess' ? t('side.red') : t('side.white')
	);

	function start() {
		const side: Side = pickedSide === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : pickedSide;
		onstart({ mode: tab, level: pickedLevel, side });
	}
</script>

{#if open}
	<div
		class="modal-backdrop opp-backdrop"
		role="presentation"
		onclick={(e) => {
			if (e.target === e.currentTarget) onclose();
		}}
	>
		<div
			class="modal-panel opp-modal"
			role="dialog"
			aria-modal="true"
			aria-label={t('opp.title')}
			data-testid="opponent-modal"
			use:trapDialog={onclose}
		>
			<div class="modal-head opp-head">
				<div>
					<h2>{t('opp.title')}</h2>
					<p class="muted opp-sub">
						{t('opp.subtitle', {
							game: t(('game.' + gameType) as MessageKey)
						})}
					</p>
				</div>
				<button type="button" class="icon-close" aria-label={t('opp.close')} onclick={onclose}>
					<Icon name="close" size={18} />
				</button>
			</div>

			<div class="modal-body opp-body" data-testid="opponent-modal-body">
				<div class="segmented opp-tabs" role="tablist" aria-label={t('opp.mode')}>
					<button
						type="button"
						role="tab"
						aria-selected={tab === 'bot'}
						data-testid="modal-tab-bot"
						onclick={() => (tab = 'bot')}
					>
						<Icon name="bot" size={16} />
						<span>{t('opp.playVsBot')}</span>
					</button>
					<button
						type="button"
						role="tab"
						aria-selected={tab === 'hotseat'}
						data-testid="modal-tab-hotseat"
						onclick={() => (tab = 'hotseat')}
					>
						<Icon name="two-players" size={16} />
						<span>{t('opp.twoPlayersPass')}</span>
					</button>
				</div>

				{#if tab === 'bot'}
					<div class="bot-grid">
						{#each LEVELS as l (l.level)}
							{@const beaten = beatenLevels.includes(l.level)}
							<button
								type="button"
								class="bot-card"
								aria-pressed={pickedLevel === l.level}
								data-testid={'modal-level-' + l.level}
								onclick={() => (pickedLevel = l.level)}
							>
								<div class="bot-card-top">
									<BotAvatar variant={l.icon} size={44} />
									<div class="bot-title">
										<div class="bot-name-row">
											<strong>{tDynamic('level.' + l.level + '.name')}</strong>
											<span class="elo-pill">~{l.elo}</span>
										</div>
										<div class="stars" aria-label={t('opp.difficulty', { level: l.level })}>
											{#each [0, 1, 2, 3, 4, 5] as i (i)}
												<span class={['star-ico', { on: i < l.level }]}>
													<Icon name={i < l.level ? 'star-filled' : 'star'} size={12} />
												</span>
											{/each}
										</div>
									</div>
									{#if beaten}
										<span class="beaten-badge" title={t('opp.beaten')}>
											<Icon name="check" size={12} strokeWidth={2.8} />
											<span>{t('opp.beaten')}</span>
										</span>
									{/if}
								</div>
								<p class="bot-tag">{tDynamic('level.' + l.level + '.tag')}</p>
							</button>
						{/each}
					</div>

					<div class="side-row">
						<span class="side-label">{t('opp.playAs')}</span>
						<div class="segmented side-seg" role="group" aria-label={t('opp.chooseSide')}>
							<button
								type="button"
								aria-pressed={pickedSide === 'w'}
								data-testid="modal-side-w"
								onclick={() => (pickedSide = 'w')}
							>
								<span
									class={['swatch-dot', { red: gameType !== 'chess' && !gomoku, black: gomoku }]}
								></span>
								<span>{firstSideName}</span>
							</button>
							<button
								type="button"
								aria-pressed={pickedSide === 'b'}
								data-testid="modal-side-b"
								onclick={() => (pickedSide = 'b')}
							>
								<span class={['swatch-dot', { black: !gomoku }]}></span>
								<span>{gomoku ? t('side.white') : t('side.black')}</span>
							</button>
							<button
								type="button"
								aria-pressed={pickedSide === 'random'}
								data-testid="modal-side-random"
								onclick={() => (pickedSide = 'random')}
							>
								<Icon name="shuffle" size={14} />
								<span>{t('side.random')}</span>
							</button>
						</div>
					</div>

					<div class="bot-options">
						<label class="human-toggle">
							<input
								type="checkbox"
								data-testid="human-toggle"
								aria-labelledby="opp-human-label"
								aria-describedby="opp-human-hint"
								checked={config.human}
								onchange={(e) => void setConfig({ human: e.currentTarget.checked })}
							/>
							<span class="option-text">
								<span id="opp-human-label">{t('opp.human')}</span>
								<span class="option-hint" id="opp-human-hint">{t('opp.humanHint')}</span>
							</span>
						</label>
						<label class="human-toggle">
							<input
								type="checkbox"
								data-testid="talk-toggle"
								aria-labelledby="opp-talk-label"
								aria-describedby="opp-talk-hint"
								checked={config.talk}
								onchange={(e) => void setConfig({ talk: e.currentTarget.checked })}
							/>
							<span class="option-text">
								<span id="opp-talk-label">{t('opp.talk')}</span>
								<span class="option-hint" id="opp-talk-hint">{t('opp.talkHint')}</span>
							</span>
						</label>
					</div>
				{:else}
					<div class="hotseat-card">
						<BotAvatar variant="hotseat" size={56} />
						<div>
							<h3>{t('opp.hotseatTitle')}</h3>
							<p class="muted">
								{t('opp.hotseatText')}
							</p>
						</div>
					</div>
				{/if}
			</div>

			<div class="modal-foot opp-foot">
				<button type="button" class="btn" onclick={onclose}>{t('opp.close')}</button>
				<button
					type="button"
					class="btn btn-primary opp-start"
					data-testid="modal-start-game"
					onclick={start}
				>
					<Icon name="play" size={15} />
					<span>{t('opp.start')}</span>
				</button>
			</div>
		</div>
	</div>
{/if}

<style>
	.opp-modal {
		max-width: 680px;
	}
	.opp-head,
	.opp-body,
	.opp-foot {
		padding-left: 22px;
		padding-right: 22px;
	}
	.opp-head {
		padding-top: 18px;
		padding-bottom: 14px;
		border-bottom: 1px solid var(--border);
	}
	.opp-body {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding-top: 16px;
		padding-bottom: 16px;
	}
	.opp-foot {
		padding-top: 12px;
		padding-bottom: 16px;
	}
	.opp-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	.opp-head h2 {
		margin: 0;
		font-size: 20px;
		font-weight: 800;
		letter-spacing: -0.02em;
	}
	.opp-sub {
		margin: 2px 0 0;
		font-size: 13px;
	}
	.icon-close {
		width: 34px;
		height: 34px;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: var(--surface-2);
		color: var(--muted);
		display: grid;
		place-items: center;
	}
	.icon-close:hover {
		background: var(--surface-hover);
		color: var(--text);
	}
	.bot-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 10px;
	}
	@media (max-width: 560px) {
		.bot-grid {
			grid-template-columns: 1fr;
		}
	}
	.bot-card {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-radius: 8px;
		border: 1.5px solid var(--border);
		background: var(--surface-2);
		text-align: left;
		transition:
			border-color 120ms ease,
			background 120ms ease,
			box-shadow 120ms ease;
	}
	.bot-card:hover {
		border-color: var(--border-strong);
		background: var(--surface-hover);
	}
	.bot-card[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--surface);
		box-shadow: 0 0 0 3px var(--accent-soft);
	}
	.bot-card-top {
		display: flex;
		align-items: center;
		gap: 10px;
		position: relative;
	}
	.bot-title {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.bot-name-row {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}
	.bot-name-row strong {
		font-size: 14.5px;
		font-weight: 800;
	}
	.elo-pill {
		font-size: 11px;
		font-weight: 700;
		padding: 1px 6px;
		border-radius: 4px;
		background: var(--surface);
		border: 1px solid var(--border);
		color: var(--muted);
	}
	.stars {
		display: flex;
		align-items: center;
		gap: 2px;
	}
	.star-ico {
		color: var(--border-strong);
		display: inline-flex;
	}
	.star-ico.on {
		color: #f59e0b;
	}
	.beaten-badge {
		display: inline-flex;
		align-items: center;
		gap: 3px;
		padding: 2px 7px;
		border-radius: 4px;
		background: rgba(22, 163, 74, 0.14);
		color: var(--ok);
		font-size: 11px;
		font-weight: 800;
		flex-shrink: 0;
	}
	.bot-tag {
		margin: 0;
		font-size: 12.5px;
		color: var(--muted);
		line-height: 1.35;
	}
	.side-row {
		display: flex;
		align-items: center;
		gap: 12px;
		flex-wrap: wrap;
	}
	.opp-body > * {
		flex-shrink: 0;
	}
	.bot-options {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}
	.human-toggle {
		display: flex;
		align-items: flex-start;
		gap: 8px;
		font-size: 14px;
		font-weight: 650;
		line-height: 20px;
		cursor: pointer;
	}
	.human-toggle input {
		width: 18px;
		height: 18px;
		margin: 1px 0 0;
		flex-shrink: 0;
		accent-color: var(--accent);
	}
	.option-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.option-hint {
		font-size: 12.5px;
		font-weight: 400;
		line-height: 1.4;
		color: var(--muted);
	}
	.side-label {
		font-weight: 700;
		font-size: 13px;
		color: var(--muted);
	}
	.side-seg {
		flex: 1;
		min-width: 220px;
	}
	.swatch-dot {
		width: 12px;
		height: 12px;
		border-radius: 50%;
		background: #ffffff;
		border: 1.5px solid rgba(15, 23, 42, 0.35);
		display: inline-block;
	}
	.swatch-dot.red {
		background: #dc2626;
		border-color: #991b1b;
	}
	.swatch-dot.black {
		background: #1e293b;
		border-color: #0f172a;
	}
	.hotseat-card {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 18px;
		border-radius: 8px;
		background: var(--surface-2);
		border: 1px solid var(--border);
	}
	.hotseat-card h3 {
		margin: 0 0 4px;
		font-size: 16px;
		font-weight: 800;
	}
	.hotseat-card p {
		margin: 0;
		font-size: 13.5px;
	}
	.opp-foot {
		display: flex;
		justify-content: flex-end;
		gap: 10px;
		border-top: 1px solid var(--border);
	}
	@media (max-width: 899px) {
		:global(.modal-backdrop.opp-backdrop) {
			padding: 0;
		}
		.opp-modal {
			width: 100vw;
			height: 100dvh;
			max-width: 100vw;
			max-height: 100dvh;
			border-radius: 0;
			border: 0;
			margin: 0;
		}
		.opp-head {
			padding-top: calc(14px + env(safe-area-inset-top, 0px));
		}
		.opp-foot {
			padding-bottom: calc(12px + env(safe-area-inset-bottom, 0px));
		}
		.opp-foot .btn {
			flex: 1;
		}
	}
	.opp-start {
		min-width: 140px;
	}
</style>
