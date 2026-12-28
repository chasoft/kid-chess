import { describe, expect, it } from 'vitest';
import {
	DEFAULT_XIANGQI_BOARD_STYLE,
	DEFAULT_XIANGQI_PIECE_STYLE,
	XIANGQI_BOARD_STYLE_IDS,
	XIANGQI_MARK_POINTS,
	XIANGQI_PIECE_KEYS,
	XIANGQI_PIECE_STYLES,
	XIANGQI_PIECE_STYLE_IDS,
	markCorners,
	normalizeXiangqiBoardStyle,
	normalizeXiangqiPieceStyle,
	readStoredXiangqiBoardStyle,
	readStoredXiangqiPieceStyle,
	xiangqiMarkSegments,
	xiangqiPieceSvg
} from './xiangqi-styles.js';
import { exportBackup, importBackup, parseBackup } from '#lib/backup.js';
import { db } from '#lib/db.js';
import type { Profile } from '#lib/types.js';

describe('xiangqi piece styles', () => {
	it('defaults to Classic Wood and offers 4 styles', () => {
		expect(DEFAULT_XIANGQI_PIECE_STYLE).toBe('classic-wood');
		expect(XIANGQI_PIECE_STYLE_IDS).toEqual([
			'classic-wood',
			'lacquer',
			'porcelain',
			'kid-friendly'
		]);
		expect(XIANGQI_PIECE_STYLES.map((s) => s.id)).toEqual([...XIANGQI_PIECE_STYLE_IDS]);
	});

	it('returns valid SVG for all 14 pieces in every style', () => {
		expect(XIANGQI_PIECE_KEYS).toHaveLength(14);
		for (const style of XIANGQI_PIECE_STYLE_IDS) {
			for (const key of XIANGQI_PIECE_KEYS) {
				const svg = xiangqiPieceSvg(style, key[0] === 'r' ? 'w' : 'b', key[1]);
				expect(svg).toMatch(/^<svg[\s>]/);
				expect(svg).toContain('</svg>');
				expect(svg).toContain('viewBox=');
			}
		}
	});

	it('kid style adds English labels', () => {
		expect(xiangqiPieceSvg('kid-friendly', 'w', 'k')).toContain('GEN');
		expect(xiangqiPieceSvg('kid-friendly', 'b', 'p')).toContain('SOL');
		expect(xiangqiPieceSvg('lacquer', 'w', 'k')).not.toContain('GEN');
	});

	it('normalizes and falls back to Classic Wood', () => {
		expect(normalizeXiangqiPieceStyle('lacquer')).toBe('lacquer');
		expect(normalizeXiangqiPieceStyle('bogus')).toBe('classic-wood');
		expect(normalizeXiangqiPieceStyle(null)).toBe('classic-wood');
		expect(readStoredXiangqiPieceStyle({ getItem: () => 'porcelain' })).toBe('porcelain');
		expect(readStoredXiangqiPieceStyle(undefined)).toBe('classic-wood');
		expect(xiangqiPieceSvg('nope', 'b', 'n')).toBe(xiangqiPieceSvg('classic-wood', 'b', 'n'));
	});
});

describe('xiangqi board styles', () => {
	it('normalizes and falls back to Classic Frame', () => {
		expect(DEFAULT_XIANGQI_BOARD_STYLE).toBe('double-frame');
		expect(XIANGQI_BOARD_STYLE_IDS).toEqual(['double-frame', 'minimal']);
		expect(normalizeXiangqiBoardStyle('minimal')).toBe('minimal');
		expect(normalizeXiangqiBoardStyle('bogus')).toBe('double-frame');
		expect(readStoredXiangqiBoardStyle({ getItem: () => 'minimal' })).toBe('minimal');
		expect(readStoredXiangqiBoardStyle({ getItem: () => 'x' })).toBe('double-frame');
		expect(
			readStoredXiangqiBoardStyle({
				getItem: () => {
					throw new Error('blocked');
				}
			})
		).toBe('double-frame');
	});
});

