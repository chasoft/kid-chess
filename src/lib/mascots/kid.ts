import KidMascot from './KidMascot.svelte';
import type { Mascot } from './types.js';

export const kid: Mascot = {
	id: 'kid',
	slots: {
		win: ['win-jump', 'win-peek'],
		loss: ['lose-sit', 'lose-flop'],
		draw: ['draw-highfive', 'draw-cheer'],
		ask: ['ask-think']
	},
	view: KidMascot,
	layers: {
		'win-jump': ['front'],
		'win-peek': ['back', 'front'],
		'lose-sit': ['front'],
		'lose-flop': ['front'],
		'draw-highfive': ['front'],
		'draw-cheer': ['front'],
		'ask-think': ['front']
	}
};
