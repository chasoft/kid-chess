/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference lib="webworker" />
import { self } from '$app/service-worker';
import { version } from '$app/env';
import { assets, immutable } from '$app/manifest';
import { resolve } from '$app/paths';

const CACHE = `kid-chess-${version}`;
const SHELL = resolve('/');

const PRECACHE = [
	SHELL,
	...immutable.map((asset) => resolve(asset.path)),
	...assets
		.filter((asset) => !asset.path.startsWith('engines/'))
		.map((asset) => resolve(asset.path))
];

/** Ensure cached/served same-origin responses preserve COOP/COEP/CORP for Safari SharedArrayBuffer. */
function withCoiHeaders(response: Response, isNavigate: boolean): Response {
	if (!response.ok || response.type === 'opaque') return response;
	const headers = new Headers(response.headers);
	headers.set('Cross-Origin-Resource-Policy', 'same-origin');
	if (isNavigate) {
		headers.set('Cross-Origin-Opener-Policy', 'same-origin');
		headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
	}
	return new Response(response.body, {
		status: response.status,
		statusText: response.statusText,
		headers
	});
}

self.addEventListener('install', (event) => {
	// New versions activate right away; the page reloads itself once and shows a toast.
	event.waitUntil(
		caches
			.open(CACHE)
			.then((cache) => cache.addAll(PRECACHE))
			.then(() => self.skipWaiting())
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			for (const key of await caches.keys()) {
				if (key !== CACHE) await caches.delete(key);
			}
			await self.clients.claim();
		})()
	);
});

// The page asks a waiting worker to take over during an automatic update.
self.addEventListener('message', (event) => {
	if (event.data === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
	const { request } = event;
	if (request.method !== 'GET') return;
	const url = new URL(request.url);
	if (url.origin !== self.location.origin) return;
	if (url.pathname === '/version.json') return; // always what is deployed now

	event.respondWith(
		(async () => {
			const cache = await caches.open(CACHE);

			// Page loads: network first so new deploys show up, cached shell when offline.
			if (request.mode === 'navigate') {
				try {
					const response = await fetch(request);
					if (response.ok) void cache.put(SHELL, response.clone());
					return withCoiHeaders(response, true);
				} catch {
					const cachedShell = await cache.match(SHELL);
					return cachedShell ? withCoiHeaders(cachedShell, true) : Response.error();
				}
			}

			const cached = await cache.match(url.pathname);
			if (cached) return withCoiHeaders(cached, false);

			const response = await fetch(request);
			if (response.ok) void cache.put(url.pathname, response.clone());
			return withCoiHeaders(response, false);
		})()
	);
});
