import { describe, expect, it } from 'vitest';
import { parseSection, withSection } from './sections.js';

describe('settings sections', () => {
	it('accepts known sections only', () => {
		expect(parseSection('engines')).toBe('engines');
		expect(parseSection('bogus')).toBeNull();
		expect(parseSection(null)).toBeNull();
	});

	it('replaces or removes the tab param and keeps the others', () => {
		expect(withSection('/settings', 'theme')).toBe('/settings?tab=theme');
		expect(withSection('/settings?lang=en&tab=chess', 'board')).toBe('/settings?lang=en&tab=board');
		expect(withSection('/settings?tab=chess&lang=en', null)).toBe('/settings?lang=en');
		expect(withSection('/settings?tab=chess', null)).toBe('/settings');
	});
});
