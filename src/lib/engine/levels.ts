export interface Level {
	level: number;
	icon: string;
	name: string;
	/** Stockfish Skill Level 0..20. */
	skill: number;
	/** Search depth cap for bot moves. */
	depth: number;
	movetimeMs: number;
	/** Chance to play a random weaker move instead of the engine's pick. */
	slipChance: number;
}

export const LEVELS: Level[] = [
	{
		level: 1,
		icon: '🐣',
		name: 'Tiny Chick',
		skill: 0,
		depth: 1,
		movetimeMs: 250,
		slipChance: 0.45
	},
	{
		level: 2,
		icon: '🦊',
		name: 'Clever Fox',
		skill: 3,
		depth: 3,
		movetimeMs: 400,
		slipChance: 0.15
	},
	{ level: 3, icon: '🦉', name: 'Wise Owl', skill: 7, depth: 5, movetimeMs: 600, slipChance: 0 },
	{ level: 4, icon: '🦁', name: 'Brave Lion', skill: 12, depth: 8, movetimeMs: 800, slipChance: 0 },
	{ level: 5, icon: '🧔', name: 'Dad Mode', skill: 17, depth: 12, movetimeMs: 1100, slipChance: 0 },
	{
		level: 6,
		icon: '👑',
		name: 'Grandmaster',
		skill: 20,
		depth: 18,
		movetimeMs: 1500,
		slipChance: 0
	}
];

export function getLevel(level: number): Level {
	return LEVELS[Math.min(LEVELS.length, Math.max(1, Math.round(level))) - 1];
}
