const STORAGE_KEY = 'kid-chess-library-fluid';

/** The library keeps a fixed width until someone switches it to full width. */
export function storedLibraryFluid(): boolean {
	try {
		return localStorage.getItem(STORAGE_KEY) === '1';
	} catch {
		return false;
	}
}

export function storeLibraryFluid(on: boolean) {
	try {
		localStorage.setItem(STORAGE_KEY, on ? '1' : '0');
	} catch {
		// ignore
	}
}
