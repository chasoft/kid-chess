export interface Level {
	level: number;
	icon: string;
	name: string;
	elo: number;
	tagline: string;
	color: string;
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
		icon: 'chick',
		name: 'Tiny Chick',
		elo: 400,
		tagline: 'Friendly beginner who makes playful slips.',
		color: '#f59e0b',
		skill: 0,
		depth: 1,
		movetimeMs: 250,
		slipChance: 0.45
	},
	{
		level: 2,
		icon: 'fox',
		name: 'Clever Fox',
		elo: 650,
		tagline: 'Lively moves and loves sneaky forks.',
		color: '#ea580c',
		skill: 3,
		depth: 3,
		movetimeMs: 400,
		slipChance: 0.15
	},
	{
		level: 3,
		icon: 'owl',
		name: 'Wise Owl',
		elo: 950,
		tagline: 'Solid openings and watches out for traps.',
		color: '#6366f1',
		skill: 7,
		depth: 5,
		movetimeMs: 600,
		slipChance: 0
	},
	{
		level: 4,
		icon: 'lion',
		name: 'Brave Lion',
		elo: 1250,
		tagline: 'Fights for the center and attacks the king.',
		color: '#d97706',
		skill: 12,
		depth: 8,
		movetimeMs: 800,
		slipChance: 0
	},
	{
		level: 5,
		icon: 'dad',
		name: 'Dad Mode',
		elo: 1550,
		tagline: 'Patient, sharp, and punishes blunders.',
		color: '#0f766e',
		skill: 17,
		depth: 12,
		movetimeMs: 1100,
		slipChance: 0
	},
	{
		level: 6,
		icon: 'gm',
		name: 'Grandmaster',
		elo: 1850,
		tagline: 'Full strength! Bring your very best game.',
		color: '#7c3aed',
		skill: 20,
		depth: 18,
		movetimeMs: 1500,
		slipChance: 0
	}
];

export function getLevel(level: number): Level {
	return LEVELS[Math.min(LEVELS.length, Math.max(1, Math.round(level))) - 1];
}
