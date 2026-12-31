import { describe, expect, it } from 'vitest';
import { versionDiff } from './version-diff.js';

describe('versionDiff', () => {
	it('highlights from the build when only the build and time differ', () => {
		expect(versionDiff('2026.12.69-09:14', '2026.12.85-11:18')).toEqual({
			prefix: '2026.12.',
			changed: '69-09:14',
			next: '85-11:18'
		});
		expect(versionDiff('2026.12.85-11:18', '2026.12.86-11:49')).toEqual({
			prefix: '2026.12.',
			changed: '85-11:18',
			next: '86-11:49'
		});
	});

	it('highlights from the month when the month changes', () => {
		expect(versionDiff('2026.12.87-11:54', '2026.01.1-08:00')).toEqual({
			prefix: '2026.',
			changed: '12.87-11:54',
			next: '01.1-08:00'
		});
	});

	it('highlights the whole version when the year changes', () => {
		expect(versionDiff('2026.12.87-11:54', '2027.01.1-08:00')).toEqual({
			prefix: '',
			changed: '2026.12.87-11:54',
			next: '2027.01.1-08:00'
		});
	});
});
