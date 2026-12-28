export const THEME_IDS = [
	'classic-wood',
	'sunny-meadow',
	'ocean-splash',
	'space-explorer',
	'dark-neon'
] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const GAME_TYPES = ['chess', 'xiangqi'] as const;
export type GameType = (typeof GAME_TYPES)[number];

export interface Profile {
	id: string;
	name: string;
	avatar: string;
	theme: ThemeId;
	preferredGame: GameType;
	soundEnabled: boolean;
	pinHash?: string;
	pinSalt?: string;
	createdAt: string;
	updatedAt: string;
}

export interface Game {
	id: string;
	profileId: string;
	gameType: GameType;
	result: string;
	moves: string;
	accuracy: number | null;
	createdAt: string;
	updatedAt: string;
}

export const AVATARS = ['🦊', '🐼', '🦁', '🐸', '🦄', '🐯', '🐧', '🐙', '🤖', '🚀'] as const;

export function isThemeId(value: unknown): value is ThemeId {
	return typeof value === 'string' && (THEME_IDS as readonly string[]).includes(value);
}

export function isGameType(value: unknown): value is GameType {
	return typeof value === 'string' && (GAME_TYPES as readonly string[]).includes(value);
}
