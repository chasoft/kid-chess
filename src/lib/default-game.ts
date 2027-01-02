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

/** Each profile remembers its own choice; the bare key covers no profile and older installs. */
const ownKey = (profileId: string | null) =>
	profileId ? DEFAULT_GAME_KEY + ':' + profileId : DEFAULT_GAME_KEY;

function readChoice(
	profileId: string | null,
	storage: Pick<Storage, 'getItem'> | undefined
): string | null {
	return storage?.getItem(ownKey(profileId)) ?? storage?.getItem(DEFAULT_GAME_KEY) ?? null;
}

/** Saved game to open on start, or null when the chooser should show. */
export function readSavedGame(
	profileId: string | null = null,
	storage: Pick<Storage, 'getItem'> | undefined = store()
): GameType | null {
	try {
		const raw = readChoice(profileId, storage);
		return isGameType(raw) ? raw : null;
	} catch {
		return null;
	}
}

/** Checkbox state: checked unless the last pick explicitly turned remembering off. */
export function readRememberChoice(
	profileId: string | null = null,
	storage: Pick<Storage, 'getItem'> | undefined = store()
): boolean {
	try {
		return readChoice(profileId, storage) !== 'off';
	} catch {
		return true;
	}
}

export function saveDefaultGame(
	game: GameType | null,
	profileId: string | null = null,
	storage: Store | undefined = store()
): void {
	try {
		storage?.setItem(ownKey(profileId), game ?? 'off');
	} catch {
		// ignore
	}
}

/** Forget the saved choice and restore the default checked checkbox. */
export function clearDefaultGame(
	profileId: string | null = null,
	storage: Store | undefined = store()
): void {
	try {
		storage?.removeItem(ownKey(profileId));
		storage?.removeItem(DEFAULT_GAME_KEY);
	} catch {
		// ignore
	}
}

/** Drop a deleted profile's choice, leaving the device-wide one alone. */
export function clearProfileChoice(profileId: string, storage: Store | undefined = store()): void {
	try {
		storage?.removeItem(ownKey(profileId));
	} catch {
		// ignore
	}
}
