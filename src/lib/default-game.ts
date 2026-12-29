import { isGameType, type GameType } from '#lib/types.js';

export const DEFAULT_GAME_KEY = 'kid-chess-default-game';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function store(): Store | undefined {
	try {
		return globalThis.localStorage;
	} catch {
		return undefined;
	}
}

/** Saved game to open on start, or null when the chooser should show. */
export function readSavedGame(
	storage: Pick<Storage, 'getItem'> | undefined = store()
): GameType | null {
	try {
		const raw = storage?.getItem(DEFAULT_GAME_KEY);
		return isGameType(raw) ? raw : null;
	} catch {
		return null;
	}
}

/** Checkbox state: checked unless the last pick explicitly turned remembering off. */
export function readRememberChoice(
	storage: Pick<Storage, 'getItem'> | undefined = store()
): boolean {
	try {
		return storage?.getItem(DEFAULT_GAME_KEY) !== 'off';
	} catch {
		return true;
	}
}

export function saveDefaultGame(game: GameType | null, storage: Store | undefined = store()): void {
	try {
		if (game) storage?.setItem(DEFAULT_GAME_KEY, game);
		else storage?.setItem(DEFAULT_GAME_KEY, 'off');
	} catch {
		// ignore
	}
}

/** Forget the saved choice and restore the default checked checkbox. */
export function clearDefaultGame(storage: Store | undefined = store()): void {
	try {
		storage?.removeItem(DEFAULT_GAME_KEY);
	} catch {
		// ignore
	}
}
