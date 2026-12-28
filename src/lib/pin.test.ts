import { describe, expect, it } from 'vitest';
import { createPin, hashPin, isValidPin, verifyPin } from '#lib/pin.js';

describe('PIN', () => {
	it('accepts exactly 4 digits', () => {
		expect(isValidPin('1234')).toBe(true);
		expect(isValidPin('123')).toBe(false);
		expect(isValidPin('12345')).toBe(false);
		expect(isValidPin('12a4')).toBe(false);
	});

	it('hashes with a salt and never stores the plain PIN', async () => {
		const { pinHash, pinSalt } = await createPin('1234');
		expect(pinHash).toMatch(/^[0-9a-f]{64}$/);
		expect(pinHash).not.toContain('1234');
		expect(pinSalt).toHaveLength(32);
	});

	it('uses a different salt each time', async () => {
		const a = await createPin('1234');
		const b = await createPin('1234');
		expect(a.pinSalt).not.toBe(b.pinSalt);
		expect(a.pinHash).not.toBe(b.pinHash);
	});

	it('is deterministic for the same salt', async () => {
		expect(await hashPin('0420', 'abcd')).toBe(await hashPin('0420', 'abcd'));
	});

	it('verifies the right PIN and rejects wrong ones', async () => {
		const { pinHash, pinSalt } = await createPin('4321');
		expect(await verifyPin('4321', pinHash, pinSalt)).toBe(true);
		expect(await verifyPin('4322', pinHash, pinSalt)).toBe(false);
		expect(await verifyPin('432', pinHash, pinSalt)).toBe(false);
		expect(await verifyPin('4321', undefined, undefined)).toBe(false);
	});

	it('rejects invalid PINs when hashing', async () => {
		await expect(hashPin('12', 'salt')).rejects.toThrow();
	});
});