describe('xiangqi special position markers', () => {
	it('has exactly the 14 standard cannon and soldier positions', () => {
		expect(XIANGQI_MARK_POINTS).toHaveLength(14);
		const set = new Set(XIANGQI_MARK_POINTS.map(([c, r]) => c + ',' + r));
		expect(set.size).toBe(14);
		for (const p of ['1,2', '7,2', '1,7', '7,7']) expect(set.has(p)).toBe(true);
		for (const r of [3, 6])
			for (const c of [0, 2, 4, 6, 8]) expect(set.has(c + ',' + r)).toBe(true);
	});

	it('is symmetric under 180 degree rotation, so flipped boards match', () => {
		const set = new Set(XIANGQI_MARK_POINTS.map(([c, r]) => c + ',' + r));
		for (const [c, r] of XIANGQI_MARK_POINTS) expect(set.has(8 - c + ',' + (9 - r))).toBe(true);
	});

	it('edge columns only emit inward corners', () => {
		expect(markCorners(0)).toEqual(['tr', 'br']);
		expect(markCorners(8)).toEqual(['tl', 'bl']);
		for (const c of [1, 2, 4, 6, 7]) expect(markCorners(c)).toEqual(['tl', 'tr', 'bl', 'br']);
	});

	it('never draws outside the 9x10 grid boundary', () => {
		const cell = 60;
		const pad = cell * 0.675;
		const segs = xiangqiMarkSegments(
			cell,
			(c) => pad + c * cell,
			(r) => pad + r * cell
		);
		// 4 cannons x 4 corners + 6 interior soldiers x 4 + 4 edge soldiers x 2 = 48 corners, 2 lines each
		expect(segs).toHaveLength(48 * 2);
		for (const s of segs) {
			for (const [x, y] of [
				[s.x1, s.y1],
				[s.x2, s.y2]
			]) {
				expect(x).toBeGreaterThanOrEqual(pad);
				expect(x).toBeLessThanOrEqual(pad + 8 * cell);
				expect(y).toBeGreaterThanOrEqual(pad);
				expect(y).toBeLessThanOrEqual(pad + 9 * cell);
			}
		}
	});
});

describe('xiangqi styles in backups', () => {
	const profile = (over: Partial<Profile> = {}): Profile => ({
		id: 'p-1',
		name: 'Alex',
		avatar: '🦊',
		theme: 'ocean-splash',
		preferredGame: 'xiangqi',
		soundEnabled: true,
		createdAt: '2026-01-01T00:00:00.000Z',
		updatedAt: '2026-01-02T00:00:00.000Z',
		...over
	});

	it('round-trips xiangqi piece and board styles', async () => {
		await db.profiles.clear();
		await db.profiles.put(
			profile({ xiangqiPieceStyle: 'kid-friendly', xiangqiBoardStyle: 'minimal' })
		);
		const text = JSON.stringify(await exportBackup());
		await db.profiles.clear();
		const s = await importBackup(text);
		expect(s.profilesAdded).toBe(1);
		const p = await db.profiles.get('p-1');
		expect(p?.xiangqiPieceStyle).toBe('kid-friendly');
		expect(p?.xiangqiBoardStyle).toBe('minimal');
	});

	it('accepts profiles without the new fields and skips invalid styles', () => {
		const file = (profiles: unknown[]) =>
			JSON.stringify({ format: 'kidchess', version: 1, exportedAt: '', profiles, games: [] });
		expect(parseBackup(file([profile()])).skipped).toBe(0);
		const bad = parseBackup(
			file([
				profile({ id: 'a', xiangqiBoardStyle: 'round' as never }),
				profile({ id: 'b', xiangqiPieceStyle: 'neon' as never }),
				profile({ id: 'c', xiangqiPieceStyle: 'lacquer' })
			])
		);
		expect(bad.skipped).toBe(2);
		expect(bad.backup.profiles.map((p) => p.id)).toEqual(['c']);
	});
});
