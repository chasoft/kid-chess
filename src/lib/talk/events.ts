import type { Side } from '#lib/game/types.js';
import type { TalkEvent } from './lines.js';

/** What happened with one move, from the game's point of view. Works for any game. */
export interface MoveFacts {
	/** Who moved. */
	mover: Side;
	/** The kid's side. */
	kidSide: Side;
	captured: boolean;
	/** The move gave check (or the game's equivalent threat to the king/general). */
	check: boolean;
	over: boolean;
	/** Winner when the game is over. */
	winner: Side | 'draw' | null;
	/** Kid's advantage in pawns after the move, from the kid's point of view; null if unknown. */
	kidAdvantage: number | null;
	/** The kid played the engine's best move or a move rated best. */
	kidStrong: boolean;
	/** Bot mood after a bot move, when human mode is on. */
	botMood?: 'focused' | 'careless' | 'inspired' | null;
}

const WINNING_BIG = 5;

/** Events raised by a move, most important first. */
export function moveEvents(f: MoveFacts): TalkEvent[] {
	const kidMoved = f.mover === f.kidSide;
	if (f.over) {
		if (f.winner === 'draw' || f.winner === null) return [];
		return [f.winner === f.kidSide ? 'botLoses' : 'botWins'];
	}
	const out: TalkEvent[] = [];
	if (f.check) out.push(kidMoved ? 'checkReceived' : 'checkGiven');
	if (kidMoved && f.kidStrong) out.push('kidStrong');
	if (f.captured) out.push(kidMoved ? 'kidCapture' : 'botCapture');
	if (!kidMoved && f.botMood === 'inspired') out.push('inspired');
	if (!kidMoved && f.botMood === 'careless') out.push('careless');
	if (f.kidAdvantage !== null && f.kidAdvantage >= WINNING_BIG) out.push('kidWinning');
	return out;
}
