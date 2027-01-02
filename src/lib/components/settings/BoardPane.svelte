<script lang="ts">
	import SettingsGroup from './SettingsGroup.svelte';
	import SwitchRow from './SwitchRow.svelte';
	import ChoiceRow from './ChoiceRow.svelte';
	import { settingApplies } from '#lib/game/catalog.js';
	import { config, setConfig } from '#lib/url-config.svelte.js';
	import {
		storeBackgammonCheckers,
		storeBackgammonDiceSpeed,
		storeCheckersPieces,
		storeGoStones,
		storeOthelloDiscs,
		storeShogiHands
	} from '#lib/url-config.js';
	import { storeEvalbar } from '#lib/eval-bar.js';
	import { t } from '#lib/i18n/index.svelte.js';
</script>

<SettingsGroup testid="board-display-setting">
	{#if settingApplies('coords')}
		<SwitchRow
			setting="coords"
			testid="toggle-coords"
			label={t('settings.coordsTitle')}
			checked={config.coords}
			onchange={(coords: boolean) => void setConfig({ coords })}
		/>
	{/if}
	{#if settingApplies('kanji')}
		<SwitchRow
			setting="kanji"
			testid="toggle-kanji"
			label={t('settings.kanjiTitle')}
			checked={config.kanji}
			onchange={(kanji: boolean) => void setConfig({ kanji })}
		/>
	{/if}
	{#if settingApplies('evalbar')}
		<SwitchRow
			setting="evalbar"
			testid="toggle-evalbar"
			label={t('settings.evalbarTitle')}
			hint={t('settings.evalbarHint')}
			checked={config.evalbar}
			onchange={(evalbar: boolean) => {
				void setConfig({ evalbar });
				storeEvalbar(evalbar);
			}}
		/>
	{/if}
	{#if settingApplies('threats')}
		<SwitchRow
			setting="threats"
			testid="threats"
			label={t('play.showThreats')}
			hint={t('play.showThreatsHint')}
			checked={config.threats}
			onchange={(threats: boolean) => void setConfig({ threats })}
		/>
	{/if}
	{#if settingApplies('idea')}
		<SwitchRow
			setting="idea"
			testid="toggle-thinking-arrow"
			label={t('play.showIdea')}
			hint={t('play.showIdeaHint')}
			checked={config.think}
			onchange={(think: boolean) => void setConfig({ think })}
		/>
	{/if}
	{#if settingApplies('boardBackground')}
		<SwitchRow
			setting="boardBackground"
			testid="toggle-boardbg"
			label={t('settings.boardBackground')}
			checked={config.boardbg}
			onchange={(boardbg: boolean) => void setConfig({ boardbg })}
		/>
	{/if}
</SettingsGroup>

{#if settingApplies('shogiHands')}
	<SettingsGroup title={t('settings.shogiHands')} testid="shogi-hands-setting">
		{#each ['sides', 'bars'] as const as hands (hands)}
			<ChoiceRow
				label={t(`shogi.hands.${hands}`)}
				testid="shogi-hands-{hands}"
				selected={config.hands === hands}
				onclick={() => {
					void setConfig({ hands });
					storeShogiHands(hands);
				}}
			/>
		{/each}
	</SettingsGroup>
{/if}

{#if settingApplies('backgammonCheckers')}
	<SettingsGroup title={t('settings.backgammonCheckers')} testid="backgammon-checkers-setting">
		{#each ['2d', '3d'] as const as style (style)}
			<ChoiceRow
				label={t(`backgammon.checkers.${style}`)}
				testid="bg-checkers-{style}"
				selected={config.bgcheckers === style}
				onclick={() => {
					void setConfig({ bgcheckers: style });
					storeBackgammonCheckers(style);
				}}
			/>
		{/each}
	</SettingsGroup>
{/if}

{#if settingApplies('backgammonDice')}
	<SettingsGroup title={t('settings.backgammonDice')} testid="backgammon-dice-setting">
		{#each ['slow', 'normal', 'fast'] as const as speed (speed)}
			<ChoiceRow
				label={t(`backgammon.dice.${speed}`)}
				testid="bg-dice-{speed}"
				selected={config.bgdice === speed}
				onclick={() => {
					void setConfig({ bgdice: speed });
					storeBackgammonDiceSpeed(speed);
				}}
			/>
		{/each}
	</SettingsGroup>
{/if}

{#if settingApplies('othelloDiscs')}
	<SettingsGroup title={t('settings.othelloDiscs')} testid="othello-discs-setting">
		{#each ['2d', '3d'] as const as style (style)}
			<ChoiceRow
				label={t(`othello.discs.${style}`)}
				testid="othello-discs-{style}"
				selected={config.othellodiscs === style}
				onclick={() => {
					void setConfig({ othellodiscs: style });
					storeOthelloDiscs(style);
				}}
			/>
		{/each}
	</SettingsGroup>
{/if}

{#if settingApplies('checkersPieces')}
	<SettingsGroup title={t('settings.checkersPieces')} testid="checkers-pieces-setting">
		{#each ['2d', '3d'] as const as style (style)}
			<ChoiceRow
				label={t(`checkers.pieces.${style}`)}
				testid="checkers-pieces-{style}"
				selected={config.checkerspieces === style}
				onclick={() => {
					void setConfig({ checkerspieces: style });
					storeCheckersPieces(style);
				}}
			/>
		{/each}
	</SettingsGroup>
{/if}

{#if settingApplies('goStones')}
	<SettingsGroup title={t('settings.goStones')} testid="go-stones-setting">
		{#each ['2d', '3d'] as const as style (style)}
			<ChoiceRow
				label={t(`go.stones.${style}`)}
				testid="go-stones-{style}"
				selected={config.gostones === style}
				onclick={() => {
					void setConfig({ gostones: style });
					storeGoStones(style);
				}}
			/>
		{/each}
	</SettingsGroup>
{/if}
