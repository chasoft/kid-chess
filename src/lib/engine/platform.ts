/**
 * Safari and every iPad/iPhone browser (iPadOS reports Macintosh plus touch points).
 * Threaded engine builds reserve 1-2 GB of shared memory there and start nested workers,
 * which fails at random, so these devices use the single-threaded builds.
 */
export function isAppleWebKit(): boolean {
	if (typeof navigator === 'undefined') return false;
	const ua = navigator.userAgent ?? '';
	const isIOS =
		/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && (navigator.maxTouchPoints ?? 0) > 1);
	const isSafari = /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox/.test(ua);
	return isIOS || isSafari;
}
