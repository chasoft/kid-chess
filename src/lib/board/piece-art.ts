// Chess piece SVG sets, kept apart from pieces.ts so startup code that only needs
// the style names does not download every set.
import { SVG as cburnett } from './piece-sets/cburnett.js';
import { SVG as chessnut } from './piece-sets/chessnut.js';
import { SVG as fantasy } from './piece-sets/fantasy.js';
import { SVG as merida } from './piece-sets/merida.js';
import { SVG as totoy } from './piece-sets/totoy.js';
import { normalizePieceStyle, type PieceStyleId } from './pieces.js';

export const PIECE_SET_SVG: Record<PieceStyleId, Record<string, string>> = {
	cburnett,
	merida,
	chessnut,
	totoy,
	fantasy
};

/** SVG markup for a piece, falling back to the Classic set for unknown styles. */
export function pieceSvg(style: unknown, key: string): string | undefined {
	return PIECE_SET_SVG[normalizePieceStyle(style)][key] ?? cburnett[key];
}
