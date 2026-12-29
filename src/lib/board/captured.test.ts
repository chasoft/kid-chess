import { describe, expect, it } from 'vitest';
import {
	capturedChessPieceKey,
	capturedChessPieceUrl,
	pieceArtReady,
	capturedMaterialSum,
	capturedPieceLabel,
	capturedXiangqiGlyph,
	normalizeCapturedRole,
	sortCaptured
} from './captured.svelte.js';

describe('captured pieces helpers', () => {
	it('normalizes chessops full role names and single-letter roles', () => {
		expect(normalizeCapturedRole('chess', 'pawn')).toBe('p');
		expect(normalizeCapturedRole('chess', 'knight')).toBe('n');
		expect(normalizeCapturedRole('chess', 'bishop')).toBe('b');
		expect(normalizeCapturedRole('chess', 'rook')).toBe('r');
		expect(normalizeCapturedRole('chess', 'queen')).toBe('q');
		expect(normalizeCapturedRole('chess', 'Q')).toBe('q');
	});

	it('sorts captured pieces by descending value for both Chess and Xiangqi', () => {
		expect(sortCaptured('chess', ['pawn', 'queen', 'knight', 'rook', 'bishop', 'pawn'])).toEqual([
			'q',
			'r',
			'b',
			'n',
			'p',
			'p'
		]);
		expect(sortCaptured('xiangqi', ['p', 'r', 'a', 'c', 'n', 'b'])).toEqual([
			'r',
			'c',
			'n',
			'b',
			'a',
			'p'
		]);
	});

	it('computes accurate material sums for chessops role names and xiangqi roles', () => {
		expect(capturedMaterialSum('chess', ['queen', 'rook', 'pawn'])).toBe(15);
		expect(capturedMaterialSum('chess', ['knight', 'bishop'])).toBe(6);
		expect(capturedMaterialSum('xiangqi', ['r', 'c', 'p'])).toBe(14.5);
	});

	it('builds SVG data URLs matching the chosen piece style and accessible labels', async () => {
		expect(capturedChessPieceKey('b', 'queen')).toBe('bQ');
		expect(capturedChessPieceKey('w', 'pawn')).toBe('wP');
		await pieceArtReady;
		const cburnettUrl = capturedChessPieceUrl('cburnett', 'b', 'queen');
		const meridaUrl = capturedChessPieceUrl('merida', 'b', 'queen');
		expect(cburnettUrl.startsWith('data:image/svg+xml;utf8,')).toBe(true);
		expect(meridaUrl.startsWith('data:image/svg+xml;utf8,')).toBe(true);
		expect(cburnettUrl).not.toBe(meridaUrl);
		expect(capturedPieceLabel('chess', 'b', 'knight')).toBe('Black Knight');
		expect(capturedPieceLabel('xiangqi', 'w', 'c')).toBe('Red Cannon');
		expect(capturedXiangqiGlyph('w', 'r')).toBe('俥');
		expect(capturedXiangqiGlyph('b', 'r')).toBe('車');
	});
});
