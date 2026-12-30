import { describe, expect, it } from 'vitest';
import {
	clearNotes,
	emptyNotes,
	mainKey,
	pgnNotes,
	pruneNotes,
	readNoteBook,
	toggleNote,
	undoNote,
	variationKey,
	type NoteState
} from './model.js';
import { exportBackup, importBackup, parseBackup } from '#lib/backup.js';
import { db } from '#lib/db.js';
import { emptyCounts } from '#lib/analytics/analytics.js';

const arrow = (from: string, to: string, color: 'green' | 'red' = 'green') =>
	({ kind: 'arrow', from, to, color }) as const;

describe('annotation model', () => {
	it('keeps drawings per position and shows them again when stepping back', () => {
		let s: NoteState = emptyNotes();
		s = toggleNote(s, mainKey(0), arrow('e2', 'e4'));
		s = toggleNote(s, mainKey(2), { kind: 'mark', square: 'f7', mark: 'star', color: 'red' });
		s = toggleNote(s, variationKey('var-1-a', 1), arrow('b1', 'c3'));
		expect(s.book[mainKey(0)]).toEqual([arrow('e2', 'e4')]);
		expect(s.book[mainKey(2)]).toHaveLength(1);
		expect(s.book[mainKey(1)]).toBeUndefined();
		expect(s.book[variationKey('var-1-a', 1)]).toEqual([arrow('b1', 'c3')]);
	});

	it('repeating an arrow or mark removes it; another color recolors it', () => {
		let s = toggleNote(emptyNotes(), 'm0', arrow('e2', 'e4'));
		s = toggleNote(s, 'm0', arrow('e2', 'e4', 'red'));
		expect(s.book.m0).toEqual([arrow('e2', 'e4', 'red')]);
		s = toggleNote(s, 'm0', arrow('e2', 'e4', 'red'));
		expect(s.book.m0).toEqual([]);
	});

	it('undo walks back changes across positions; clear empties one position', () => {
		let s = toggleNote(emptyNotes(), 'm0', arrow('e2', 'e4'));
		s = toggleNote(s, 'm1', arrow('a1', 'a8'));
		s = clearNotes(s, 'm0');
		expect(s.book.m0).toEqual([]);
		s = undoNote(s);
		expect(s.book.m0).toEqual([arrow('e2', 'e4')]);
		s = undoNote(s);
		expect(s.book.m1).toEqual([]);
		s = undoNote(s);
		expect(s.book).toEqual({ m0: [], m1: [] });
		expect(undoNote(s)).toBe(s);
	});

	it('drops drawings of moves that were undone and of removed variations', () => {
		let s = toggleNote(emptyNotes(), 'm3', arrow('e2', 'e4'));
		s = toggleNote(s, 'm1', arrow('d2', 'd4'));
		s = toggleNote(s, variationKey('gone', 1), arrow('a1', 'a2'));
		s = toggleNote(s, variationKey('kept', 1), arrow('a1', 'a3'));
		const p = pruneNotes(s, 2, ['kept']);
		expect(Object.keys(p.book).sort()).toEqual(['m1', 'v:kept:1']);
		expect(p.undo.map((u) => u.key)).toEqual(['m1', 'v:kept:1']);
	});

	it('reads stored notes and drops malformed ones; converts PGN shapes', () => {
		expect(
			readNoteBook({
				m0: [arrow('e2', 'e4'), { kind: 'arrow', from: 'zz', to: 'e4', color: 'green' }],
				bad: [arrow('e2', 'e4')],
				m1: 'x'
			})
		).toEqual({ m0: [arrow('e2', 'e4')] });
		expect(readNoteBook(null)).toBeUndefined();
		expect(
			pgnNotes([{ from: 'e2', to: 'e4', color: 'blue' }], [{ square: 'e4', color: 'yellow' }])
		).toEqual([
			{ kind: 'mark', square: 'e4', mark: 'circle', color: 'yellow' },
			arrow('e2', 'e4') && { kind: 'arrow', from: 'e2', to: 'e4', color: 'blue' }
		]);
	});

	it('exports and imports drawings of saved and ongoing games', async () => {
		const stamp = new Date().toISOString();
		await db.games.put({
			id: 'g1',
			profileId: 'p1',
			gameType: 'chess',
			result: 'win',
			moves: 'e2e4 e7e5',
			accuracy: null,
			mode: 'local',
			botLevel: null,
			playerSide: 'w',
			evals: [],
			moveCounts: emptyCounts(),
			createdAt: stamp,
			updatedAt: stamp,
			notes: { m1: [arrow('e2', 'e4')] }
		});
		await db.ongoing.put({
			id: 'p1:xiangqi',
			profileId: 'p1',
			gameType: 'xiangqi',
			startFen: '',
			moves: ['h2e2'],
			evals: [],
			judgements: [],
			mode: 'local',
			level: 2,
			side: 'w',
			updatedAt: stamp,
			notes: { m0: [{ kind: 'mark', square: 'e0', mark: '1', color: 'red' }] }
		});
		const backup = await exportBackup();
		const text = JSON.stringify(backup);
		await db.games.clear();
		await db.ongoing.clear();
		await importBackup(text);
		expect((await db.games.get('g1'))?.notes).toEqual({ m1: [arrow('e2', 'e4')] });
		expect((await db.ongoing.get('p1:xiangqi'))?.notes).toEqual({
			m0: [{ kind: 'mark', square: 'e0', mark: '1', color: 'red' }]
		});
		expect(parseBackup(text).backup.games[0].notes).toEqual({ m1: [arrow('e2', 'e4')] });
	});
});
