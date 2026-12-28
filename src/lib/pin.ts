export const PIN_LENGTH = 4;

export function isValidPin(pin: string): boolean {
	return new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
}

function toHex(bytes: Uint8Array): string {
	return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function newSalt(): string {
	return toHex(crypto.getRandomValues(new Uint8Array(16)));
}

export async function hashPin(pin: string, salt: string): Promise<string> {
	if (!isValidPin(pin)) throw new Error('PIN must be exactly 4 digits');
	const data = new TextEncoder().encode(`${salt}:${pin}`);
	const digest = await crypto.subtle.digest('SHA-256', data);
	return toHex(new Uint8Array(digest));
}

export async function createPin(pin: string): Promise<{ pinHash: string; pinSalt: string }> {
	const pinSalt = newSalt();
	return { pinHash: await hashPin(pin, pinSalt), pinSalt };
}

export async function verifyPin(
	pin: string,
	pinHash: string | undefined,
	pinSalt: string | undefined
): Promise<boolean> {
	if (!pinHash || !pinSalt || !isValidPin(pin)) return false;
	const candidate = await hashPin(pin, pinSalt);
	// Constant-time compare; cheap and avoids leaking match length.
	let diff = candidate.length ^ pinHash.length;
	for (let i = 0; i < candidate.length; i++) {
		diff |= candidate.charCodeAt(i) ^ pinHash.charCodeAt(i);
	}
	return diff === 0;
}
