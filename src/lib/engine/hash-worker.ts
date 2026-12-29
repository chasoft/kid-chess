// SHA-256 off the main thread.
self.onmessage = async (event: MessageEvent<ArrayBuffer>) => {
	const digest = await crypto.subtle.digest('SHA-256', event.data);
	const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
	self.postMessage(hex);
};
