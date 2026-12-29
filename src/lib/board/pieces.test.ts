import { describe, expect, it } from 'vitest';
import {
	DEFAULT_PIECE_STYLE,
	PIECE_KEYS,
	PIECE_STYLES,
	PIECE_STYLE_IDS,
	normalizePieceStyle,
	readStoredPieceStyle
} from './pieces.js';
import { PIECE_SET_SVG, pieceSvg } from './piece-art.js';

describe('chess piece styles', () => {
	it('defaults to the Classic cburnett set', () => {
		expect(DEFAULT_PIECE_STYLE).toBe('cburnett');
		expect(PIECE_STYLE_IDS[0]).toBe('cburnett');
	});

	it('offers 4-5 styles with names and short descriptors', () => {
		expect(PIECE_STYLES.length).toBeGreaterThanOrEqual(4);
		expect(PIECE_STYLES.length).toBeLessThanOrEqual(5);
		expect(PIECE_STYLES.map((s) => s.id)).toEqual([...PIECE_STYLE_IDS]);
		for (const s of PIECE_STYLES) {
			expect(s.name.length).toBeGreaterThan(0);
			expect(s.tagline.split(' ').length).toBeLessThanOrEqual(3);
		}
	});

	it('has all 12 chess piece SVGs in every style', () => {
		expect(PIECE_KEYS).toHaveLength(12);
		for (const style of PIECE_STYLE_IDS) {
			const set = PIECE_SET_SVG[style];
			expect(Object.keys(set).sort()).toEqual([...PIECE_KEYS].sort());
			for (const key of PIECE_KEYS) {
				expect(set[key]).toMatch(/^<svg[\s>]/);
				expect(set[key]).toContain('</svg>');
				expect(set[key]).toContain('viewBox=');
			}
		}
	});

	it('looks up pieces and falls back to Classic for unknown styles', () => {
		for (const style of PIECE_STYLE_IDS) {
			expect(pieceSvg(style, 'bN')).toBe(PIECE_SET_SVG[style].bN);
		}
		expect(pieceSvg('nope', 'wK')).toBe(PIECE_SET_SVG.cburnett.wK);
		expect(pieceSvg(undefined, 'wQ')).toBe(PIECE_SET_SVG.cburnett.wQ);
		expect(pieceSvg('merida', 'zz')).toBeUndefined();
	});

	it('normalizes stored values', () => {
		expect(normalizePieceStyle('totoy')).toBe('totoy');
		expect(normalizePieceStyle('bogus')).toBe('cburnett');
		expect(normalizePieceStyle(null)).toBe('cburnett');
		expect(readStoredPieceStyle({ getItem: () => 'fantasy' })).toBe('fantasy');
		expect(readStoredPieceStyle({ getItem: () => 'bad' })).toBe('cburnett');
		expect(readStoredPieceStyle(undefined)).toBe('cburnett');
		expect(
			readStoredPieceStyle({
				getItem: () => {
					throw new Error('blocked');
				}
			})
		).toBe('cburnett');
	});
});
