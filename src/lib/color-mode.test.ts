import { describe, expect, it } from 'vitest';
import {
	DEFAULT_COLOR_MODE,
	normalizeColorMode,
	readStoredColorMode,
	resolveColorMode
} from './color-mode.js';

describe('color mode', () => {
	it('normalizes unknown values to the system default', () => {
		expect(DEFAULT_COLOR_MODE).toBe('system');
		expect(normalizeColorMode('dark')).toBe('dark');
		expect(normalizeColorMode('light')).toBe('light');
		expect(normalizeColorMode('nope')).toBe('system');
		expect(normalizeColorMode(undefined)).toBe('system');
		expect(readStoredColorMode({ getItem: () => null })).toBe('system');
		expect(readStoredColorMode({ getItem: () => 'dark' })).toBe('dark');
	});

	it('resolves system from the OS preference and explicit modes directly', () => {
		expect(resolveColorMode('system', true)).toBe('dark');
		expect(resolveColorMode('system', false)).toBe('light');
		expect(resolveColorMode('light', true)).toBe('light');
		expect(resolveColorMode('dark', false)).toBe('dark');
	});
});
