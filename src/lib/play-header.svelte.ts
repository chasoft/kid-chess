import type { GameType } from '#lib/types.js';

/** Bridge between the Play page (owns game state) and the mobile top bar in +layout.svelte. */
class PlayHeader {
	active = $state(false);
	gameType = $state<GameType>('chess');
	mode = $state<'bot' | 'hotseat'>('bot');
	botName = $state('');
	botIcon = $state('fox');
	toggleGame: () => void = () => {};
	openOpponent: () => void = () => {};
}

export const playHeader = new PlayHeader();
