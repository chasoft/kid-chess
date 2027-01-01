import type { GameType } from '#lib/types.js';

/** Bridge between the Play page (owns game state) and the mobile top bar in +layout.svelte. */
class PlayHeader {
	active = $state(false);
	gameType = $state<GameType>('chess');
	chooseGame: (game: GameType) => void = () => {};
	actionsOpen = $state(false);
}

export const playHeader = new PlayHeader();
